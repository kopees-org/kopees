package com.kopees.sdk

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** True when the person switched animations off in the phone's settings. */
internal val LocalReduceMotion = staticCompositionLocalOf { false }

@Composable
internal fun phoneReducesMotion(): Boolean {
    val resolver = LocalContext.current.contentResolver
    return remember { runCatching { Settings.Global.getFloat(resolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }.getOrDefault(false) }
}

internal object Motion {
    fun <T> spring(stiffness: Double, damping: Double): AnimationSpec<T> = spring((damping / (2 * sqrt(stiffness))).toFloat(), stiffness.toFloat())

    /** The same curves as Studio's preview. */
    fun <T> of(easing: String?, millis: Double): AnimationSpec<T> = when (easing) {
        "spring" -> spring(180.0, 18.0)
        "ease_in_out" -> tween(millis.toInt(), easing = CubicBezierEasing(0.45f, 0f, 0.55f, 1f))
        "linear" -> tween(millis.toInt(), easing = LinearEasing)
        else -> tween(millis.toInt(), easing = CubicBezierEasing(0.16f, 1f, 0.3f, 1f))
    }
}

/** Brings something in: it fades, and moves or grows into place. */
@Composable
private fun Modifier.entrance(x: Int, y: Int, scale: Float, fade: AnimationSpec<Float>, move: AnimationSpec<Float>, delay: Long = 0): Modifier {
    val visible = remember { Animatable(0f) }
    val placed = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        if (delay > 0) delay(delay)
        launch { visible.animateTo(1f, fade) }
        placed.animateTo(1f, move)
    }
    val still = LocalReduceMotion.current
    return graphicsLayer {
        val away = if (still) 0f else 1 - placed.value
        translationX = x.dp.toPx() * away
        translationY = y.dp.toPx() * away
        scaleX = 1 + (scale - 1) * away
        scaleY = scaleX
        alpha = visible.value.coerceIn(0f, 1f)
        // Without a picture of its own, which would cut off what lies outside its edges.
        compositingStrategy = CompositingStrategy.ModulateAlpha
    }
}

/** The way a whole screen comes in. Subtle: a few points and a fade. */
@Composable
internal fun Modifier.screenEntrance(animation: KopeesValue?): Modifier {
    val transition = animation?.text("transition") ?: "slide_left"
    if (transition == "none") return this
    val millis = animation?.num("durationMs") ?: 260.0
    val easing = animation?.text("easing") ?: "ease_out"
    return entrance(
        if (transition == "slide_left") 14 else 0, if (transition == "slide_up") 12 else 0, if (transition == "scale") 0.97f else 1f,
        Motion.of(if (easing == "spring") "ease_out" else easing, millis), Motion.of(easing, millis),
    )
}

/** An element's own way in, and what it keeps doing after. */
@Composable
internal fun Modifier.elementMotion(animation: KopeesValue?): Modifier = elementEntrance(animation).elementLoop(animation?.text("loop") ?: "none")

@Composable
private fun Modifier.elementEntrance(animation: KopeesValue?): Modifier {
    val entrance = animation?.text("entrance") ?: "none"
    if (entrance == "none") return this
    val millis = animation?.num("durationMs") ?: 380.0
    val easing = animation?.text("easing") ?: "ease_out"
    return entrance(
        if (entrance == "slide_left") 28 else if (entrance == "slide_right") -28 else 0,
        if (entrance == "slide_up") 22 else if (entrance == "slide_down") -22 else 0,
        if (entrance == "pop") 0.72f else if (entrance == "scale_in" || entrance == "blur_in") 0.9f else 1f,
        Motion.of(if (easing == "spring") "ease_out" else easing, min(millis, 360.0)), Motion.of(if (entrance == "pop") "spring" else easing, millis),
        (animation?.num("delayMs") ?: 0.0).toLong(),
    )
}

@Composable
private fun Modifier.elementLoop(loop: String): Modifier {
    if (loop == "none" || LocalReduceMotion.current) return this
    val millis = mapOf("float" to 1600, "pulse" to 1100, "wiggle" to 450, "shimmer" to 700)[loop] ?: 1400
    val far = rememberInfiniteTransition(label = "loop").animateFloat(
        0f, 1f, infiniteRepeatable(tween(millis, easing = CubicBezierEasing(0.42f, 0f, 0.58f, 1f)), RepeatMode.Reverse), label = loop,
    )
    return graphicsLayer {
        when (loop) {
            "pulse" -> {
                scaleX = 1 + 0.04f * far.value
                scaleY = scaleX
            }
            "wiggle" -> rotationZ = -3 + 6 * far.value
            "float" -> translationY = -7.dp.toPx() * far.value
            "shimmer" -> alpha = 1 - 0.35f * far.value
        }
        compositingStrategy = CompositingStrategy.ModulateAlpha
    }
}

/** Goes from 0 to 1 again and again, for things that keep moving. It stays 0 while `still`. */
@Composable
internal fun rounds(seconds: Double, still: Boolean): State<Float> {
    if (still) return remember { mutableFloatStateOf(0f) }
    return rememberInfiniteTransition(label = "round").animateFloat(
        0f, 1f, infiniteRepeatable(tween((max(0.1, seconds) * 1000).toInt(), easing = LinearEasing)), label = "round",
    )
}
