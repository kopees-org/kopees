package com.kopees.sdk

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.os.Build
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.unit.dp
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import kotlin.math.max
import kotlin.math.roundToInt
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** Loads pictures once, and keeps them for the screens that follow. */
internal object ImageStore {
    private const val MAX_FILE = 20_000_000
    private const val MAX_FOLDER = 80_000_000L
    private const val FRESH_MILLIS = 7L * 24 * 60 * 60 * 1000

    /** No picture is bigger than a phone can show. */
    private const val MAX_SIDE = 2600

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val ready = object : LruCache<String, Bitmap>((Runtime.getRuntime().maxMemory() / 5).coerceAtMost(80_000_000).toInt()) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private val loading = HashMap<String, Deferred<Bitmap?>>()

    fun now(address: String): Bitmap? = ready[address]

    suspend fun load(context: Context, address: String): Bitmap? {
        now(address)?.let { return it }
        val folder = File(context.applicationContext.cacheDir, "kopees-images")
        val task = synchronized(loading) {
            loading.getOrPut(address) {
                scope.async {
                    try {
                        read(folder, address)?.also { ready.put(address, it) }
                    } catch (_: OutOfMemoryError) {
                        null
                    } finally {
                        synchronized(loading) { loading.remove(address) }
                    }
                }
            }
        }
        return task.await()
    }

    /** A file from the web, kept on the phone, or null when it can't be loaded. For videos and fonts, which are read from a file. */
    suspend fun file(context: Context, address: String, place: String = "kopees-videos", freshMillis: Long = FRESH_MILLIS): File? {
        val folder = File(context.applicationContext.cacheDir, place)
        return withContext(Dispatchers.IO) {
            val file = File(folder, nameOf(address))
            if (System.currentTimeMillis() - file.lastModified() !in 0..freshMillis) {
                runCatching { fetch(address)?.let { save(folder, file, it) } }
            }
            file.takeIf { it.exists() }
        }
    }

    /** Whether a file can be loaded. */
    suspend fun answers(address: String): Boolean = withContext(Dispatchers.IO) { runCatching { fetch(address) }.getOrNull() != null }

    private fun nameOf(address: String) =
        address.encodeToByteArray().fold(0xcbf29ce484222325uL) { hash, byte -> (hash xor byte.toUByte().toULong()) * 0x100000001b3uL }.toString(16)

    /** From the phone when it's there and not old, and otherwise from the web. */
    private fun read(folder: File, address: String): Bitmap? {
        val file = File(folder, nameOf(address))
        val saved = { runCatching { file.takeIf { it.exists() }?.readBytes()?.let(::decode) }.getOrNull() }
        if (System.currentTimeMillis() - file.lastModified() in 0..FRESH_MILLIS) saved()?.let { return it }
        val bytes = runCatching { fetch(address) }.getOrNull() ?: return saved()
        val picture = runCatching { decode(bytes) }.getOrNull() ?: return saved()
        runCatching { save(folder, file, bytes) }
        return picture
    }

    private fun save(folder: File, file: File, bytes: ByteArray) {
        folder.mkdirs()
        val part = File.createTempFile("image", ".part", folder)
        part.writeBytes(bytes)
        if (!part.renameTo(file)) part.delete()
        // The oldest go when there are too many.
        val files = folder.listFiles().orEmpty().sortedByDescending { it.lastModified() }
        var size = 0L
        for (each in files) {
            size += each.length()
            if (size > MAX_FOLDER) each.delete()
        }
    }

    private fun fetch(address: String): ByteArray? {
        val connection = URL(address).openConnection() as? HttpURLConnection ?: return null
        connection.connectTimeout = 15_000
        connection.readTimeout = 15_000
        try {
            if (connection.responseCode !in 200..299) return null
            return connection.inputStream.use { stream ->
                val out = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(16_384)
                while (true) {
                    val count = stream.read(buffer)
                    if (count < 0) break
                    out.write(buffer, 0, count)
                    if (out.size() > MAX_FILE) return null
                }
                out.toByteArray()
            }
        } finally {
            connection.disconnect()
        }
    }

