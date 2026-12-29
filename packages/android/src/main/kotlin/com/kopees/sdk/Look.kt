package com.kopees.sdk

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.BiasAlignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.layout.Placeable
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontSynthesis
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.LineBreak
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextGeometricTransform
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.sin

internal val Rgba.color: Color get() = Color(red.toFloat(), green.toFloat(), blue.toFloat(), alpha.toFloat())

/** Colors with their own see-through part stay as they are. */
internal val Rgba.softer: Rgba get() = if (alpha < 1) this else opacity(214.0 / 255)
internal val Rgba.faint: Rgba get() = if (alpha < 1) this else opacity(51.0 / 255)
internal val clear = Rgba(0.0, 0.0, 0.0, 0.0)

/** A flow's colors, corners and letters for light or dark mode. */
@Immutable
internal class FlowTheme(json: KopeesValue) {
    private fun KopeesValue.color(key: String) = Rgba.of(text(key) ?: "#000000")
    val background = json.color("background")
    val surface = json.color("surface")
    val surfaceActive = json.color("surfaceActive")
    val border = json.color("border")
    val primary = json.color("primary")
    val primaryText = json.color("primaryText")
    val textPrimary = json.color("textPrimary")
    val textSecondary = json.color("textSecondary")
    val accent = json.color("accent")
    val fill = json["backgroundFill"]
    val radius = json.num("radius") ?: 14.0
    /** Buttons inside the content never followed `font`, so flows from before `headingFont` look the same. */
    val buttonFont = json.text("headingFont")

    /** The font of headings, the main button and big numbers. */
    val font = buttonFont ?: json.text("font")
    val bodyFont = json.text("bodyFont")
    val backStyle = json.text("backStyle")

    /** The color of a drawing: one of the theme's, or its own. */
    fun drawn(name: String): Rgba = when (name) {
        "primary" -> primary
        "accent", "blend" -> accent
        "surface" -> surface
        else -> Rgba.of(name)
    }
}

/** What every part of a screen needs to draw itself. */
@Immutable
internal data class FlowContext(
    val theme: FlowTheme,
    val mode: KopeesColorMode,
    /** The screen's color for text that isn't on a card. */
    val ink: Rgba?,
    val copy: FlowCopy,
    val options: KopeesOptions,
    /** The width of the screen in dp, for cards that reach its edges. */
    val width: Double,
    val actions: FlowActions,
) {
    fun color(json: KopeesValue?, key: String): Rgba? = json?.text(key)?.let(Rgba::of)

    companion object {
        /** Space at the sides of a screen's content. */
        const val SIDE = 22.0
    }
}

/** What a tap in a screen can do. */
internal class FlowActions(
    val answer: (key: String, value: KopeesValue, input: FlowRun.Input) -> Unit,
    val next: (skipping: Boolean) -> Unit,
    val back: () -> Unit,
    val complete: () -> Unit,
    /** Opens a screen by its id. */
    val show: (screenId: String) -> Unit,
    val ask: (permission: String) -> Unit,
    val setMode: (KopeesColorMode) -> Unit,
    val open: (url: String) -> Unit,
)

// Text

internal val evenLines = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)

/** A text size that stays the same whatever text size the phone is set to. */
@Composable
internal fun fixedSp(size: Double): TextUnit = with(LocalDensity.current) { size.dp.toSp() }

