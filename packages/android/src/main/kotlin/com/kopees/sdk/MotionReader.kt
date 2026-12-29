package com.kopees.sdk

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.sqrt

/** From -1 to 1. x is 1 when the right side is down, y is 1 when the top leans back. */
internal data class Tilt(val x: Double = 0.0, val y: Double = 0.0)

/** Finds shakes and tilts in what the phone's sensor says. The same numbers as `packages/core/src/motion.ts`. */
internal class MotionReader {
    private var jolts = emptyList<Double>()
    private var quietUntil = Double.NEGATIVE_INFINITY
    private var last: Double? = null
    private val now = DoubleArray(2)
    private val middle = DoubleArray(2)

    var tilt = Tilt()
        private set

    /** How the phone is pulled, in g. True when it was just shaken. */
    fun read(x: Double, y: Double, z: Double, atMs: Double): Boolean {
        var shaken = false
        if (abs(sqrt(x * x + y * y + z * z) - 1) > 1.2 && atMs >= quietUntil && atMs - (jolts.lastOrNull() ?: Double.NEGATIVE_INFINITY) >= 80) {
            jolts = jolts.filter { atMs - it < 1000 } + atMs
            if (jolts.size >= 3) {
                shaken = true
                jolts = emptyList()
                quietUntil = atMs + 1000
            }
        }
        val angles = doubleArrayOf(-asin(x.coerceIn(-1.0, 1.0)), atan2(z, max(0.0, y)))
        val passed = last?.let { max(0.0, atMs - it) } ?: Double.POSITIVE_INFINITY
        last = atMs
        for (axis in 0..1) {
            now[axis] += (angles[axis] - now[axis]) * (1 - exp(-passed / 100))
            middle[axis] += (now[axis] - middle[axis]) * (1 - exp(-passed / 4000))
        }
        fun part(axis: Int) = ((now[axis] - middle[axis]) / (20 * PI / 180)).coerceIn(-1.0, 1.0)
        tilt = Tilt(part(0), part(1))
        return shaken
    }

    companion object {
        /** Whether something on the screen moves when the phone is tilted. */
        fun followsTilt(screen: KopeesValue): Boolean =
            (screen["backgroundMedia"]?.list("layers").orEmpty() + screen["decor"]?.list("items").orEmpty()).any { (it.num("tilt") ?: 0.0) != 0.0 }
    }
}
