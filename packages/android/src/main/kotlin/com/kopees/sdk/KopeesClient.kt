package com.kopees.sdk

import android.content.Context
import android.content.pm.ApplicationInfo
import android.os.Build
import java.io.File
import java.io.IOException
import kotlin.math.max
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/** How to reach Kopees. */
public class KopeesConfiguration(
    /** Your server's address. Kopees Cloud unless you host it yourself. */
    public val apiUrl: String = "https://api.kopees.com",
    /**
     * Publishable key (`kp_pub_…`) from Studio → Connect app. Safe to ship: it can only read flows
     * and send analytics. Leave it out for a self-hosted server with one workspace.
     */
    public val publishableKey: String? = null,
    /** The longest a person waits for the network. */
    public val timeoutMillis: Long = 700,
    /** Your app's version, shown in Studio and used to compare results. Read from the app when left out. */
    public val appVersion: String? = null,
    /** The app's cache folder when left out. */
    public val storage: KopeesStorage? = null,
    /** Print every request and decision, starting with [Kopees]. */
    public val debug: Boolean = false,
)

/** A flow, and where it came from. */
public class KopeesLoadedFlow internal constructor(
    public val flow: KopeesFlow,
    public val source: Source,
    /** The HTTP status, or null when there was no answer. */
    public val status: Int?,
    public val latencyMillis: Long,
    /** Why the newest flow wasn't used, when it wasn't. */
    public val problem: String?,
) {
    public enum class Source { Network, Cache, Fallback }
}

/** The answer of [KopeesClient.verify]. */
public class KopeesSetupReport internal constructor(public val ok: Boolean, public val status: Int?, public val latencyMillis: Long, public val message: String)

/**
 * Loads flows and sends analytics. Never throws and never waits longer than the time limit:
 * without the network it uses the saved flow, and then the one in your app.
 */
