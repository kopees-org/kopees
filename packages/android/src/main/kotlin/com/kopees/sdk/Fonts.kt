package com.kopees.sdk

import android.content.Context
import android.graphics.Typeface
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.text.font.DeviceFontFamilyName
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import java.io.File
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** A font file of a flow: one weight of one font. */
internal data class FontFile(val family: String, val weight: Double, val italic: Boolean, val url: String) {
    constructor(json: KopeesValue) : this(json.text("family").orEmpty(), json.num("weight") ?: 400.0, json.flag("italic"), json.text("url").orEmpty())
}

/** A font file that is ready to draw with. */
internal class LoadedFont(val file: FontFile, val letters: FontFamily)

/** Which letters a text gets. The same as `packages/core/src/fonts.ts`. */
internal object Fonts {
    /** Fonts that come with the phone. */
    private val phone = setOf("system", "rounded", "serif", "condensed", "mono")

    /** The file that comes closest, or null when there is none of this font. */
    fun pick(files: List<FontFile>, family: String, weight: Double, italic: Boolean): FontFile? {
        if (family in phone) return null
        return files.filter { it.family == family }.minByOrNull {
            (if (it.italic == italic) 0.0 else 10_000.0) + abs(it.weight - weight) * 2 + if ((it.weight > weight) == (weight >= 500)) 0 else 1
        }
    }

    fun inCase(text: String, letters: String?): String = when (letters) {
        "upper" -> text.uppercase()
        "lower" -> text.lowercase()
        "title" -> Regex("(^|\\s)(\\S)").replace(text) { it.groupValues[1] + it.groupValues[2].uppercase() }
        else -> text
    }

    /** The phone's own letters for a style, so there's no font to load. */
    fun ofPhone(style: String?, weight: FontWeight): FontFamily = when (style) {
        // Android has no rounded letters of its own.
        "rounded" -> FontFamily(Font(DeviceFontFamilyName("sans-serif-medium"), weight))
        "serif" -> FontFamily.Serif
        "mono" -> FontFamily.Monospace
        "condensed" -> FontFamily(Font(DeviceFontFamilyName("sans-serif-condensed"), weight))
        else -> FontFamily.Default
    }

    /** Downloads a file once and keeps it on the phone. Null when it can't be loaded or isn't a font. */
    suspend fun load(context: Context, font: FontFile): LoadedFont? {
        val file = ImageStore.file(context, font.url, "kopees-fonts", YEAR) ?: return null
        return withContext(Dispatchers.IO) {
            if (isFont(file)) runCatching { LoadedFont(font, FontFamily(Typeface.createFromFile(file))) }.getOrNull()
            else null.also { file.delete() }
        }
    }

    /** Android shows its usual letters for a file it can't read, without saying so. */
    private fun isFont(file: File): Boolean {
        val start = runCatching { file.inputStream().use { stream -> ByteArray(4).also { stream.read(it) } } }.getOrNull() ?: return false
        return start.contentEquals(byteArrayOf(0, 1, 0, 0)) || start.decodeToString() in listOf("OTTO", "true")
    }

    private const val YEAR = 365L * 24 * 60 * 60 * 1000
}

/** The fonts text can be drawn with. `body` is the font of ordinary text. */
@Immutable
internal class FlowFonts(val loaded: List<LoadedFont> = emptyList(), val body: String? = null) {
    fun find(family: String?, weight: Double, italic: Boolean): LoadedFont? {
        val file = Fonts.pick(loaded.map { it.file }, family ?: return null, weight, italic) ?: return null
        return loaded.first { it.file == file }
    }
}

internal val LocalFlowFonts = compositionLocalOf { FlowFonts() }