@Suppress("DEPRECATION")
@Composable
internal fun flowStyle(
    size: Double, weight: String, color: Rgba, align: String? = null, line: Double? = null, font: String? = null,
    spacing: Double = 0.0, evenNumbers: Boolean = false, grows: Boolean = true, italic: Boolean = false, decoration: String? = null,
): TextStyle {
    val fontSize = if (grows) size.sp else fixedSp(size)
    val fontWeight = FontWeight((weight.toIntOrNull() ?: 400).coerceIn(1, 1000))
    val fonts = LocalFlowFonts.current
    val family = font ?: fonts.body
    val file = remember(fonts, family, fontWeight, italic) { fonts.find(family, fontWeight.weight.toDouble(), italic) }
    val letters = remember(file, family, fontWeight) { file?.letters ?: Fonts.ofPhone(family, fontWeight) }
    return TextStyle(
        color = color.color, fontSize = fontSize, fontFamily = letters,
        // Each file is one weight, which the phone shouldn't thicken once more.
        fontWeight = if (file == null) fontWeight else FontWeight.Normal, fontSynthesis = if (file == null) null else FontSynthesis.None,
        fontStyle = if (italic && file == null) FontStyle.Italic else null,
        // A font without italics is slanted here: the phone only does that for its own.
        textGeometricTransform = if (italic && file?.file?.italic == false) TextGeometricTransform(skewX = -0.25f) else null,
        textDecoration = when (decoration) {
            "underline" -> TextDecoration.Underline
            "line_through" -> TextDecoration.LineThrough
            else -> null
        },
        letterSpacing = if (spacing == 0.0) TextUnit.Unspecified else (spacing / size).em,
        // In `em`, so lines grow as much as the letters do.
        lineHeight = if (line == null) TextUnit.Unspecified else (line / size).em, lineHeightStyle = evenLines,
        platformStyle = PlatformTextStyle(includeFontPadding = line == null), lineBreak = LineBreak.Paragraph,
        fontFeatureSettings = if (evenNumbers) "tnum" else null,
        textAlign = when (align) {
            "center" -> TextAlign.Center
            "right" -> TextAlign.Right
            "left" -> TextAlign.Left
            else -> TextAlign.Unspecified
        },
    )
}

/** Text that breaks and lines up as in Studio. */
@Composable
internal fun FlowText(
    text: String, size: Double, color: Rgba, modifier: Modifier = Modifier, weight: String = "400", align: String? = null, line: Double? = null,
    font: String? = null, spacing: Double = 0.0, lines: Int = Int.MAX_VALUE, mark: Pair<String, Rgba>? = null,
    /** Numbers of the same width, so a changing number doesn't shake. */
    evenNumbers: Boolean = false,
    /** Grows with the phone's text size. */
    grows: Boolean = true,
    /** TalkBack says it's a heading, and can jump to it. */
    isHeading: Boolean = false,
    /** What the flow changes about this one text. */
    style: KopeesValue? = null,
) {
    val letters = style?.text("case")
    val shown = Fonts.inCase(text, letters)
    val marked = mark?.let { Fonts.inCase(it.first, letters) }.orEmpty()
    val from = if (marked.isEmpty()) -1 else shown.indexOf(marked)
    val spans = if (mark == null || from < 0) emptyList() else listOf(
        AnnotatedString.Range(SpanStyle(color = Rgba.of(mark.second.readableText).color, background = mark.second.color), from, from + marked.length),
    )
    BasicText(
        AnnotatedString(shown, spans), if (isHeading) modifier.semantics { heading() } else modifier,
        flowStyle(
            size, style?.num("weight")?.toInt()?.toString() ?: weight, color, align, line, style?.text("family") ?: font,
            style?.num("letterSpacing")?.let { size * it / 100 } ?: spacing, evenNumbers, grows, style?.flag("italic") == true, style?.text("decoration"),
        ),
        overflow = if (lines == 1) TextOverflow.Ellipsis else TextOverflow.Clip, maxLines = lines,
    )
}

// Layout helpers

/** False in a block that is only as wide as its content. */
internal val LocalFillsWidth = compositionLocalOf { true }

/** As wide as its block, unless the block is as wide as its content. */
@Composable
internal fun Modifier.stretch(): Modifier = if (LocalFillsWidth.current) fillMaxWidth() else this

/** A filled box with a line inside its edge. */
internal fun Modifier.box(fill: Rgba, radius: Double, line: Rgba? = null, width: Double = 0.0): Modifier {
    val shape = RoundedCornerShape(max(0.0, radius).dp)
    val filled = background(fill.color, shape)
    return if (line == null || width <= 0) filled else filled.border(width.dp, line.color, shape)
}

internal fun sideOf(side: String?): BiasAlignment.Horizontal = BiasAlignment.Horizontal(if (side == "left") -1f else if (side == "right") 1f else 0f)
internal fun placeOf(side: String?): BiasAlignment = BiasAlignment(if (side == "left") -1f else if (side == "right") 1f else 0f, 0f)

