package com.kopees.sdk

import androidx.compose.animation.core.AnimationState
import androidx.compose.animation.core.animateTo
import androidx.compose.animation.core.calculateTargetValue
import androidx.compose.animation.core.exponentialDecay
import androidx.compose.animation.core.spring
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.FlingBehavior
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitHorizontalTouchSlopOrCancellation
import androidx.compose.foundation.gestures.horizontalDrag
import androidx.compose.foundation.gestures.rememberScrollableState
import androidx.compose.foundation.gestures.scrollable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round

internal class PickerColors(val text: Rgba, val muted: Rgba, val accent: Rgba, val track: Rgba)

/**
 * A ruler or slider for a height, a weight or another number.
 * @param room how wide it is, in dp.
 * @param onMove while it moves. [onSettle] once it stops.
 */
@Composable
internal fun NumberPickerView(
    picker: NumberPicker, answer: KopeesValue?, theme: FlowTheme, label: String, colors: PickerColors, room: Double,
    onMove: (Double) -> Unit, onSettle: (Double) -> Unit,
) {
    var alt by rememberSaveable { mutableStateOf(false) }
    val value = picker.valueFor(answer)
    val shown = picker.text(value, alt)
    val tall = picker.style == "tall_ruler"
    val adjustable = Modifier.clearAndSetSemantics {
        contentDescription = label
        stateDescription = "${shown.number} ${shown.unit}".trim()
        progressBarRangeInfo = ProgressBarRangeInfo(picker.stepOf(value).toFloat(), 0f..picker.steps.toFloat(), max(0, picker.steps - 1))
        setProgress { step ->
            onSettle(picker.valueAt(step.toDouble()))
            true
        }
    }

    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(18.dp), Alignment.CenterHorizontally) {
        picker.altLabel?.let { other -> Units(picker.unit, other, alt, colors) { alt = it } }
        if (tall) {
            Row(adjustable.height(350.dp)) {
                Column(Modifier.weight(1f).fillMaxHeight(), Arrangement.spacedBy(6.dp, Alignment.Bottom), Alignment.CenterHorizontally) {
                    Readout(shown, theme, colors, 52.0, 60.0, room - 128)
                    picker.stickers.firstOrNull()?.let { StickerView(it, 150 + picker.shareOf(value) * 110, theme, outline = true) }
                }
                Ruler(picker, value, true, colors, Modifier.width(128.dp).fillMaxHeight(), onMove, onSettle)
            }
        } else {
            Column(adjustable.fillMaxWidth(), Arrangement.spacedBy(22.dp), Alignment.CenterHorizontally) {
                picker.stickerAt(value)?.let { StickerView(it, 132.0, theme, outline = true) }
                Readout(shown, theme, colors, 72.0, 82.0, room)
                if (picker.style == "slider") {
                    SliderView(picker.shareOf(value), colors, { onMove(picker.valueAt(it * picker.steps)) }, { onSettle(picker.valueFor(KopeesValue.Number(value))) })
                } else {
                    Ruler(picker, value, false, colors, Modifier.bleed(FlowContext.SIDE.dp).height(82.dp), onMove, onSettle)
                }
            }
        }
        if (picker.minLabel != null || picker.maxLabel != null) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) {
                FlowText(picker.minLabel.orEmpty(), 13.0, colors.muted, weight = "600")
                FlowText(picker.maxLabel.orEmpty(), 13.0, colors.muted, weight = "600")
            }
        }
    }
}

/** The number, smaller when it doesn't fit. */
@Composable
private fun Readout(shown: NumberPicker.Shown, theme: FlowTheme, colors: PickerColors, size: Double, height: Double, room: Double) {
    val measurer = rememberTextMeasurer()
    val style = flowStyle(size, "800", colors.text, font = theme.font, evenNumbers = true, grows = false)
    val unit = flowStyle(22.0, "700", colors.muted)
    val density = LocalDensity.current
    val share = remember(shown, style, unit, room, density) {
        val taken = if (shown.unit.isEmpty()) 0f else measurer.measure(shown.unit, unit, maxLines = 1).size.width + with(density) { 6.dp.toPx() }
        val free = with(density) { room.dp.toPx() } - taken - 2
        (free / measurer.measure(shown.number, style, maxLines = 1).size.width).coerceIn(0.5f, 1f).toDouble()
    }
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        FlowText(
            shown.number, size * share, colors.text, Modifier.alignByBaseline(), weight = "800", line = height, font = theme.font,
            lines = 1, evenNumbers = true, grows = false,
        )
        if (shown.unit.isNotEmpty()) FlowText(shown.unit, 22.0, colors.muted, Modifier.alignByBaseline(), weight = "700", lines = 1)
    }
}

@Composable
private fun Units(first: String, second: String, alt: Boolean, colors: PickerColors, pick: (Boolean) -> Unit) = Row(Modifier.background(colors.track.color, CircleShape).padding(4.dp)) {
    for (isSecond in listOf(false, true)) {
        val picked = alt == isSecond
        Box(
            Modifier.selectable(picked, interactionSource = null, indication = null, role = Role.RadioButton) { pick(isSecond) }
                .background(if (picked) colors.accent.color else Color.Transparent, CircleShape).padding(horizontal = 14.dp, vertical = 8.dp).widthIn(min = 30.dp),
            Alignment.Center,
        ) { FlowText(if (isSecond) second else first, 14.0, if (picked) Rgba.of(colors.accent.readableText) else colors.text, weight = "700") }
    }
}