    private fun sampleFor(width: Int, height: Int): Int {
        var sample = 1
        while (max(width, height) / sample > MAX_SIDE) sample *= 2
        return sample
    }

    private fun decode(bytes: ByteArray): Bitmap? {
        if (Build.VERSION.SDK_INT >= 28) {
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes))) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                decoder.setTargetSampleSize(sampleFor(info.size.width, info.size.height))
            }
        }
        val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
        options.inSampleSize = sampleFor(options.outWidth, options.outHeight)
        options.inJustDecodeBounds = false
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
    }
}

@Composable
private fun remotePicture(url: String): Bitmap? {
    val context = LocalContext.current
    val loaded by produceState(url to ImageStore.now(url), url) {
        if (value.first != url || value.second == null) {
            value = url to ImageStore.now(url)
            if (value.second == null) value = url to try {
                ImageStore.load(context, url)
            } catch (stopped: CancellationException) {
                throw stopped
            }
        }
    }
    return if (loaded.first == url) loaded.second else ImageStore.now(url)
}

/** A picture from the web. Empty until it's there, and when it can't be loaded. */
@Composable
internal fun RemoteImage(url: String, modifier: Modifier, fills: Boolean = true) {
    val picture = remotePicture(url)
    Box(modifier.clipToBounds()) {
        if (picture != null) Image(remember(picture) { picture.asImageBitmap() }, null, Modifier.fillMaxSize(), contentScale = if (fills) ContentScale.Crop else ContentScale.Fit)
    }
}

/** An icon from a flow's `iconUrl`, in one color. [glyph] stands in for a picture that is late or can't be loaded. */
@Composable
internal fun FlowIcon(url: String?, glyph: String?, size: Double, color: Rgba) {
    if (url == null) {
        if (glyph != null) FlowText(glyph, size, color)
        return
    }
    val picture = remotePicture(url)
    // Before that people see nothing, so the built-in icon doesn't flash.
    val late by produceState(false, url) {
        value = false
        delay(600)
        value = true
    }
    Box(Modifier.size(size.dp), Alignment.Center) {
        if (picture != null) Image(remember(picture) { picture.asImageBitmap() }, null, Modifier.fillMaxSize(), contentScale = ContentScale.Fit, colorFilter = ColorFilter.tint(color.color))
        else if (late && glyph != null) FlowText(glyph, size, color, Modifier.wrapContentSize(unbounded = true))
    }
}

/** TalkBack reads the description, or skips a picture without one. */
private fun Modifier.described(text: String?) = clearAndSetSemantics {
    if (!text.isNullOrEmpty()) {
        contentDescription = text
        role = Role.Image
    }
}

/** A picture, drawing, emoji, icon or animation in a flow. */
@Composable
internal fun MediaView(media: KopeesValue, context: FlowContext) {
    val width = media.num("width") ?: 0.0
    val height = media.num("height") ?: 0.0
    val frame = Modifier.requiredSize(width.dp, height.dp).clip(RoundedCornerShape(context.theme.radius.dp))
    when (media.text("kind")) {
        "emoji" -> FlowText(media.text("value").orEmpty(), 48.0, context.theme.textPrimary)
        "icon3d" -> Icon3D(media.text("name").orEmpty(), media.num("size") ?: 88.0)
        "illustration" -> IllustrationView(media.text("name").orEmpty(), media.num("height") ?: 160.0, context)
        "image_url" -> {
            val address = FlowImages.address(media.text("url").orEmpty(), media.flag("cacheWithNextImage"), context.options.nextImageBaseUrl, width * 2)
            val fills = media.text("fit") != "contain"
            Box(frame.described(media.text("alt"))) {
                RemoteImage(address, Modifier.fillMaxSize(), fills)
                VideoLayer(media["video"], address, fills, Modifier.fillMaxSize())
            }
        }
        "device_asset" -> context.options.image(media.text("assetKey").orEmpty())?.let {
            Image(it, null, frame.described(media.text("alt")), contentScale = ContentScale.Fit)
        }
        "lottie_url", "lottie_asset" -> Animation(media, height, context.options.lottie)
    }
}

