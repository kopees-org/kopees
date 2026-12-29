package com.kopees.sdk

import kotlin.math.pow

/** Light or dark. */
public enum class KopeesColorMode {
    Light, Dark;

    internal val key: String get() = if (this == Light) "light" else "dark"
}

private fun fieldsOf(vararg fields: Pair<String, Any?>): Map<String, KopeesValue> = fields.associate { it.first to KopeesValue.of(it.second) }

/** What a flow looks like in light and dark mode. The same as `packages/core/src/colorMode.ts`. */
internal object ColorModes {
    private val layout = fieldsOf(
        "horizontalAlign" to "center", "verticalAlign" to "flow", "offsetX" to 0, "offsetY" to 0, "widthMode" to "fill",
        "paddingX" to 0, "paddingY" to 0, "opacity" to 100, "effect" to "none",
    )
    private val cta = fieldsOf(
        "horizontalAlign" to "center", "offsetX" to 0, "offsetY" to 0, "widthMode" to "fill", "heightPx" to 52, "opacity" to 100, "effect" to "drop_shadow",
    )

    /** Fields of `changes` replace those of `base`. A null removes one. */
    private fun merge(base: Map<String, KopeesValue>, changes: Map<String, KopeesValue>) =
        (base + changes).filterKeys { changes[it] != KopeesValue.Null }

    private fun resolve(json: KopeesValue, mode: KopeesColorMode, nested: String, defaults: Map<String, KopeesValue>): Map<String, KopeesValue> {
        val base = json.map.orEmpty()
        var changes = json["modes"]?.get(mode.key)?.map ?: return base
        changes[nested]?.map?.let { own ->
            changes = changes + (nested to KopeesValue.Fields(merge(defaults + json[nested]?.map.orEmpty(), own)))
        }
        return merge(base, changes)
    }

    fun resolve(screen: KopeesValue, mode: KopeesColorMode): KopeesValue {
        val blocks = screen.list("blocks").map { KopeesValue.Fields(resolve(it, mode, "layout", layout)) }
        return KopeesValue.Fields(resolve(screen, mode, "ctaStyle", cta) + ("blocks" to KopeesValue.Items(blocks)))
    }

    fun theme(flow: KopeesValue, mode: KopeesColorMode): KopeesValue {
        flow["themes"]?.get(mode.key)?.let { return it }
        val base = flow["theme"] ?: KopeesValue.Fields(emptyMap())
        return if (natural(base) == mode) base else counterpart(base, mode)
    }

    /** Whether a theme is a light or a dark one. */
    fun natural(theme: KopeesValue): KopeesColorMode {
        val fill = theme["backgroundFill"]
        val sample = if (fill?.text("kind") == "solid") fill.text("color") else fill?.list("stops")?.firstOrNull()?.text("color")
        return if (Rgba.of(sample ?: theme.text("background") ?: "#000000").luminance >= 0.42) KopeesColorMode.Light else KopeesColorMode.Dark
    }

    /** A readable theme for the other mode, with the same brand colors. */
    private fun counterpart(base: KopeesValue, mode: KopeesColorMode): KopeesValue {
        val light = mode == KopeesColorMode.Light
        val primary = base.text("primary") ?: "#000000"
        val accent = base.text("accent") ?: "#000000"
        val shine = Rgba.of(primary).luminance
        val accentShine = Rgba.of(accent).luminance
        val swap = if (light) shine > 0.72 else shine < 0.08
        val newAccent = when {
            light && accentShine > 0.56 -> mix(accent, "#0F172A", 0.34)
            !light && accentShine < 0.2 -> mix(accent, "#FFFFFF", 0.36)
            else -> accent
        }
        val background = if (light) "#F6F7F6" else "#111312"
        val out = fieldsOf(
            "background" to background,
            "backgroundFill" to mapOf("kind" to "solid", "color" to background),
            "surface" to if (light) "#FFFFFF" else "#1C1F1E",
            "surfaceActive" to if (light) mix("#FFFFFF", newAccent, 0.11) else mix("#1B1F1E", newAccent, 0.22),
            "border" to if (light) "#E1E5E3" else "#2E3331",
            "primary" to if (!swap) primary else if (light) "#111315" else "#FFFFFF",
            "primaryText" to if (!swap) base["primaryText"] ?: "#FFFFFF" else if (light) "#FFFFFF" else "#090909",
            "textPrimary" to if (light) "#111513" else "#F5F7F6",
            "textSecondary" to if (light) "#5B645F" else "#9CA6A0",
            "accent" to newAccent,
        ).toMutableMap()
        base["radius"]?.let { out["radius"] = it }
        val effect = if (light && base.text("cardEffect") == "glass") KopeesValue.Text("drop_shadow") else base["cardEffect"]
        effect?.let { out["cardEffect"] = it }
        for (key in listOf("font", "headingFont", "bodyFont", "backStyle")) base[key]?.let { out[key] = it }
        return KopeesValue.Fields(out)
    }

    private fun mix(a: String, b: String, weight: Double): String {
        val from = Rgba.of(a)
        val to = Rgba.of(b)
        fun channel(x: Double, y: Double) = ((x + (y - x) * weight) * 255).jsRounded.toInt().toString(16).padStart(2, '0').uppercase()
        return "#" + channel(from.red, to.red) + channel(from.green, to.green) + channel(from.blue, to.blue)
    }
}

/** A color's channels, each from 0 to 1. */
internal data class Rgba(val red: Double, val green: Double, val blue: Double, val alpha: Double = 1.0) {
    /** WCAG relative luminance, from 0 to 1. */
    val luminance: Double
        get() {
            fun linear(c: Double) = if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
            return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
        }

    /** Dark or light text, whichever is easier to read on this color. */
    val readableText: String
        get() = luminance.let { if ((it + 0.05) / 0.0587 >= 1.05 / (it + 0.05)) "#17181A" else "#FFFFFF" }

    fun opacity(share: Double): Rgba = copy(alpha = alpha * share)

    /** The dark end of a drawing's blend. */
    val darker: Rgba
        get() {
            fun channel(c: Double) = (c * 255 * 0.62).jsRounded / 255
            return Rgba(channel(red), channel(green), channel(blue))
        }

    companion object {
        /** `#RGB`, `#RRGGBB` or `#RRGGBBAA`. */
        fun of(hex: String): Rgba {
            var digits = hex.trimStart('#')
            if (digits.length == 3) digits = digits.map { "$it$it" }.joinToString("")
            fun channel(at: Int) = if (at + 2 <= digits.length) digits.substring(at, at + 2).toIntOrNull(16)?.let { it / 255.0 } else null
            return Rgba(channel(0) ?: 0.0, channel(2) ?: 0.0, channel(4) ?: 0.0, channel(6) ?: 1.0)
        }
    }
}