/** Reaches over the space at both sides, without making its parent wider. */
internal fun Modifier.bleed(by: Dp): Modifier = layout { measurable, given ->
    if (!given.hasBoundedWidth) {
        val content = measurable.measure(given)
        return@layout layout(content.width, content.height) { content.place(0, 0) }
    }
    val extra = by.roundToPx()
    val wide = given.maxWidth + extra * 2
    val content = measurable.measure(given.copy(minWidth = wide, maxWidth = wide))
    layout(given.maxWidth, content.height) { content.place(-extra, 0) }
}

/** Puts views in rows: as many as fit, or two in each. */
internal sealed class RowStyle {
    /** Each as wide as it is. */
    object Fitting : RowStyle()

    /** Two in each row. An odd one out takes a whole row: the first or the last. */
    class Pairs(val wideFirst: Boolean, val sameHeight: Boolean) : RowStyle()
}

@Composable
internal fun Rows(style: RowStyle, gap: Double, content: @Composable () -> Unit) = Layout(content) { views, given ->
    val space = gap.dp.roundToPx()
    val width = if (given.hasBoundedWidth) given.maxWidth else 340.dp.roundToPx()
    val rows = ArrayList<List<Placeable>>()
    if (style is RowStyle.Pairs) {
        val alone = if (views.size % 2 == 0) null else if (style.wideFirst) 0 else views.size - 1
        val half = (width - space) / 2
        var index = 0
        while (index < views.size) {
            val row = if (index == alone) listOf(views[index]) else listOf(views[index], views[index + 1])
            val own = if (row.size == 1) width else half
            val height = if (style.sameHeight) row.maxOf { it.maxIntrinsicHeight(own) } else 0
            rows.add(row.map { it.measure(Constraints(own, own, height)) })
            index += row.size
        }
    } else {
        var row = ArrayList<Placeable>()
        var used = 0
        for (view in views) {
            val item = view.measure(Constraints(maxWidth = width))
            if (row.isNotEmpty() && used + item.width > width) {
                rows.add(row)
                row = ArrayList()
                used = 0
            }
            row.add(item)
            used += item.width + space
        }
        if (row.isNotEmpty()) rows.add(row)
    }
    val heights = rows.map { row -> row.maxOf { it.height } }
    layout(width, heights.sum() + space * max(0, rows.size - 1)) {
        var y = 0
        rows.forEachIndexed { index, row ->
            var x = 0
            for (item in row) {
                item.placeRelative(x, y)
                x += item.width + space
            }
            y += heights[index] + space
        }
    }
}

// Backgrounds

/** A solid color or a gradient, drawn as CSS does. */
@Composable
internal fun FillView(fill: KopeesValue?, base: Rgba, modifier: Modifier) {
    val stops = remember(fill) {
        if (fill == null || fill.text("kind") == "solid") return@remember emptyList()
        fill.list("stops").sortedBy { it.num("position") ?: 0.0 }.map { stop ->
            ((stop.num("position") ?: 0.0) / 100).toFloat().coerceIn(0f, 1f) to
                Rgba.of(stop.text("color") ?: "#000000").opacity((stop.num("opacity") ?: 100.0) / 100).color
        }
    }
    Canvas(modifier) {
        if (stops.size < 2) return@Canvas drawRect(stops.firstOrNull()?.second ?: fill?.text("color")?.let { Rgba.of(it).color } ?: base.color)
        drawRect(base.color)
        if (fill?.text("kind") == "radial") {
            // To the farthest corner from a point in the middle, a quarter of the way down.
            val radius = max(1f, hypot(size.width / 2, size.height * 0.75f))
            drawRect(Brush.radialGradient(*stops.toTypedArray(), center = Offset(size.width / 2, size.height * 0.25f), radius = radius))
        } else {
            val (start, end) = cssGradientEnds(fill?.num("angle") ?: 180.0, Rect(Offset.Zero, size))
            drawRect(Brush.linearGradient(*stops.toTypedArray(), start = start, end = end))
        }
    }
}

/** Where a CSS `linear-gradient` starts and ends: 0 degrees points up, and the corners get the first and last color. */
internal fun cssGradientEnds(degrees: Double, box: Rect): Pair<Offset, Offset> {
    val angle = degrees * PI / 180
    val half = (abs(box.width * sin(angle)) + abs(box.height * cos(angle))) / 2
    val away = Offset((sin(angle) * half).toFloat(), (-cos(angle) * half).toFloat())
    return box.center - away to box.center + away
}
