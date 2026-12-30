package com.kopees.sdk

internal object FlowImages {
    /** Background images are asked for at this width, whatever the phone. */
    const val BACKGROUND_WIDTH = 1080.0

    /** The address to load, through your own Next.js image service when a flow asks for that. */
    fun address(url: String, resized: Boolean, base: String?, width: Double): String {
        if (!resized || base.isNullOrEmpty()) return url
        return "${base.trimEnd('/')}/_next/image?url=${url.urlComponent}&w=${width.jsText}&q=80"
    }

    /** The images on the screens that can come right after this one, so they are there when the screen is. */
    fun upcoming(flow: KopeesFlow, screenId: String, mode: KopeesColorMode, base: String?): Set<String> {
        val screen = flow.screen(screenId) ?: return emptySet()
        val found = HashSet<String>()
        fun collect(value: KopeesValue, background: Boolean) {
            value.list?.forEach { collect(it, background) }
            val fields = value.map ?: return
            val url = value.text("url")
            if (value.text("kind") == "image_url" && url != null) {
                val width = if (background) BACKGROUND_WIDTH else (value.num("width") ?: 0.0) * 2
                found.add(address(url, value.flag("cacheWithNextImage"), base, width))
                return
            }
            // A background in parts is drawn from its parts.
            val layers = if (background) value.list("layers") else emptyList()
            if (layers.isNotEmpty()) return layers.forEach { layer -> layer.text("url")?.let(found::add) }
            for (own in listOf("photo", "stillUrl", "iconUrl")) value.text(own)?.let(found::add)
            for ((key, child) in fields) if (key != "modes") collect(child, background || key == "backgroundMedia")
        }
        for (target in FlowEngine.targets(flow, screen)) flow.screen(target)?.let { collect(ColorModes.resolve(it, mode), false) }
        return found
    }
}

/** `encodeURIComponent`. */
internal val String.urlComponent: String
    get() = buildString {
        for (byte in this@urlComponent.encodeToByteArray()) {
            val char = byte.toInt().toChar()
            if (byte >= 0 && (char in 'a'..'z' || char in 'A'..'Z' || char in '0'..'9' || char in "-_.!~*'()")) append(char)
            else append('%').append((byte.toInt() and 0xff).toString(16).uppercase().padStart(2, '0'))
        }
    }
