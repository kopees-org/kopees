package com.kopees.sdk

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Plays the interactions of one screen. Made anew for every screen, so everything starts in its own place. */
internal class InteractionPlayer(private val screen: KopeesValue) {
    private val all = screen.list("interactions").map(Interaction::of)
    private val targets = all.flatMapTo(HashSet()) { it.targets }
    private val opening = all.firstOrNull { it.on == "open" }

    // Drawn this way from the first frame, so something that starts out of sight never shows.
    private var shown by mutableStateOf(opening)
    private var from by mutableStateOf(emptyMap<String, Pose>())
    private var ms by mutableDoubleStateOf(0.0)
    private var lastId: String? = null
    private var job: Job? = null
    private var isBusy = false

    /** Of the whole phone screen, in pixels. */
    var size by mutableStateOf(IntSize.Zero)
    var onEnd: (Interaction) -> Unit = {}
    var onSound: (Interaction.Sound) -> Unit = {}
    val sounds = all.mapNotNull { it.sound }

    val forMainButton: Interaction? = all.firstOrNull { it.on == "cta" }

    fun forTap(id: String?): Interaction? = all.firstOrNull { it.on == "tap" && it.tapId == id }

    fun forHold(id: String?): Interaction? = all.firstOrNull { it.on == "hold" && it.tapId == id }

    fun forSwipe(direction: String?): Interaction? = all.firstOrNull { it.on == "swipe" && direction != null && it.direction == direction }

    fun forAnswer(before: Map<String, KopeesValue>, after: Map<String, KopeesValue>): Interaction? = Interaction.forAnswer(all, screen, before, after)

    val forShake: Interaction? = all.firstOrNull { it.on == "shake" }

    val listensToSwipes = all.any { it.on == "swipe" }

    /** A finger that scrolls can't swipe, so such a screen only scrolls when it has to. */
    val swipesUpOrDown = all.any { it.on == "swipe" && (it.direction == "up" || it.direction == "down") }

    fun moves(target: String): Boolean = target in targets

    fun pose(target: String): Pose = (from[target] ?: Pose()).let { shown?.pose(target, ms, it) ?: it }

    fun open(scope: CoroutineScope, reduceMotion: Boolean) {
        opening?.let { play(it, scope, reduceMotion) }
    }

    /** False when another one still plays. */
    fun play(interaction: Interaction, scope: CoroutineScope, reduceMotion: Boolean): Boolean {
        val before = shown
        // A tap while the opening still plays: the opening is over at once.
        if (isBusy && before?.on != "open") return false
        job?.cancel()
        val start = from.toMutableMap()
        if (interaction.on != "open") before?.targets?.forEach { start[it] = before.pose(it, Double.POSITIVE_INFINITY, start[it] ?: Pose()) }
        // The second time, it starts over.
        if (lastId == interaction.id) interaction.targets.forEach(start::remove)
        lastId = interaction.id
        isBusy = true
        interaction.sound?.let(onSound)
        val now = if (reduceMotion) interaction.reduced(start) else interaction
        from = start
        shown = now
        ms = 0.0
        job = scope.launch {
            val began = withFrameNanos { it }
            while (ms < now.totalMs) withFrameNanos { ms = ((it - began) / 1e6).coerceAtMost(now.totalMs) }
            isBusy = false
            onEnd(interaction)
        }
        return true
    }
}

internal val LocalInteractions = staticCompositionLocalOf<InteractionPlayer?> { null }

/** Starts the interaction of a tapped element. */
internal val LocalTapped = staticCompositionLocalOf<(Interaction) -> Unit> { {} }

