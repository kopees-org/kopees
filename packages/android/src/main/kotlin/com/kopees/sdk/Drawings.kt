package com.kopees.sdk

import kotlin.math.PI
import kotlin.math.atan
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.tan

/** One shape of a drawing, in the drawing's own coordinates. */
internal data class DrawnShape(
    val kind: Kind,
    /** `primary`, `accent`, `blend` or a hex color. A line has only a stroke. */
    val fill: String? = null,
    val opacity: Double = 1.0,
    val rotate: Double = 0.0,
    val stroke: String? = null,
    val strokeWidth: Double = 0.0,
    /** Lies inside the others, so it doesn't widen the white edge around a sticker. */
    val inner: Boolean = false,
) {
    data class Point(val x: Double, val y: Double)

    sealed class Kind {
        data class Oval(val cx: Double, val cy: Double, val rx: Double, val ry: Double) : Kind()

        /** Corners: top left, top right, bottom right, bottom left. */
        data class Rect(val x: Double, val y: Double, val width: Double, val height: Double, val corners: List<Double>) : Kind()

        /** Its tip is at `x`, `y`. It points up, before it's turned around its tip. */
        data class Triangle(val x: Double, val y: Double, val length: Double, val base: Double) : Kind()
        data class Line(val points: List<Point>, val width: Double) : Kind()
    }

    /** Wider on all sides, for the white edge around a sticker. */
    fun grown(by: Double, color: String): DrawnShape {
        val ring = stroke != null
        // A ring grows through its line, not its size.
        val grow = if (ring) 0.0 else by
        val edge = if (ring) strokeWidth + by * 2 else 0.0
        val out = copy(opacity = 1.0, fill = fill?.let { color }, stroke = stroke?.let { color })
        return when (kind) {
            is Kind.Line -> out.copy(kind = kind.copy(width = kind.width + by * 2))
            is Kind.Triangle -> {
                val half = atan(kind.base / 2 / kind.length)
                // A thin tip would grow into a long needle.
                val ahead = min(by * 2.4, by / sin(half))
                val turn = rotate * PI / 180
                val base = 2 * (ahead * tan(half) + (kind.length + by) * tan(half) + by)
                out.copy(kind = Kind.Triangle(kind.x + sin(turn) * ahead, kind.y - cos(turn) * ahead, kind.length + ahead + by, base))
            }
            is Kind.Oval -> out.copy(strokeWidth = edge, kind = kind.copy(rx = kind.rx + grow, ry = kind.ry + grow))
            is Kind.Rect -> out.copy(
                strokeWidth = edge,
                kind = Kind.Rect(kind.x - grow, kind.y - grow, kind.width + grow * 2, kind.height + grow * 2, kind.corners.map { it + grow }),
            )
        }
    }

    companion object {
        /** Null for a kind this version doesn't know. */
        fun of(json: KopeesValue): DrawnShape? {
            fun n(key: String) = json.num(key) ?: 0.0
            val kind = when (json.text("kind")) {
                "oval" -> Kind.Oval(n("cx"), n("cy"), n("rx"), n("ry"))
                "rect" -> {
                    val corners = json.list("radius").mapNotNull { it.number }
                    Kind.Rect(n("x"), n("y"), n("width"), n("height"), if (corners.size == 4) corners else List(4) { n("radius") })
                }
                "triangle" -> Kind.Triangle(n("x"), n("y"), n("length"), n("base"))
                "line" -> Kind.Line(
                    json.list("points").mapNotNull { point ->
                        point.list?.takeIf { it.size == 2 }?.let { Point(it[0].number ?: 0.0, it[1].number ?: 0.0) }
                    },
                    n("width"),
                )
                else -> return null
            }
            return DrawnShape(
                kind, json.text("fill"), json.num("opacity") ?: 1.0, n("rotate"), json.text("stroke") ?: json.text("color"), n("strokeWidth"), json.flag("inner"),
            )
        }
    }
}

/** The built-in drawings, from `packages/core/src/stickers.ts` and `visuals.ts`. */
internal object Drawings {
    const val STICKER_BOX = 100.0
    const val ILLUSTRATION_WIDTH = 280.0
    const val ILLUSTRATION_HEIGHT = 160.0

    private val all: KopeesValue by lazy { runCatching { KopeesValue.parse(GeneratedData.drawings) }.getOrDefault(KopeesValue.Null) }
    private fun shapes(group: String) = all[group]?.map.orEmpty().mapValues { (_, shapes) -> shapes.list.orEmpty().mapNotNull(DrawnShape::of) }

    val stickers: Map<String, List<DrawnShape>> by lazy { shapes("stickers") }
    val illustrations: Map<String, List<DrawnShape>> by lazy { shapes("illustrations") }

    /** `from`, `to` and `edge` for each 3D icon. */
    val icons3d: Map<String, KopeesValue> by lazy { all["icons3d"]?.map.orEmpty() }

    /** `None` is a built-in name this version doesn't know. */
    enum class StickerKind { Drawn, Image, Emoji, None }

