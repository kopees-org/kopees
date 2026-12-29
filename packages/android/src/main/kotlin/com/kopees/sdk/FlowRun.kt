package com.kopees.sdk

import kotlin.math.max
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** What a person's onboarding ended with. */
public class KopeesResult internal constructor(public val answers: Map<String, KopeesValue>, public val flowId: String, public val variantId: String)

/** How long a screen took to be ready. */
public class KopeesScreenTiming internal constructor(
    public val screenId: String,
    /** True for the first screen: counted from when onboarding opened. Others count from the tap. */
    public val first: Boolean,
    public val readyMillis: Long,
    public val source: KopeesLoadedFlow.Source,
)

/** One person going through a flow: what's on screen, their answers, and what analytics hears. Main thread only. */
internal class FlowRun(val client: KopeesClient, private val loadFont: suspend (FontFile) -> LoadedFont? = { null }) {
    enum class Input {
        Choice,

        /** Still being dragged, so a final value follows. */
        Moving,

        /** Text from a text field. It can be private, so analytics only learns that it was filled in. */
        Typed,
    }

    /** `visit` goes up with every screen shown, so the same screen can come back. */
    data class Shown(val flow: KopeesFlow, val session: FlowSession, val visit: Int, val labels: Map<String, Map<String, String>>)

    private val state = MutableStateFlow<Shown?>(null)
    val shown: StateFlow<Shown?> = state

    private val fontsThere = MutableStateFlow<List<LoadedFont>>(emptyList())

    /** The flow's fonts that are there. Later ones join when they arrive. */
    val fonts: StateFlow<List<LoadedFont>> = fontsThere

    /** Not tied to the wait, so a slow font still arrives. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var source = KopeesLoadedFlow.Source.Fallback
    private var startedAt = now()
    private val typedKeys = HashSet<String>()
    private var waitingSince: Long? = null
    private var isFirst = true
    private var viewed: Int? = null
    private var leftBy: Map<String, Any?> = emptyMap()

    var onComplete: (KopeesResult) -> Unit = {}
    var onTiming: (KopeesScreenTiming) -> Unit = {}

    suspend fun load(placement: String, fallback: KopeesFlow, attributes: Map<String, KopeesValue>) {
        if (state.value != null) return
        val opened = now()
        waitingSince = opened
        val loaded = client.loadFlow(placement, fallback)
        if (state.value != null) return
        // Fonts get what's left of the time.
        loadFonts(loaded.flow, opened + client.configuration.timeoutMillis - now())
        if (state.value != null) return
        source = loaded.source
        startedAt = now()
        state.value = Shown(loaded.flow, FlowSession(loaded.flow, attributes), 0, FlowCopy.labels(loaded.flow))
        // A saved flow is the latest when the server said nothing changed.
        val which = if (loaded.source == KopeesLoadedFlow.Source.Fallback) "bundled" else if (loaded.problem != null) "saved" else "latest"
        client.track("flow_started", loaded.flow, properties = mapOf("shown" to which))
    }

    private suspend fun loadFonts(flow: KopeesFlow, wait: Long) {
        val files = flow.json.list("fonts").map(::FontFile)
        if (files.isEmpty()) return
        val all = files.map { file ->
            scope.launch { runCatching { loadFont(file) }.getOrNull()?.let { font -> fontsThere.update { it + font } } }
        }
        // Even when the time is up, fonts on the phone get a moment.
        withTimeoutOrNull(max(50, wait)) { all.joinAll() }
    }

    private val open: Shown? get() = state.value?.takeIf { !it.session.completed }

    /** Call when a screen is on the phone. Going back to one counts as a new view. */
    fun screenAppeared() {
        val now = open ?: return
        if (viewed == now.visit) return
        viewed = now.visit
        val timing = waitingSince?.let { KopeesScreenTiming(now.session.screenId, isFirst, max(0, now() - it), source) }
        val properties = timing?.let { mapOf("first" to it.first, "readyMs" to it.readyMillis, "source" to it.source.name.lowercase()) + leftBy }
        waitingSince = null
        isFirst = false
        leftBy = emptyMap()
        client.track("screen_viewed", now.flow, now.session.screenId, properties.orEmpty())
        timing?.let(onTiming)
    }

    fun answer(key: String, value: KopeesValue, input: Input = Input.Choice) {
        val now = open ?: return
        state.value = now.copy(session = now.session.copy(answers = now.session.answers + (key to value)))
        val properties = when (input) {
            Input.Moving -> return
            Input.Choice -> mapOf("key" to key, "value" to value)
            Input.Typed -> {
                if (value.string == "" || !typedKeys.add(key)) return
                mapOf("key" to key, "typed" to true)
            }
        }
        client.track("answer_selected", now.flow, now.session.screenId, properties)
    }

    /** `from` is the screen the tap was on: a second tap before the next one is drawn must not skip it. */
    fun next(from: String, skipping: Boolean = false) {
        val now = open?.takeIf { it.session.screenId == from } ?: return
        waitingSince = now()
        leftBy = if (skipping) mapOf("from" to from, "via" to "skip") else emptyMap()
        val session = FlowEngine.advance(now.flow, now.session)
        state.value = now.copy(session = session, visit = now.visit + 1)
        if (session.completed) finish(now.flow, session)
    }

    /** Opens a screen by its id, as an interaction can. */
    fun show(target: String, from: String) {
        val now = open?.takeIf { it.session.screenId == from } ?: return
        val session = FlowEngine.open(now.flow, now.session, target)
        if (session == now.session) return
        waitingSince = now()
        leftBy = emptyMap()
        state.value = now.copy(session = session, visit = now.visit + 1)
        if (session.completed) finish(now.flow, session)
    }

    /** False on the first screen, where there is nothing to go back to. */
    fun back(from: String): Boolean {
        val now = open?.takeIf { it.session.screenId == from && it.session.history.size > 1 } ?: return false
        waitingSince = now()
        leftBy = mapOf("from" to from, "via" to "back")
        state.value = now.copy(session = FlowEngine.back(now.session), visit = now.visit + 1)
        return true
    }

    /** Ends the flow here, whatever screens are left. */
    fun completeNow() {
        val now = open ?: return
        val session = now.session.copy(completed = true)
        state.value = now.copy(session = session)
        finish(now.flow, session)
    }

    private fun finish(flow: KopeesFlow, session: FlowSession) {
        client.track("flow_completed", flow, properties = mapOf("durationMs" to max(0, now() - startedAt)) + leftBy)
        onComplete(KopeesResult(Calculations.withResults(flow, session.answers, flow.screen(session.screenId)), flow.id, flow.variantId))
    }

    fun permissionAnswered(type: String, granted: Boolean, from: String) {
        val now = state.value ?: return
        client.track("permission_responded", now.flow, from, mapOf("type" to type, "result" to if (granted) "granted" else "denied"))
        next(from)
    }

    fun dismissed() {
        val now = state.value ?: return
        client.track("flow_dismissed", now.flow, now.session.screenId)
        client.flush()
    }

    private fun now() = System.nanoTime() / 1_000_000
}
