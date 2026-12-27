package com.kopees.sdk

import android.content.Context
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import java.io.File
import kotlin.math.max
import kotlin.math.min

/**
 * The video of a picture, over it. It starts to load once the picture is there, so it never takes
 * bandwidth from what people see first. Without it, or when nothing should move, the picture stays.
 */
@Composable
internal fun VideoLayer(video: KopeesValue?, picture: String, fills: Boolean, modifier: Modifier) {
    val address = video?.text("url") ?: return
    if (LocalReduceMotion.current) return
    val context = LocalContext.current
    val found by produceState<Pair<String, File>?>(null, address) {
        value = null
        ImageStore.load(context, picture)
        value = ImageStore.file(context, address)?.let { address to it }
    }
    val file = found?.takeIf { it.first == address }?.second ?: return
    val loop = video.flag("loop")
    key(address, loop, fills) { AndroidView({ VideoView(it, file, loop, fills) }, modifier.clearAndSetSemantics { }) }
}

/** Plays a file without sound. See-through until its first frame, so the picture under it shows. */
private class VideoView(context: Context, private val file: File, private val loop: Boolean, private val fills: Boolean) :
    TextureView(context), TextureView.SurfaceTextureListener {
    private var player: MediaPlayer? = null
    private var surface: Surface? = null
    private var isPrepared = false
    private var isDone = false

    init {
        isOpaque = false
        surfaceTextureListener = this
    }

    override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
        val next = MediaPlayer()
        player = next
        surface = Surface(texture)
        // A file the phone can't play leaves the picture.
        runCatching {
            next.setDataSource(file.path)
            next.setSurface(surface)
            next.setVolume(0f, 0f)
            next.isLooping = loop
            next.setOnVideoSizeChangedListener { _, _, _ -> fit() }
            next.setOnCompletionListener { isDone = true }
            next.setOnErrorListener { _, _, _ ->
                stop()
                alpha = 0f
                true
            }
            next.setOnPreparedListener {
                isPrepared = true
                resume()
            }
            next.prepareAsync()
        }.onFailure { stop() }
    }

    override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) = fit()

    override fun onSurfaceTextureUpdated(texture: SurfaceTexture) = Unit

    override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
        stop()
        return true
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        if (visibility == VISIBLE) resume() else if (isPrepared) runCatching { player?.pause() }
    }

    private fun resume() {
        if (isPrepared && !isDone && windowVisibility == VISIBLE) runCatching { player?.start() }
    }

    private fun stop() {
        isPrepared = false
        player?.release()
        player = null
        surface?.release()
        surface = null
    }

    /** A texture is stretched over its view, so this brings back the video's own shape. */
    private fun fit() {
        val across = (player?.videoWidth ?: 0).toFloat() / width
        val down = (player?.videoHeight ?: 0).toFloat() / height
        if (!(across > 0 && down > 0 && across.isFinite() && down.isFinite())) return
        val scale = if (fills) 1 / min(across, down) else 1 / max(across, down)
        setTransform(Matrix().apply { setScale(across * scale, down * scale, width / 2f, height / 2f) })
    }
}

/** An animation, with its still picture until the file can be loaded, and in its place when nothing should move. */
@Composable
internal fun Animation(media: KopeesValue, height: Double, player: (@Composable (KopeesLottie) -> Unit)?) {
    val address = media.text("url")
    val still = media.text("stillUrl")
    val calm = LocalReduceMotion.current
    val waits = still != null && address != null && player != null && !calm
    // Players don't say when a file fails, so ask for it first.
    val loaded by produceState<String?>(null, address, waits) { if (waits && ImageStore.answers(address)) value = address }
    if (still != null && (calm || player == null || (waits && loaded != address))) {
        RemoteImage(still, Modifier.fillMaxWidth().height(height.dp).clearAndSetSemantics { }, fills = false)
    } else {
        player?.invoke(KopeesLottie(address, media.text("assetKey"), media.flag("loop") && !calm, media.num("speed") ?: 1.0, height))
    }
}