private val iconEmoji = mapOf(
    "rocket" to "🚀", "shield" to "🛡️", "sparkle" to "✨", "trophy" to "🏆", "bell" to "🔔", "brain" to "🧠",
    "flame" to "🔥", "heart" to "🤍", "compass" to "🧭", "crown" to "👑", "chart" to "📈", "lock" to "🔒",
)

@Composable
private fun Icon3D(name: String, size: Double) {
    val colors = Drawings.icons3d[name]
    fun color(key: String) = Rgba.of(colors?.text(key) ?: "#888888")
    val shape = RoundedCornerShape((size * 0.28).roundToInt().dp)
    Box(
        Modifier.size(size.dp).background(Brush.linearGradient(listOf(color("from").color, color("to").color)), shape)
            .border(1.5.dp, color("edge").opacity(0.45).color, shape).clearAndSetSemantics { },
        Alignment.Center,
    ) { BasicText(iconEmoji[name] ?: "✨", style = TextStyle(fontSize = fixedSp((size * 0.5).jsRounded))) }
}

/** A full-screen picture behind a screen, with a shade so text on it can be read. */
@Composable
internal fun BackgroundMedia(background: KopeesValue, options: KopeesOptions) {
    val media = background["media"]
    val blur = background.num("blurPx") ?: 0.0
    val shade = (background.num("overlayOpacity") ?: 0.0) / 100
    Box(Modifier.fillMaxSize().clearAndSetSemantics { }) {
        val whole = if (blur > 0) Modifier.fillMaxSize().blur(blur.dp) else Modifier.fillMaxSize()
        val layers = background.list("layers")
        if (layers.isEmpty()) WholeBackground(media, blur, whole, options)
        else BackgroundLayers(layers, whole) { WholeBackground(media, blur, whole, options) }
        if (shade > 0) {
            // Light at the top, so the picture shows, and full strength at the bottom, behind the text.
            val colors = listOf(Color.Black.copy(alpha = max(0.12, shade * 0.55).toFloat()), Color.Black.copy(alpha = shade.toFloat()))
            Box(Modifier.fillMaxSize().background(Brush.verticalGradient(colors)))
        }
    }
}

/** The picture in one piece. */
@Composable
private fun WholeBackground(media: KopeesValue?, blur: Double, whole: Modifier, options: KopeesOptions) {
    if (media?.text("kind") == "image_url") {
        val address = FlowImages.address(media.text("url").orEmpty(), media.flag("cacheWithNextImage"), options.nextImageBaseUrl, FlowImages.BACKGROUND_WIDTH)
        val picture = remotePicture(address)
        // Before Android 12 there is no blur, so a small copy is made big instead.
        val shown = remember(picture, blur) {
            if (picture == null || blur <= 0 || Build.VERSION.SDK_INT >= 31) return@remember picture
            val share = (blur * 1.2).coerceAtLeast(1.0) * picture.width / 400
            Bitmap.createScaledBitmap(picture, (picture.width / share).toInt().coerceAtLeast(2), (picture.height / share).toInt().coerceAtLeast(2), true)
        }
        if (shown != null) Image(remember(shown) { shown.asImageBitmap() }, null, whole, contentScale = ContentScale.Crop)
        // Like the other SDKs, a blurred background keeps still.
        if (blur <= 0) VideoLayer(media["video"], address, true, Modifier.fillMaxSize())
    } else if (media?.text("kind") == "device_asset") {
        options.image(media.text("assetKey").orEmpty())?.let { Image(it, null, whole, contentScale = ContentScale.Crop) }
    }
}