@Composable
private fun SliderView(share: Double, colors: PickerColors, onMove: (Double) -> Unit, onEnd: () -> Unit) {
    val moved = rememberUpdatedState(onMove)
    val ended = rememberUpdatedState(onEnd)
    val knob = 38.dp
    Canvas(
        Modifier.fillMaxWidth().height(48.dp).pointerInput(Unit) {
            fun move(x: Float) = moved.value(((x - knob.toPx() / 2) / max(1f, size.width - knob.toPx())).toDouble().coerceIn(0.0, 1.0))
            awaitEachGesture {
                val down = awaitFirstDown()
                move(down.position.x)
                val drag = awaitHorizontalTouchSlopOrCancellation(down.id) { change, _ -> change.consume() }
                if (drag != null) {
                    move(drag.position.x)
                    horizontalDrag(drag.id) { change ->
                        change.consume()
                        move(change.position.x)
                    }
                }
                ended.value()
            }
        },
    ) {
        val room = max(1f, size.width - knob.toPx())
        val height = 14.dp.toPx()
        val at = Offset(knob.toPx() / 2 + share.toFloat() * room, center.y)
        drawRoundRect(colors.track.color, Offset(0f, center.y - height / 2), Size(size.width, height), CornerRadius(height / 2))
        drawRoundRect(colors.accent.color, Offset(0f, center.y - height / 2), Size(at.x, height), CornerRadius(height / 2))
        drawCircle(Color.White, knob.toPx() / 2, at)
        drawCircle(colors.accent.color, knob.toPx() / 2 - 3.dp.toPx(), at, style = Stroke(6.dp.toPx()))
    }
}

/** Marks that slide past a needle. Draws only the ones that can be seen, whatever the length of the ruler. */
@Composable
private fun Ruler(picker: NumberPicker, value: Double, tall: Boolean, colors: PickerColors, modifier: Modifier, onMove: (Double) -> Unit, onSettle: (Double) -> Unit) {
    val tick = with(LocalDensity.current) { 10.dp.toPx() }
    val end = picker.steps * tick
    // How far the ruler is moved, in pixels from its low end.
    var at by remember(picker, tick) { mutableFloatStateOf(picker.stepOf(value) * tick) }
    var last by remember(picker) { mutableStateOf(value) }
    val moved = rememberUpdatedState(onMove)
    val settled = rememberUpdatedState(onSettle)
    val scroll = rememberScrollableState { by ->
        val before = at
        at = (at + by).coerceIn(0f, end)
        val next = picker.valueAt((at / tick).toDouble())
        if (next != last) {
            last = next
            moved.value(next)
        }
        at - before
    }
    LaunchedEffect(scroll, picker) {
        var wasMoving = false
        snapshotFlow { scroll.isScrollInProgress }.collect { isMoving ->
            if (wasMoving && !isMoving) settled.value(last)
            wasMoving = isMoving
        }
    }
    // A value set from outside, such as by TalkBack.
    LaunchedEffect(value, picker, tick) {
        if (value != last && !scroll.isScrollInProgress) {
            last = value
            at = picker.stepOf(value) * tick
        }
    }
    val stops = remember(end, tick) {
        object : FlingBehavior {
            override suspend fun ScrollScope.performFling(initialVelocity: Float): Float {
                val target = (round(exponentialDecay<Float>(2.4f).calculateTargetValue(at, initialVelocity) / tick) * tick).coerceIn(0f, end)
                AnimationState(at, initialVelocity).animateTo(target, spring(stiffness = 90f)) { scrollBy(this.value - at) }
                scrollBy(target - at)
                return 0f
            }
        }
    }
    val measurer = rememberTextMeasurer(24)
    val style = TextStyle(fontSize = fixedSp(12.0), fontWeight = FontWeight.Bold, color = colors.text.color)
    Canvas(modifier.scrollable(scroll, if (tall) Orientation.Vertical else Orientation.Horizontal, reverseDirection = !tall, flingBehavior = stops)) {
        val step = at / tick
        val middle = if (tall) center.y else center.x
        val reach = middle / tick + 3
        val thick = 2.dp.toPx()
        for (index in max(0, floor(step - reach).toInt())..min(picker.steps, ceil(step + reach).toInt())) {
            val major = index % 10 == 0
            val length = (if (major) 46 else if (index % 5 == 0) 32 else 20).dp.toPx()
            val place = middle + (index - step) * tick * (if (tall) -1 else 1)
            drawRoundRect(
                colors.text.opacity(if (major) 0.9 else 0.35).color,
                if (tall) Offset(size.width - length, place - thick / 2) else Offset(place - thick / 2, 0f),
                if (tall) Size(length, thick) else Size(thick, length), CornerRadius(thick / 2),
            )
            if (!major) continue
            val text = measurer.measure(picker.valueAt(index.toDouble()).jsText, style)
            val corner = if (tall) Offset(size.width - 78.dp.toPx() - text.size.width / 2f, place - text.size.height / 2f) else Offset(place - text.size.width / 2f, 54.dp.toPx())
            drawText(text, topLeft = corner)
        }
        val needle = CornerRadius(2.dp.toPx())
        if (tall) drawRoundRect(colors.accent.color, Offset(size.width - 74.dp.toPx(), middle - thick), Size(74.dp.toPx(), thick * 2), needle)
        else drawRoundRect(colors.accent.color, Offset(middle - thick, -8.dp.toPx()), Size(thick * 2, 62.dp.toPx()), needle)
    }
}
