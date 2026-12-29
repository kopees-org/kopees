package com.kopees.sdk

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.SystemClock
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

internal val LocalSounds = staticCompositionLocalOf<Sounds?> { null }

@Composable
internal fun rememberSounds(): Sounds {
    val context = LocalContext.current.applicationContext
    val scope = rememberCoroutineScope()
    val sounds = remember { Sounds(context, scope) }
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { sounds.pause() }
    LifecycleEventEffect(Lifecycle.Event.ON_START) { sounds.resume() }
    DisposableEffect(sounds) { onDispose { sounds.leaveScreen() } }
    return sounds
}

/** Plays the sounds of a flow. A phone on silent stays silent, and other apps' music goes on. */
internal class Sounds(private val context: Context, private val scope: CoroutineScope) {
    private val loops = HashMap<String, MediaPlayer>()
    private val ready = HashSet<MediaPlayer>()
    private val waitingLoops = HashMap<String, Job>()
    private var isPaused = false

    private suspend fun file(address: String) = ImageStore.file(context, address, "kopees-sounds")

    /** Loads sounds, so they start at once when they're needed. */
    fun load(sounds: List<Interaction.Sound>) {
        for (sound in sounds) scope.launch { file(sound.url) }
    }

    fun play(sound: Interaction.Sound) {
        if (sound.loops && (sound.url in loops || waitingLoops[sound.url]?.isActive == true)) return
        val asked = SystemClock.elapsedRealtime()
        val job = scope.launch {
            val file = file(sound.url) ?: return@launch
            val early = sound.delayMs.toLong() - (SystemClock.elapsedRealtime() - asked)
            delay(early)
            // The sound of a tap is no use long after the tap.
            if ((!sound.loops && early < -1500) || isSilent()) return@launch
            val player = MediaPlayer()
            // A file the phone can't play is left out.
            runCatching {
                player.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
                player.setDataSource(file.path)
                player.setVolume(sound.volume.toFloat(), sound.volume.toFloat())
                player.isLooping = sound.loops
                player.setOnErrorListener { _, _, _ ->
                    end(player)
                    true
                }
                player.setOnCompletionListener { end(player) }
                player.setOnPreparedListener {
                    if (sound.loops) ready += it
                    if (!sound.loops || !isPaused) runCatching { it.start() }
                }
                if (sound.loops) loops[sound.url] = player else playing += player
                player.prepareAsync()
            }.onFailure { end(player) }
        }
        if (sound.loops) waitingLoops[sound.url] = job
    }

    private fun end(player: MediaPlayer) {
        playing -= player
        ready -= player
        loops.values.remove(player)
        player.release()
    }

    private fun isSilent() = (context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager)?.ringerMode.let { it != null && it != AudioManager.RINGER_MODE_NORMAL }

    fun pause() {
        isPaused = true
        for (player in ready) runCatching { player.pause() }
    }

    fun resume() {
        isPaused = false
        for (player in ready) runCatching { player.start() }
    }

    /** People leave the screen: what goes on by itself ends. */
    fun leaveScreen() {
        waitingLoops.values.forEach(Job::cancel)
        waitingLoops.clear()
        loops.values.toList().forEach(::end)
    }

    private companion object {
        /** Kept until their end, also when the next screen is there or the flow is over. */
        val playing = HashSet<MediaPlayer>()
    }
}
