package com.kopees.sdk

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlin.math.abs

internal val LocalTilt = staticCompositionLocalOf<State<Tilt>?> { null }

/** Listens to how the phone moves, only on screens that use it. Android asks people nothing for this. */
@Composable
internal fun rememberTilt(tilts: Boolean, shake: (() -> Unit)?): State<Tilt> {
    val context = LocalContext.current
    val tilt = remember { mutableStateOf(Tilt()) }
    val shaken by rememberUpdatedState(shake)
    val listens = tilts || shake != null
    LifecycleResumeEffect(listens, tilts) {
        val manager = if (listens) context.getSystemService(Context.SENSOR_SERVICE) as? SensorManager else null
        val reader = MotionReader()
        val listener = object : SensorEventListener {
            override fun onSensorChanged(event: SensorEvent) {
                fun g(axis: Int) = event.values[axis].toDouble() / SensorManager.GRAVITY_EARTH
                val isShake = reader.read(g(0), g(1), g(2), event.timestamp / 1e6)
                if (tilts) tilt.value = reader.tilt
                if (isShake) shaken?.invoke()
            }

            override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
        }
        manager?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)?.let { manager.registerListener(listener, it, SensorManager.SENSOR_DELAY_GAME) }
        onPauseOrDispose {
            manager?.unregisterListener(listener)
            tilt.value = Tilt()
        }
    }
    return tilt
}

/** Moves this when the phone is tilted, by `amount` percent of the screen's width. With `covers`, its edges stay out of sight. */
@Composable
internal fun Modifier.tilted(amount: Double?, covers: Boolean = false): Modifier {
    val tilt = LocalTilt.current
    val player = LocalInteractions.current
    if (amount == null || amount == 0.0 || tilt == null || player == null) return this
    return graphicsLayer {
        val reach = amount / 100 * player.size.width
        translationX = (tilt.value.x * reach).toFloat()
        translationY = (tilt.value.y * reach).toFloat()
        if (covers) {
            scaleX = 1 + 2 * abs(amount).toFloat() / 100
            scaleY = scaleX
        }
    }
}
