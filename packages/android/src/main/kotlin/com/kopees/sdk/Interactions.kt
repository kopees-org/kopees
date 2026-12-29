package com.kopees.sdk

import androidx.compose.foundation.clickable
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
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch

/** Plays the interactions of one screen. Made anew for every screen, so everything starts in its own place. */
internal class InteractionPlayer(screen: KopeesValue) {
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

    val forMainButton: Interaction? = all.firstOrNull { it.on == "cta" }

    fun forTap(id: String?): Interaction? = all.firstOrNull { it.on == "tap" && it.tapId == id }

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

/** Stickers lie behind the content, so a tap on one lands on an area of its size above everything. */
@Composable
internal fun StickerTaps(decor: KopeesValue?, player: InteractionPlayer) {
    val taps = decor?.list("items").orEmpty().mapNotNull { item -> player.forTap(item.text("id") ?: return@mapNotNull null)?.let { item to it } }
    if (taps.isEmpty()) return
    BoxWithConstraints(Modifier.fillMaxSize()) {
        for ((item, interaction) in taps) key(interaction.id) {
            val side = max(48.0, item.num("size") ?: 60.0)
            val label = interaction.label ?: if (interaction.end == "none") "Play" else "Continue"
            Box(
                Modifier.absoluteOffset(maxWidth * ((item.num("x") ?: 0.0) / 100).toFloat() - (side / 2).dp, maxHeight * ((item.num("y") ?: 0.0) / 100).toFloat() - (side / 2).dp)
                    .size(side.dp).tappable(item.text("id")).semantics { contentDescription = label },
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
    for (layer in layers) RemoteImage(layer.text("url").orEmpty(), Modifier.moved("layer:${layer.text("id").orEmpty()}").then(modifier))
}