/** Lets an interaction move this. `target` is `block:title`, `sticker:sun`, `layer:sun` or `cta`. */
@Composable
internal fun Modifier.moved(target: String): Modifier {
    val player = LocalInteractions.current
    if (player == null || !player.moves(target)) return this
    return graphicsLayer {
        val pose = player.pose(target)
        translationX = (pose.x / 100 * player.size.width).toFloat()
        translationY = (pose.y / 100 * player.size.height).toFloat()
        scaleX = pose.scale.toFloat()
        scaleY = scaleX
        rotationZ = pose.rotate.toFloat()
        alpha = (pose.opacity / 100).toFloat()
        // Without a picture of its own, which would cut off what lies outside its edges.
        compositingStrategy = CompositingStrategy.ModulateAlpha
    }
}

/** Makes an element that has an interaction a button. */
@Composable
internal fun Modifier.tappable(id: String?): Modifier {
    val interaction = LocalInteractions.current?.forTap(id) ?: return this
    val tapped = LocalTapped.current
    return clickable(null, null, role = Role.Button) { tapped(interaction) }
}

/** Lets a long press on an element start its interaction. It wins from a tap on the same place. */
@Composable
internal fun Modifier.holdable(id: String?): Modifier {
    val interaction = LocalInteractions.current?.forHold(id) ?: return this
    val tapped = rememberUpdatedState(LocalTapped.current)
    return semantics { onLongClick { tapped.value(interaction); true } }.pointerInput(interaction) {
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            val isOver = withTimeoutOrNull(HOLD_MS) {
                while (true) {
                    val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id }
                    if (change == null || !change.pressed || (change.position - down.position).getDistance() > viewConfiguration.touchSlop) break
                }
                true
            }
            if (isOver != null) return@awaitEachGesture
            tapped.value(interaction)
            // The rest of this touch isn't a tap or a scroll.
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                event.changes.forEach { it.consume() }
            } while (event.changes.any { it.pressed })
        }
    }
}

private const val HOLD_MS = 500L

/** Tells how far a finger went, in dp, when nothing below used it to scroll or drag. */
internal fun Modifier.swipes(swiped: (Double, Double) -> Unit): Modifier = pointerInput(swiped) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        while (true) {
            val change = awaitPointerEvent().changes.firstOrNull { it.id == down.id } ?: break
            if (!change.pressed) {
                val by = change.position - down.position
                swiped((by.x / density).toDouble(), (by.y / density).toDouble())
                break
            }
            if (change.isConsumed) break
        }
    }
}

/** Stickers lie behind the content, so a touch on one lands on an area of its size above everything. */
@Composable
internal fun StickerTaps(decor: KopeesValue?, player: InteractionPlayer) {
    val taps = decor?.list("items").orEmpty().mapNotNull { item ->
        val id = item.text("id") ?: return@mapNotNull null
        (player.forTap(id) ?: player.forHold(id))?.let { item to it }
    }
    if (taps.isEmpty()) return
    BoxWithConstraints(Modifier.fillMaxSize()) {
        for ((item, interaction) in taps) key(interaction.id) {
            val side = max(48.0, item.num("size") ?: 60.0)
            val label = interaction.label ?: if (interaction.end == "none") "Play" else "Continue"
            Box(
                Modifier.absoluteOffset(maxWidth * ((item.num("x") ?: 0.0) / 100).toFloat() - (side / 2).dp, maxHeight * ((item.num("y") ?: 0.0) / 100).toFloat() - (side / 2).dp)
                    .size(side.dp).holdable(item.text("id")).tappable(item.text("id")).semantics { contentDescription = label },
            )
        }
    }
}

/** A background in parts, from back to front. If one can't load, `whole` is shown instead. */
@Composable
internal fun BackgroundLayers(layers: List<KopeesValue>, modifier: Modifier, whole: @Composable () -> Unit) {
    val context = LocalContext.current
    var failed by remember(layers) { mutableStateOf(false) }
    LaunchedEffect(layers) {
        for (layer in layers) if (ImageStore.load(context, layer.text("url").orEmpty()) == null) failed = true
    }
    if (failed) return whole()
    for (layer in layers) RemoteImage(layer.text("url").orEmpty(), Modifier.moved("layer:${layer.text("id").orEmpty()}").tilted(layer.num("tilt"), covers = true).then(modifier))
}