public class KopeesClient internal constructor(
    private val userId: String,
    internal val configuration: KopeesConfiguration,
    private val phone: Phone,
    private val transport: Transport,
) {
    /** What the client needs to know about the phone and the app. */
    internal class Phone(val platform: String, val appVersion: String?, val storage: KopeesStorage?, val isDebugBuild: Boolean)

    public constructor(context: Context, userId: String, configuration: KopeesConfiguration = KopeesConfiguration()) :
        this(userId, configuration, phone(context.applicationContext ?: context, configuration), UrlConnectionTransport)

    private val baseUrl = configuration.apiUrl.trimEnd('/')

    // No personal data: the versions of the SDK, the system and the app.
    private val headers = buildMap {
        put("X-Kopees-SDK", "android/$SDK_VERSION")
        put("X-Kopees-Platform", phone.platform)
        phone.appVersion?.let { put("X-Kopees-App-Version", it.headerText) }
        configuration.publishableKey?.let { put("X-API-Key", it.headerText) }
    }

    /** Not tied to a screen, so analytics still go out when it closes. */
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    // All below only inside `synchronized(lock)`.
    private val lock = Any()
    private val queue = ArrayDeque<KopeesValue>()
    private var isSending = false

    /** Someone asked to send while a batch was on its way. */
    private var sendAgain = false

    /** Which campaign each placement's flow came from, so events can say it. Missing when the server didn't say. */
    private val campaigns = HashMap<String, Pair<String, KopeesValue>>()

    /** Loads in progress, so asking twice at once sends one request. */
    private val loading = HashMap<String, Deferred<Loaded>>()

    // Loading

    /** `campaign` is null when the server is older than campaigns, and a null value for no campaign. */
    private class SavedFlow(val flow: KopeesFlow, val etag: String?, val campaign: KopeesValue?)

    private data class Loaded(
        val saved: SavedFlow? = null,
        val source: KopeesLoadedFlow.Source = KopeesLoadedFlow.Source.Fallback,
        val status: Int? = null,
        val latency: Long = 0,
        val problem: String? = null,
    )

    /** The flow of a placement, or `fallback`. */
    public suspend fun loadFlow(placement: String, fallback: KopeesFlow): KopeesLoadedFlow {
        val task = synchronized(lock) { loading.getOrPut(placement) { scope.async { fetchOrRead(placement) } } }
        val loaded = try {
            task.await()
        } finally {
            synchronized(lock) { if (loading[placement] === task && task.isCompleted) loading.remove(placement) }
        }
        val result = KopeesLoadedFlow(loaded.saved?.flow ?: fallback, loaded.source, loaded.status, loaded.latency, loaded.problem)
        synchronized(lock) {
            // No campaign chose the flow in the app.
            val campaign = if (loaded.saved == null) KopeesValue.Null else loaded.saved.campaign
            if (campaign == null) campaigns.remove(placement) else campaigns[placement] = result.flow.variantId to campaign
        }
        when {
            loaded.source == KopeesLoadedFlow.Source.Network ->
                log("Loaded \"$placement\" v${result.flow.version} (variant ${result.flow.variantId}) from $baseUrl in ${loaded.latency} ms.")
            loaded.source == KopeesLoadedFlow.Source.Fallback -> warn("${loaded.problem} Showing the flow in the app.")
            loaded.problem == null -> log("\"$placement\" is up to date (${loaded.latency} ms): showing saved v${result.flow.version}.")
            else -> warn("${loaded.problem} Showing the saved flow.")
        }
        return result
    }

    private suspend fun fetchOrRead(placement: String): Loaded {
        val started = now()
        val timeout = configuration.timeoutMillis
        val reading = scope.async { readSaved(placement) }
        // Slow storage gets half the time. The request then goes out without it, and a copy that
        // arrives later can still replace a failed request.
        val early = reading.before(started + timeout / 2)
        val asking = scope.async { fetch(placement, early) }
        var loaded = asking.before(started + timeout) ?: run {
            asking.cancel()
            Loaded(problem = "No answer from $baseUrl within $timeout ms. On a phone, apiUrl must be reachable from the device (not localhost).")
        }
        if (loaded.saved == null) {
            reading.before(started + timeout)?.let { loaded = loaded.copy(saved = it, source = KopeesLoadedFlow.Source.Cache) }
        }
        return loaded.copy(latency = now() - started)
    }

    /** Null when the time is up first. The task itself goes on. */
    private suspend fun <T> Deferred<T>.before(deadline: Long): T? = withTimeoutOrNull(max(5, deadline - now())) { await() }

    private suspend fun fetch(placement: String, saved: SavedFlow?): Loaded {
        val answer = try {
            transport.send(flowRequest(placement, configuration.timeoutMillis, saved?.etag))
        } catch (problem: IOException) {
            return Loaded(problem = "Couldn't reach $baseUrl: ${problem.message}")
        }
        if (answer.status == 304 && saved != null) return Loaded(saved, KopeesLoadedFlow.Source.Cache, answer.status)
        if (answer.status !in 200..299) return Loaded(status = answer.status, problem = explain(answer.status, placement))
        val fresh = read(answer.body, answer.etag) ?: return Loaded(status = answer.status, problem = "The server sent a flow that isn't valid.")
        // Not awaited: the person shouldn't wait for the phone to save it.
        scope.launch { save(fresh, placement) }
        return Loaded(fresh, KopeesLoadedFlow.Source.Network, answer.status)
    }

    /** Null when it isn't a valid flow. */
    private fun read(json: String?, etag: String?): SavedFlow? {
        return try {
            val body = KopeesValue.parse(json ?: return null)
            val campaign = body["campaignId"].takeIf { it == KopeesValue.Null || it?.string != null }
            SavedFlow(KopeesFlow(body["flow"] ?: return null), etag ?: body.text("etag"), campaign)
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun flowRequest(placement: String, timeout: Long, etag: String? = null) = HttpRequest(
        "$baseUrl/v1/flows/${placement.urlComponent}?userId=${userId.urlComponent}&schemaVersion=${FlowFormat.shared?.version ?: 1}",
        if (etag == null) headers else headers + ("If-None-Match" to etag),
        timeoutMillis = timeout.coerceIn(1, 60_000).toInt(),
    )

    /** Explains an HTTP error in one sentence. */
    private fun explain(status: Int, placement: String) = when (status) {
        401 -> "The publishable key was refused (401). Copy it again from Studio → Connect app."
        403 -> "This key may not read flows (403). Use a publishable key (kp_pub_…)."
        404 -> "Placement \"$placement\" isn't published at $baseUrl. Publish it in Studio, or check the placement's name."
        426 -> "The published flow needs a newer SDK (426). Update the Kopees library."
        else -> "The flow request failed with HTTP $status."
    }

    // Saved copy

    /** The server and the key are part of the name, so an app that changes them doesn't show the old one's flow. */
    private fun storageKey(placement: String): String {
        val source = "$baseUrl|${configuration.publishableKey.orEmpty()}"
        val hash = source.encodeToByteArray().fold(0xcbf29ce484222325uL) { hash, byte -> (hash xor byte.toUByte().toULong()) * 0x100000001b3uL }
        return "flow-$placement-${hash.toString(16)}"
    }

    // Storage can be the app's own, so whatever it throws stays here.
    private fun readSaved(placement: String): SavedFlow? =
        runCatching { phone.storage?.read(storageKey(placement)) }.getOrNull()?.let { read(it, null) }

    private fun save(flow: SavedFlow, placement: String) {
        val entry = buildMap {
            put("flow", flow.flow.json)
            flow.etag?.let { put("etag", KopeesValue.Text(it)) }
            flow.campaign?.let { put("campaignId", it) }
        }
        runCatching { phone.storage?.write(storageKey(placement), KopeesValue.Fields(entry).json) }
            .onFailure { log("Couldn't save the flow: ${it.message}") }
    }

    // Analytics

    internal fun track(event: String, flow: KopeesFlow, screenId: String? = null, properties: Map<String, Any?> = emptyMap()) {
        val fields = hashMapOf<String, Any?>(
            "event" to event, "flowId" to flow.id, "variantId" to flow.variantId, "flowVersion" to flow.version,
            "placement" to flow.placement, "userId" to userId, "timestamp" to System.currentTimeMillis(),
        )
        if (screenId != null) fields["screenId"] = screenId
        if (properties.isNotEmpty()) fields["properties"] = properties
        val send = synchronized(lock) {
            val from = campaigns[flow.placement]
            if (from?.first == flow.variantId) fields["campaignId"] = from.second
            queue.addLast(KopeesValue.of(fields))
            while (queue.size > MAX_UNSENT) queue.removeFirst()
            // A start goes out at once: people who leave early may close the app before anything else is sent.
            queue.size >= 5 || event == "flow_started" || event == "flow_completed"
        }
        if (send) flush()
    }

    /** Sends the events that are waiting. This happens by itself: when a flow starts and ends, and after a few events in between. */
    public fun flush() {
        scope.launch { sendWaiting() }
    }

    internal suspend fun sendWaiting() {
        while (true) {
            // One at a time, so events that have to wait stay in order.
            val batch = synchronized(lock) {
                if (isSending) {
                    sendAgain = true
                    return
                }
                if (queue.isEmpty()) return
                isSending = true
                List(minOf(BATCH_SIZE, queue.size)) { queue.removeFirst() }
            }
            var keep = true
            try {
                keep = send(batch)
            } finally {
                synchronized(lock) {
                    isSending = false
                    // Offline, or the server has a problem: keep the newest ones, for the next time.
                    if (keep) queue.addAll(0, batch.drop(max(0, batch.size + queue.size - MAX_UNSENT)))
                }
            }
            val more = synchronized(lock) { (!keep && (batch.size == BATCH_SIZE || sendAgain)).also { sendAgain = false } }
            if (!more) return
        }
    }

    /** Whether the events should be sent again later. */
    private suspend fun send(batch: List<KopeesValue>): Boolean {
        val body = KopeesValue.Fields(mapOf("events" to KopeesValue.Items(batch))).json
        val status = try {
            transport.send(HttpRequest("$baseUrl/v1/events", headers + ("Content-Type" to "application/json"), body, 15_000)).status
        } catch (_: IOException) {
            log("Couldn't send ${batch.size} analytics event(s); trying again later.")
            return true
        }
        if (status == 429 || status >= 500) {
            log("Couldn't send ${batch.size} analytics event(s) (HTTP $status); trying again later.")
            return true
        }
        if (status in 200..299) log("Sent ${batch.size} analytics event(s).") else warn("Analytics were refused with HTTP $status.")
        return false
    }

    // Checking the setup

    /** Asks the server for a placement and prints one line about it. Studio → Connect app shows it too. */
    public suspend fun verify(placement: String): KopeesSetupReport {
        val started = now()
        fun report(ok: Boolean, status: Int?, message: String): KopeesSetupReport {
            println("[Kopees] ${if (ok) "✓" else "✗"} $message")
            return KopeesSetupReport(ok, status, now() - started, message)
        }
        val answer = try {
            transport.send(flowRequest(placement, max(configuration.timeoutMillis, 5_000)))
        } catch (problem: IOException) {
            return report(false, null, "Couldn't reach $baseUrl: ${problem.message}")
        }
        if (answer.status !in 200..299) return report(false, answer.status, explain(answer.status, placement))
        val flow = read(answer.body, null)?.flow ?: return report(false, answer.status, "The server sent a flow that isn't valid.")
        val from = "\"$placement\" v${flow.version} (variant ${flow.variantId}) from $baseUrl in ${now() - started} ms"
        return report(true, answer.status, "Kopees is set up: $from.")
    }

    private fun log(message: String) {
        if (configuration.debug) println("[Kopees] $message")
    }

    /** Problems with the setup: also shown while you develop the app. */
    private fun warn(message: String) {
        if (configuration.debug || phone.isDebugBuild) println("[Kopees] ⚠️ $message")
    }

    public companion object {
        public const val SDK_VERSION: String = "0.3.2"
        private const val BATCH_SIZE = 50
        private const val MAX_UNSENT = 200

        /** Doesn't jump when the phone's clock is set. */
        private fun now() = System.nanoTime() / 1_000_000

        /** Headers take plain characters only; others would make the request fail. */
        private val String.headerText get() = filter { it in ' '..'~' }

        private fun phone(app: Context, configuration: KopeesConfiguration) = Phone(
            "android ${Build.VERSION.SDK_INT}",
            configuration.appVersion ?: runCatching { app.packageManager.getPackageInfo(app.packageName, 0).versionName }.getOrNull(),
            configuration.storage ?: runCatching { KopeesFileStorage(File(app.cacheDir, "kopees")) }.getOrNull(),
            app.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0,
        )
    }
}
