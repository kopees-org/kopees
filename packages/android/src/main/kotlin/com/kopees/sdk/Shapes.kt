package com.kopees.sdk

import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Shapes and layers. The same as `packages/core/src/shapes.ts`. */
internal object Shapes {
    /** Without its see-through part: pieces of one shape overlap, and would show where they do. */
    private fun solid(hex: String) = if (hex.length == 9) hex.take(7) else hex

    fun strokeColor(shape: KopeesValue) = solid(shape.text("strokeColor") ?: shape.text("color") ?: "accent")

    /** Pieces to draw in the shape's box, back to front, before it's turned. Empty for a kind this version doesn't know. */
    fun pieces(shape: KopeesValue): List<DrawnShape> {
        val w = shape.num("width") ?: 120.0
        val h = shape.num("height") ?: 120.0
        val fill = if (shape["filled"]?.boolean == false) null else solid(shape.text("color") ?: "accent")
        val line = shape.num("strokeWidth") ?: 0.0
        val stroke = if (line > 0) strokeColor(shape) else null
        // The outline stays inside the box.
        val inset = minOf(line, w, h) / 2
        val cx = w / 2
        val cy = h / 2
        val r = max(0.0, min(w, h) / 2 - inset)

        fun path(points: List<DrawnShape.Point>, color: String, width: Double) = DrawnShape(DrawnShape.Kind.Line(points, width), stroke = color)
        fun outline(points: List<DrawnShape.Point>) = listOfNotNull(stroke?.let { path(points + points.first(), it, line) })
        fun filled(kind: DrawnShape.Kind, rotate: Double = 0.0) = listOfNotNull(fill?.let { DrawnShape(kind, it, rotate = rotate) })
        fun box(kind: DrawnShape.Kind) = listOf(DrawnShape(kind, fill, stroke = stroke, strokeWidth = if (stroke == null) 0.0 else line))
        val square = List(4) { 0.0 }

        /** Corners on a circle around the middle, the first one at the top. */
        fun around(count: Int, radius: Double, from: Double = 0.0) = List(count) {
            val turn = (from + it * 360.0 / count) * PI / 180
            DrawnShape.Point(cx + sin(turn) * radius, cy - cos(turn) * radius)
        }

        return when (shape.text("kind")) {
            "rectangle" -> {
                val corner = max(0.0, minOf(shape.num("radius") ?: 0.0, w / 2, h / 2) - inset)
                box(DrawnShape.Kind.Rect(inset, inset, w - inset * 2, h - inset * 2, List(4) { corner }))
            }
            "ellipse" -> box(DrawnShape.Kind.Oval(cx, cy, cx - inset, cy - inset))
            "triangle" -> {
                val base = w - inset * 2
                val length = h - inset * 2
                filled(DrawnShape.Kind.Triangle(cx, inset, length, base)) +
                    outline(listOf(DrawnShape.Point(cx, inset), DrawnShape.Point(cx + base / 2, inset + length), DrawnShape.Point(cx - base / 2, inset + length)))
            }
            "diamond" -> {
                val side = r * sqrt(2.0)
                filled(DrawnShape.Kind.Rect(cx - side / 2, cy - side / 2, side, side, square), 45.0) + outline(around(4, r))
            }
            "hexagon" -> {
                // Three bars across each other cover it without a seam.
                val tall = r * sqrt(3.0)
                listOf(0.0, 60.0, 120.0).flatMap { filled(DrawnShape.Kind.Rect(cx - r / 2, cy - tall / 2, r, tall, square), it) } + outline(around(6, r, 30.0))
            }
            "star" -> {
                // Five triangles, one from each tip to the two dents past the middle.
                val tips = around(5, r)
                val tenth = PI / 5
                val inner = r * cos(2 * tenth) / cos(tenth)
                val dents = around(5, inner, 36.0)
                tips.flatMapIndexed { i, tip -> filled(DrawnShape.Kind.Triangle(tip.x, tip.y, r + inner * cos(2 * tenth), 2 * inner * sin(2 * tenth)), i * 72.0) } +
                    outline(tips.zip(dents).flatMap { (tip, dent) -> listOf(tip, dent) })
            }
            "line", "arrow" -> {
                val color = solid(shape.text("color") ?: shape.text("strokeColor") ?: "accent")
                val width = min(if (line == 0.0) 3.0 else line, h)
                val from = width / 2
                val to = w - width / 2
                val head = max(0.0, min(h / 2 - from, w / 2))
                listOfNotNull(
                    path(listOf(DrawnShape.Point(from, cy), DrawnShape.Point(to, cy)), color, width),
                    if (shape.text("kind") == "arrow") {
                        path(listOf(DrawnShape.Point(to - head, cy - head), DrawnShape.Point(to, cy), DrawnShape.Point(to - head, cy + head)), color, width)
                    } else null,
                )
            }
            else -> emptyList()
        }
    }

    /** Whether a shape is drawn with its gradient. Other kinds are made of several pieces, and use the color. */
    fun hasGradient(shape: KopeesValue): Boolean =
        shape["gradient"] != null && shape["filled"]?.boolean != false && shape.text("kind") in listOf("rectangle", "ellipse")

    /** How near an element is, among those in its part of the screen. The main button is at 0. */
    fun layerOf(block: KopeesValue): Double {
        val layout = block["layout"]
        layout?.num("layer")?.let { return it }
        if ((block.text("slot") ?: "body") == "body" && (layout?.text("verticalAlign") ?: "flow") != "flow") return 10.0
        return if ((layout?.num("offsetX") ?: 0.0) != 0.0 || (layout?.num("offsetY") ?: 0.0) != 0.0) 2.0 else 0.0
    }
}

private val OvalShape = GenericShape { size, _ -> addOval(Rect(Offset.Zero, size)) }

/** A shape of the flow. It may be wider than the screen's content, and keeps its size. */
@Composable
internal fun ShapeView(shape: KopeesValue, side: Alignment, theme: FlowTheme) {
    val width = shape.num("width") ?: 120.0
    val height = shape.num("height") ?: 120.0
    val pieces = remember(shape) { Shapes.pieces(shape) }
    val box = Modifier.wrapContentSize(side, unbounded = true).size(width.dp, height.dp).rotate((shape.num("rotate") ?: 0.0).toFloat()).clearAndSetSemantics { }
    if (!Shapes.hasGradient(shape)) return DrawingView(pieces, 1.0, theme, box)
    val outline: Shape = if (shape.text("kind") == "ellipse") OvalShape else RoundedCornerShape(minOf(shape.num("radius") ?: 0.0, width / 2, height / 2).dp)
    val line = shape.num("strokeWidth") ?: 0.0
    Box(box) {
        FillView(shape["gradient"], Rgba.of("#00000000"), Modifier.fillMaxSize().clip(outline))
        if (line > 0) Box(Modifier.fillMaxSize().border(line.dp, theme.drawn(Shapes.strokeColor(shape)).color, outline))
    }
}
