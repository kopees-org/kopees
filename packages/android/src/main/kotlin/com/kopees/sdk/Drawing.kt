package com.kopees.sdk

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import kotlin.math.max
import kotlin.math.min

private const val EDGE = 4.5

/** Draws a sticker, an illustration or a pattern. */
@Composable
internal fun DrawingView(
    shapes: List<DrawnShape>, scale: Double, theme: FlowTheme, modifier: Modifier,
    /** A white edge and a soft shadow, like a sticker you can peel off. */
    outline: Boolean = false,
    /** Room around the drawing for its edge. */
    margin: Double = 0.0,
    opacity: Double = 1.0,
) = Canvas(modifier) {
    val pixels = (scale * density).toFloat()
    val room = margin.dp.toPx()
    withTransform({
        translate(room, room)
        scale(pixels, pixels, Offset.Zero)
    }) {
        if (outline) {
            val edges = shapes.filter { !it.inner }
            withTransform({ translate(0f, (Drawings.STICKER_BOX * 0.045).toFloat()) }) {
                layer(0.14) { for (shape in edges) draw(shape.grown(EDGE, "#000000"), theme) }
            }
            for (shape in edges) draw(shape.grown(EDGE, "#FFFFFF"), theme)
        }
        for (shape in shapes) draw(shape, theme, opacity)
    }
}

/** Draws together, and then fades as one picture. */
private inline fun DrawScope.layer(opacity: Double, draw: () -> Unit) {
    val canvas = drawContext.canvas
    canvas.saveLayer(Rect(-10_000f, -10_000f, 10_000f, 10_000f), Paint().apply { alpha = opacity.toFloat() })
    draw()
    canvas.restore()
}

private fun DrawScope.draw(shape: DrawnShape, theme: FlowTheme, share: Double = 1.0) {
    val opacity = shape.opacity * share
    val path = Path()
    val pivot: Offset
    when (val kind = shape.kind) {
        is DrawnShape.Kind.Line -> {
            val color = theme.drawn(shape.stroke ?: return).color
            kind.points.forEachIndexed { index, point -> if (index == 0) path.moveTo(point.x.toFloat(), point.y.toFloat()) else path.lineTo(point.x.toFloat(), point.y.toFloat()) }
            return drawPath(path, color, opacity.toFloat(), Stroke(kind.width.toFloat(), cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
        is DrawnShape.Kind.Triangle -> {
            pivot = Offset(kind.x.toFloat(), kind.y.toFloat())
            path.moveTo(pivot.x, pivot.y)
            path.lineTo((kind.x + kind.base / 2).toFloat(), (kind.y + kind.length).toFloat())
            path.lineTo((kind.x - kind.base / 2).toFloat(), (kind.y + kind.length).toFloat())
            path.close()
        }
        is DrawnShape.Kind.Oval -> {
            pivot = Offset(kind.cx.toFloat(), kind.cy.toFloat())
            path.addOval(Rect((kind.cx - kind.rx).toFloat(), (kind.cy - kind.ry).toFloat(), (kind.cx + kind.rx).toFloat(), (kind.cy + kind.ry).toFloat()))
        }
        is DrawnShape.Kind.Rect -> {
            val box = Rect(Offset(kind.x.toFloat(), kind.y.toFloat()), Size(kind.width.toFloat(), kind.height.toFloat()))
            pivot = box.center
            // Corners that don't fit are made smaller together, as in CSS.
            val (tl, tr, br, bl) = kind.corners
            val fit = min(
                min(kind.width / max(tl + tr, 0.001), kind.width / max(bl + br, 0.001)), min(kind.height / max(tl + bl, 0.001), kind.height / max(tr + br, 0.001)),
            )
            val corners = kind.corners.map { CornerRadius((it * min(1.0, fit)).toFloat()) }
            path.addRoundRect(RoundRect(box, corners[0], corners[1], corners[2], corners[3]))
        }
    }
    withTransform({ if (shape.rotate != 0.0) rotate(shape.rotate.toFloat(), pivot) }) {
        val paint = { alpha: Float ->
            shape.fill?.let { name ->
                val brush = if (name == "blend") {
                    val (start, end) = cssGradientEnds(135.0, path.getBounds())
                    Brush.linearGradient(listOf(theme.accent.color, theme.accent.darker.color), start, end)
                } else SolidColor(theme.drawn(name).color)
                drawPath(path, brush, alpha)
            }
            if (shape.stroke != null && shape.strokeWidth > 0) drawPath(path, theme.drawn(shape.stroke).color, alpha, Stroke(shape.strokeWidth.toFloat()))
        }
        // As one layer, so a line doesn't show the fill below it.
        if (opacity < 1 && shape.fill != null && shape.stroke != null) layer(opacity) { paint(1f) } else paint(opacity.toFloat())
    }
}

@Composable
internal fun IllustrationView(name: String, height: Double, context: FlowContext) {
    val scale = max(0.0, min(height / Drawings.ILLUSTRATION_HEIGHT, (context.width - FlowContext.SIDE * 2) / Drawings.ILLUSTRATION_WIDTH))
    DrawingView(
        Drawings.illustrations[name].orEmpty(), scale, context.theme,
        Modifier.size((Drawings.ILLUSTRATION_WIDTH * scale).dp, (Drawings.ILLUSTRATION_HEIGHT * scale).dp).clip(RoundedCornerShape((20 * scale).dp)),
    )
}

/** Room a sticker's white edge needs around it. */
internal fun edgeRoom(sticker: String, size: Double, outline: Boolean): Double =
    if (outline && Drawings.kindOf(sticker) == Drawings.StickerKind.Drawn) size * 0.15 else 0.0

/** A built-in sticker, an emoji or a picture. Nothing for a name this version doesn't know. */
@Composable
internal fun StickerView(sticker: String, size: Double, theme: FlowTheme, modifier: Modifier = Modifier, outline: Boolean = false) {
    val kind = Drawings.kindOf(sticker)
    if (kind == Drawings.StickerKind.None) return
    Box(modifier.size(size.dp).clearAndSetSemantics { }, Alignment.Center) {
        when (kind) {
            Drawings.StickerKind.Image -> {
                val shape = RoundedCornerShape((size * 0.18).dp)
                RemoteImage(sticker, Modifier.size(size.dp).clip(shape))
                if (outline) Box(Modifier.size(size.dp).border(max(2.0, size * 0.045).dp, Color.White, shape))
            }
            Drawings.StickerKind.Drawn -> {
                val margin = edgeRoom(sticker, size, outline)
                DrawingView(Drawings.stickers[sticker].orEmpty(), size / Drawings.STICKER_BOX, theme, Modifier.requiredSize((size + margin * 2).dp), outline, margin)
            }
            else -> BasicText(sticker, style = TextStyle(fontSize = fixedSp(size * 0.78)), softWrap = false, maxLines = 1)
        }
    }
}
