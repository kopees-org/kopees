package com.kopees.sdk

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.VectorConverter
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.absoluteOffset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.changedToUp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** A screen's pattern. */
@Composable
internal fun PatternView(decor: KopeesValue, theme: FlowTheme) = BoxWithConstraints(Modifier.fillMaxSize().clipToBounds()) {
    val (width, height) = maxWidth.value.toDouble() to maxHeight.value.toDouble()
    val shapes = remember(decor, width, height) { Drawings.pattern(decor.text("pattern") ?: "none", width, height, decor.text("patternColor") ?: "surface") }
    DrawingView(shapes, 1.0, theme, Modifier.fillMaxSize().graphicsLayer { alpha = ((decor.num("patternOpacity") ?: 100.0) / 100).toFloat() })
}

/** A screen's moving stickers. Not read out by TalkBack. */
@Composable
internal fun StickersView(decor: KopeesValue, theme: FlowTheme, touched: () -> Unit) = BoxWithConstraints(Modifier.fillMaxSize().clipToBounds().clearAndSetSemantics { }) {
    val (width, height) = maxWidth.value.toDouble() to maxHeight.value.toDouble()
    val area = height * (decor.num("area") ?: 100.0) / 100
    val items = decor.list("items").withIndex().groupBy { (_, item) -> (item.text("motion") ?: decor.text("motion") ?: "still") in setOf("fall", "rise") }

    @Composable
    fun stickers(passing: Boolean, height: Double) = items[passing].orEmpty().forEach { (index, item) ->
        // Starts over when the phone is turned.
        key(index, width, height) { MovingSticker(item, index, decor, width, height, theme, touched) }
    }
    if (items[true] != null) Box(Modifier.fillMaxWidth().height(area.dp).clipToBounds()) { stickers(true, area) }
    stickers(false, height)
}

@Composable
private fun MovingSticker(item: KopeesValue, index: Int, decor: KopeesValue, width: Double, height: Double, theme: FlowTheme, touched: () -> Unit) {
    val motion = item.text("motion") ?: decor.text("motion") ?: "still"
    val reduceMotion = LocalReduceMotion.current
    val still = reduceMotion || motion == "still"
    val passing = !still && motion != "float"
    val name = item.text("sticker").orEmpty()
    val size = item.num("size") ?: 60.0
    val outline = decor.flag("outline")
    val rotate = item.num("rotate") ?: 0.0
    val path = remember(item, decor) { StickerPath.of(item.num("y") ?: 0.0, size, index, if (motion == "still") "float" else motion, decor.num("speed") ?: 1.0) }
    val round = rounds(path.duration, still)
    val shown = remember { Animatable(if (reduceMotion || passing) 1f else 0f) }
    val drag = remember { Animatable(Offset.Zero, Offset.VectorConverter) }
    LaunchedEffect(Unit) {
        delay(90 + index * 55L)
        shown.animateTo(1f, Motion.spring(170.0, 11.0))
    }
    fun turn() = if (still) rotate else rotate + sin((round.value + path.phase + 0.2) * 2 * PI) * abs(path.turn)

    // Big enough for the white edge, which a see-through sticker would lose otherwise.
    val room = size + edgeRoom(name, size, outline) * 2
    val x = (item.num("x") ?: 0.0) / 100 * width - room / 2
    val y = if (passing) (size - room) / 2 else (item.num("y") ?: 0.0) / 100 * height - room / 2
    Box(
        // Its place comes first, so an interaction turns and resizes it around its own middle.
        Modifier.absoluteOffset(x.dp, y.dp).moved("sticker:${item.text("id").orEmpty()}").tilted(item.num("tilt")).graphicsLayer {
            translationX = drag.value.x
            translationY = drag.value.y
            if (!still) {
                fun wave(amount: Double, waves: Int) = (sin((round.value * waves + path.phase) * 2 * PI) * amount).dp.toPx()
                translationX += wave(path.sway, if (passing) 2 else 1)
                translationY += if (passing) {
                    // From its own place to the edge, then from the other edge back to that place.
                    val along = (path.phase + round.value) % 1
                    ((if (motion == "fall") along else 1 - along) * (height + size * 2) - size * 1.5).dp.toPx()
                } else wave(7.0, 1)
            }
            rotationZ = turn().toFloat()
            scaleX = shown.value
            scaleY = shown.value
            alpha = if (shown.value <= 0) 0f else ((item.num("opacity") ?: 100.0) / 100).toFloat()
        }.size(room.dp).then(if (decor.flag("playful")) Modifier.playful(drag, ::turn, touched) else Modifier),
        Alignment.Center,
    ) { StickerView(name, size, theme, outline = outline) }
}

/** Follows the finger and springs back. A tap makes it jump. */
@Composable
private fun Modifier.playful(drag: Animatable<Offset, *>, turn: () -> Double, touched: () -> Unit): Modifier {
    val scope = rememberCoroutineScope()
    val onTouch = rememberUpdatedState(touched)
    val angle = rememberUpdatedState(turn)
    return pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown().consume()
            onTouch.value()
            var moved = Offset.Zero
            while (true) {
                val change = awaitPointerEvent().changes.firstOrNull() ?: break
                // The finger moves on the screen, and the sticker is turned.
                val turned = angle.value() * PI / 180
                val by = change.positionChange()
                moved += Offset((by.x * cos(turned) - by.y * sin(turned)).toFloat(), (by.x * sin(turned) + by.y * cos(turned)).toFloat())
                change.consume()
                val to = moved
                scope.launch { drag.snapTo(to) }
                if (change.changedToUp() || !change.pressed) break
            }
            val from = if (moved.getDistance() < 6.dp.toPx()) Offset(0f, -16.dp.toPx()) else moved
            scope.launch {
                drag.snapTo(from)
                drag.animateTo(Offset.Zero, Motion.spring(339.0, 10.6))
            }
        }
    }
}
