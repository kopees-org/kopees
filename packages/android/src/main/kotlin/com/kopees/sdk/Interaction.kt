package com.kopees.sdk

import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** How far something is from its own place, size, angle and opacity. */
internal data class Pose(
    /** Percent of the screen's width and height. */
    val x: Double = 0.0,
    val y: Double = 0.0,
    val scale: Double = 1.0,
    val rotate: Double = 0.0,
    /** Percent. */
    val opacity: Double = 100.0,
)

/** Movements after a tap or when a screen opens. The same times and places as `packages/core/src/interactions.ts`. */
internal data class Interaction(
    val id: String,
    val on: String,
    val tapId: String?,
    val label: String?,
    val direction: String?,
    val value: String?,
    val screenId: String?,
    /** What happens after the last step. */
    val end: String,
    val steps: List<Step>,
    val totalMs: Double,
    val sound: Sound? = null,
) {
    data class Step(
        /** `block:title`, `sticker:sun`, `layer:sun` or `cta`. */
        val target: String,
        val x: Double? = null,
        val y: Double? = null,
        val scale: Double? = null,
        val rotate: Double? = null,
        val opacity: Double? = null,
        val easing: String = "linear",
        val startMs: Double = 0.0,
        val endMs: Double = 0.0,
    )

    data class Sound(
        val url: String,
        /** From 0 to 1. */
        val volume: Double,
        val delayMs: Double,
        /** Goes on until people leave the screen. */
        val loops: Boolean,
    ) {
        companion object {
            private val NAME = Regex("[a-z][a-z0-9_]*")

            /** Null when there is none, or its source is neither a name nor an https address. */
            fun of(json: KopeesValue?): Sound? {
                val source = json?.text("source") ?: return null
                val url = when {
                    source.startsWith("https://") -> source
                    NAME.matches(source) -> "https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/core/sounds/$source.m4a"
                    else -> return null
                }
                return Sound(url, (json.num("volume") ?: 100.0).coerceIn(0.0, 100.0) / 100, json.num("delayMs") ?: 0.0, json.flag("loop"))
            }
        }
    }

    val targets: Set<String> = steps.mapTo(LinkedHashSet()) { it.target }

    /** With animations switched off, things don't travel: they fade to how they end. */
    fun reduced(from: Map<String, Pose>): Interaction {
        val short = min(REDUCED_MS, totalMs)
        return copy(totalMs = short, steps = targets.flatMap { target ->
            val end = pose(target, Double.POSITIVE_INFINITY, from[target] ?: Pose())
            listOf(Step(target, end.x, end.y, end.scale, end.rotate), Step(target, opacity = end.opacity, endMs = short))
        })
    }

    /** Where a target is at a moment. `from` is where it was when the interaction started. */
    fun pose(target: String, ms: Double, from: Pose = Pose()): Pose {
        val own = steps.filter { it.target == target && it.startMs <= ms }.sortedBy { it.startMs }
        fun place(start: Double, key: (Step) -> Double?): Double {
            val moves = own.filter { key(it) != null }
            var value = start
            moves.forEachIndexed { index, step ->
                // A later step takes over from wherever this one got to.
                val until = min(ms, moves.getOrNull(index + 1)?.startMs ?: ms)
                val part = if (step.endMs > step.startMs) (until - step.startMs) / (step.endMs - step.startMs) else 1.0
                value += (key(step)!! - value) * progress(step.easing, part)
            }
            return value
        }
        return Pose(
            place(from.x) { it.x }, place(from.y) { it.y }, max(0.0, place(from.scale) { it.scale }), place(from.rotate) { it.rotate },
            // A spring may go past its end, but nothing is less than invisible.
            place(from.opacity) { it.opacity }.coerceIn(0.0, 100.0),
        )
    }

    companion object {
        /** Cut off here, so nobody waits longer for the next screen. */
        const val LONGEST_MS = 20_000.0

        /** How long it takes with animations switched off. */
        const val REDUCED_MS = 220.0

        fun of(json: KopeesValue): Interaction {
            var total = 0.0
            var groupStart = 0.0
            val steps = json.list("steps").map { step ->
                if (!step.flag("withPrevious")) groupStart = total
                val start = min(LONGEST_MS, groupStart + (step.num("delayMs") ?: 0.0))
                val stop = min(LONGEST_MS, start + (step.num("durationMs") ?: 400.0))
                total = max(total, stop)
                val kind = step.text("kind").orEmpty()
                Step(
                    if (kind == "cta") "cta" else "$kind:${step.text("id").orEmpty()}", step.num("x"), step.num("y"), step.num("scale"), step.num("rotate"),
                    step.num("opacity"), step.text("easing") ?: "ease_in_out", start, stop,
                )
            }
            val on = json.text("on") ?: "tap"
            val then = json.text("then") ?: "none"
            return Interaction(
                json.text("id").orEmpty(), on, json.text("tapId"), json.text("label"), json.text("direction"), json.text("value"), json.text("screenId"),
                // The main button always goes on, so nobody gets stuck.
                if (on == "cta" && then == "none") "next" else then, steps, total, Sound.of(json["sound"]),
            )
        }

        /** Which way a finger went, or null when it was too short or too slanted to be a swipe. In dp. */
        fun swipeDirection(dx: Double, dy: Double): String? {
            val far = max(abs(dx), abs(dy))
            if (far < 48 || far < min(abs(dx), abs(dy)) * 1.5) return null
            if (far == abs(dx)) return if (dx > 0) "right" else "left"
            return if (dy > 0) "down" else "up"
        }

        /** The interaction that a changed answer starts. With a `value`, only when that option was just picked. */
        fun forAnswer(all: List<Interaction>, screen: KopeesValue, before: Map<String, KopeesValue>, after: Map<String, KopeesValue>): Interaction? = all.firstOrNull { each ->
            val block = if (each.on == "answer") screen.list("blocks").firstOrNull { it.text("id") == each.tapId } else null
            // Typed text and numbers change with every key, so they start nothing.
            val key = block?.takeIf { it.text("type") != "text_input" }?.text("answerKey")
            val answer = key?.let(after::get) ?: return@firstOrNull false
            if (each.value == null) answer != before[key] else picks(answer, each.value) && before[key]?.let { picks(it, each.value) } != true
        }

        private fun picks(answer: KopeesValue, value: String): Boolean =
            answer.boolean?.let { it.toString() == value } ?: (answer.string == value || answer.strings?.contains(value) == true)

        /** How far a step has moved when this part of its time is over. */
        fun progress(easing: String, part: Double): Double {
            if (part <= 0) return 0.0
            if (part >= 1) return 1.0
            val (x1, y1, x2, y2) = when (easing) {
                "ease_out" -> listOf(0.16, 1.0, 0.3, 1.0)
                "spring" -> listOf(0.34, 1.56, 0.64, 1.0)
                "linear" -> return part
                else -> listOf(0.45, 0.0, 0.55, 1.0)
            }
            fun at(a: Double, b: Double, t: Double) = 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t
            var low = 0.0
            var high = 1.0
            repeat(24) {
                val middle = (low + high) / 2
                if (at(x1, x2, middle) < part) low = middle else high = middle
            }
            return at(y1, y2, (low + high) / 2)
        }
    }
}
