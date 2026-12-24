package com.kopees.sdk

import kotlin.math.floor

/** `Math.round`: halves go up, also below zero. */
internal val Double.jsRounded: Double get() = floor(this + 0.5)

/** A ruler or slider for a number. The same steps as `packages/core/src/picker.ts`. */
internal data class NumberPicker(private val json: KopeesValue) {
    /** A number and its unit, such as `172` and `cm`, or `5′ 8″` and nothing. */
    data class Shown(val number: String, val unit: String)

    val style: String = json.text("style") ?: "ruler"
    val min: Double = json.num("min") ?: 0.0
    val max: Double = json.num("max") ?: 100.0
    val step: Double = json.num("step") ?: 1.0
    val initial: Double = json.num("initial") ?: 0.0
    val unit: String = json.text("unit").orEmpty()
    private val altUnit: String = json.text("altUnit") ?: "none"

    /** The label of the second unit, when there is one. */
    val altLabel: String? = when (altUnit) {
        "ft_in" -> "ft"
        "lb" -> "lb"
        else -> null
    }
    val stickers: List<String> = json.list("stickers").mapNotNull { it.string }
    val minLabel: String? = json.text("minLabel")
    val maxLabel: String? = json.text("maxLabel")

    /** Each step is a mark on the ruler, so there has to be an end to them. */
    val steps: Int = run {
        // `min` and `max` can be the wrong way around.
        val count = floor(tidy((maxOf(min, max) - min) / step))
        if (count.isNaN() || count.isInfinite()) 1 else count.coerceIn(1.0, 600.0).toInt()
    }

    /** Rounds away what adding steps like 0.1 leaves behind. */
    private fun tidy(number: Double) = (number * 1000).jsRounded / 1000

    fun valueAt(step: Double): Double = tidy(min + step.jsRounded.coerceIn(0.0, steps.toDouble()) * this.step)

    fun stepOf(value: Double): Int {
        val step = ((value - min) / this.step).jsRounded
        return if (step.isNaN()) 0 else step.coerceIn(0.0, steps.toDouble()).toInt()
    }

    /** The number to show: the person's answer, or where the picker starts. */
    fun valueFor(answer: KopeesValue?): Double = valueAt(stepOf(answer?.number ?: initial).toDouble())

    /** How far along a value is, from 0 to 1. */
    fun shareOf(value: Double): Double = stepOf(value).toDouble() / steps

    fun text(value: Double, alt: Boolean = false): Shown {
        if (alt && altUnit == "ft_in") {
            val inches = (value / 2.54).jsRounded.toInt()
            return Shown("${Math.floorDiv(inches, 12)}′ ${inches % 12}″", "")
        }
        if (alt && altUnit == "lb") return Shown((value * 2.20462).jsRounded.jsText, "lb")
        return Shown(withCommas(value), unit)
    }

    /** The first sticker at the low end, the last at the high end. */
    fun stickerAt(value: Double): String? = stickers.getOrNull(minOf(stickers.size - 1, (shareOf(value) * stickers.size).toInt()))

    private fun withCommas(value: Double): String {
        val text = value.jsText
        val whole = text.substringBefore('.').removePrefix("-")
        val grouped = whole.reversed().chunked(3).joinToString(",").reversed()
        return (if (text.startsWith("-")) "-" else "") + grouped + (if ('.' in text) "." + text.substringAfter('.') else "")
    }
}