    fun kindOf(sticker: String): StickerKind = when {
        sticker in stickers -> StickerKind.Drawn
        sticker.startsWith("https://", ignoreCase = true) -> StickerKind.Image
        sticker.length > 16 || sticker.any { it in 'a'..'z' || it in 'A'..'Z' || it in "_:/" } -> StickerKind.None
        else -> StickerKind.Emoji
    }

    private val cutout = Regex("^https://[^?#]+\\.png([?#]|$)", RegexOption.IGNORE_CASE)

    /**
     * A PNG by its address, so probably a cut-out with nothing behind it. Answer tiles leave out the
     * white edge that other pictures get.
     */
    fun isCutout(sticker: String): Boolean = cutout.containsMatchIn(sticker)

    /** The shapes of a pattern behind a screen of this size, back to front. */
    fun pattern(name: String, width: Double, height: Double, color: String): List<DrawnShape> {
        if (width <= 0 || height <= 0) return emptyList()
        fun oval(cx: Double, cy: Double, rx: Double, ry: Double, opacity: Double) = DrawnShape(DrawnShape.Kind.Oval(cx, cy, rx, ry), color, opacity)
        fun rect(x: Double, y: Double, w: Double, h: Double) = DrawnShape(DrawnShape.Kind.Rect(x, y, w, h, List(4) { 0.0 }), color)
        fun rows(gap: Double) = 0 until ceil(height / gap).toInt()
        return when (name) {
            "sunburst" -> {
                val length = hypot(width, height)
                val base = 2 * length * tan(PI / 14 / 2)
                List(14) { DrawnShape(DrawnShape.Kind.Triangle(width / 2, height * 0.36, length, base), color, rotate = it * 360.0 / 14) }
            }
            "dots" -> {
                val gap = width / 9
                rows(gap).flatMap { row -> List(9) { oval((it + 0.5) * gap, (row + 0.5) * gap, 2.0, 2.0, 1.0) } }
            }
            "grid" -> {
                val gap = width / 8
                List(7) { rect((it + 1) * gap - 0.5, 0.0, 1.0, height) } + rows(gap).map { rect(0.0, (it + 0.5) * gap - 0.5, width, 1.0) }
            }
            "checker" -> {
                val size = width / 6
                rows(size).flatMap { row -> List(3) { rect((it * 2 + row % 2) * size, row * size, size, size) } }
            }
            "blobs" -> listOf(
                oval(width * 0.98, height * 0.06, width * 0.42, width * 0.42, 1.0),
                oval(width * 0.02, height * 0.44, width * 0.26, width * 0.26, 0.7),
                oval(width * 0.86, height * 0.97, width * 0.5, width * 0.5, 0.85),
            )
            "rings" -> listOf(0.95, 0.72, 0.5, 0.3).map { oval(width / 2, height * 0.36, width * it, width * it, 0.28) }
            "hills" -> listOf(
                oval(width * 0.12, height * 1.02, width * 0.75, height * 0.26, 0.45),
                oval(width * 0.92, height * 1.06, width * 0.8, height * 0.26, 0.7),
                oval(width * 0.4, height * 1.16, width, height * 0.26, 1.0),
            )
            "arch" -> listOf(oval(width / 2, height * 0.46 + width * 1.1, width * 1.1, width * 1.1, 1.0))
            "stripes" -> List(3) { rect(it * 2 * width / 5, 0.0, width / 5, height) }
            else -> emptyList()
        }
    }

    /** Cards for a drifting row or column: enough copies in a row that its end is never seen. */
    fun <T> driftOrder(items: List<T>, lane: Int, least: Int): List<T> {
        if (items.isEmpty()) return emptyList()
        val from = (items.size * lane / 2) % items.size
        val turned = items.drop(from) + items.take(from)
        return List((least + items.size - 1) / items.size) { turned }.flatten()
    }
}

/** One sticker's own way of moving, so a group doesn't move as one. */
internal data class StickerPath(
    /** Seconds for one round. */
    val duration: Double,
    /** Where in the round it starts, 0 to 1. */
    val phase: Double,
    /** How far it moves sideways, and turns in degrees, on the way. */
    val sway: Double,
    val turn: Double,
) {
    companion object {
        fun of(y: Double, size: Double, index: Int, motion: String, speed: Double): StickerPath {
            val odd = if (index % 2 == 0) 1.0 else -1.0
            // Steps of the golden ratio spread any number of stickers evenly.
            val spread = (index * 0.618034) % 1
            if (motion == "float") return StickerPath((2.6 + spread * 1.8) / speed, spread, 5 * odd, 4 * odd)
            // Big ones are nearer, so they pass faster.
            val near = min(1.0, size / 110)
            return StickerPath((11.5 - near * 4.5 + spread * 1.5) / speed, max(0.0, min(1.0, y / 100)), (10 + spread * 16) * odd, (40 + spread * 70) * odd)
        }
    }
}
