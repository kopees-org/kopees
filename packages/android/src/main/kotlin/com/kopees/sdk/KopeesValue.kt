package com.kopees.sdk

import java.math.BigDecimal
import java.math.MathContext
import kotlin.math.abs

/** A JSON value: an answer, an attribute, or a part of a flow. */
public sealed class KopeesValue {
    public object Null : KopeesValue()
    public data class Bool(val value: Boolean) : KopeesValue()
    public data class Number(val value: Double) : KopeesValue()
    public data class Text(val value: String) : KopeesValue()
    public data class Items(val value: List<KopeesValue>) : KopeesValue()
    public data class Fields(val value: Map<String, KopeesValue>) : KopeesValue()

    public val string: String? get() = (this as? Text)?.value
    public val number: Double? get() = (this as? Number)?.value
    public val boolean: Boolean? get() = (this as? Bool)?.value

    /** The items of a list, or null when this isn't a list. */
    public val list: List<KopeesValue>? get() = (this as? Items)?.value
    public val map: Map<String, KopeesValue>? get() = (this as? Fields)?.value

    /** The ids a person picked in a question with several answers. */
    public val strings: List<String>? get() = list?.mapNotNull { it.string }

    /** The value as JSON. */
    final override fun toString(): String = json

    /** The same text for the same value: keys are in order, and numbers are written as JavaScript does. */
    internal val json: String get() = StringBuilder().also { write(it) }.toString()

    private fun write(out: StringBuilder) {
        when (this) {
            Null -> out.append("null")
            is Bool -> out.append(value)
            is Number -> out.append(if (value.isInfinite() || value.isNaN()) "null" else value.jsText)
            is Text -> writeText(value, out)
            is Items -> {
                out.append('[')
                value.forEachIndexed { index, item ->
                    if (index > 0) out.append(',')
                    item.write(out)
                }
                out.append(']')
            }
            is Fields -> {
                out.append('{')
                value.keys.sorted().forEachIndexed { index, key ->
                    if (index > 0) out.append(',')
                    writeText(key, out)
                    out.append(':')
                    value.getValue(key).write(out)
                }
                out.append('}')
            }
        }
    }

    public companion object {
        /** Text, a number, true or false, a list, a map with text keys, or null. Anything else becomes its text. */
        public fun of(value: Any?): KopeesValue = when (value) {
            null -> Null
            is KopeesValue -> value
            is String -> Text(value)
            is Boolean -> Bool(value)
            // Adding zero turns -0 into 0.
            is kotlin.Number -> Number(value.toDouble() + 0.0)
            is Iterable<*> -> Items(value.map(::of))
            is Array<*> -> Items(value.map(::of))
            is Map<*, *> -> Fields(value.entries.associate { (key, item) -> key.toString() to of(item) })
            else -> Text(value.toString())
        }

        /** Throws [IllegalArgumentException] when it isn't JSON. */
        internal fun parse(json: String): KopeesValue = JsonReader(json).read()

        private fun writeText(text: String, out: StringBuilder) {
            out.append('"')
            for (char in text) when {
                char == '"' -> out.append("\\\"")
                char == '\\' -> out.append("\\\\")
                char == '\n' -> out.append("\\n")
                char == '\r' -> out.append("\\r")
                char == '\t' -> out.append("\\t")
                char == '\b' -> out.append("\\b")
                char == '\u000C' -> out.append("\\f")
                char < ' ' -> out.append("\\u").append(char.code.toString(16).padStart(4, '0'))
                else -> out.append(char)
            }
            out.append('"')
        }
    }
}

/** Reads JSON. Android's own reader also takes text that isn't JSON, and doesn't exist in tests off a phone. */
private class JsonReader(private val text: String) {
    private var at = 0

    fun read(): KopeesValue {
        val value = value(0)
        skipSpace()
        if (at < text.length) fail()
        return value
    }

    private fun fail(): Nothing = throw IllegalArgumentException("This isn't JSON (at character $at).")

    private fun skipSpace() {
        while (at < text.length && (text[at] == ' ' || text[at] == '\n' || text[at] == '\r' || text[at] == '\t')) at++
    }

    private fun take(char: Char) {
        if (at >= text.length || text[at] != char) fail()
        at++
    }

    private fun word(word: String, value: KopeesValue): KopeesValue {
        if (!text.startsWith(word, at)) fail()
        at += word.length
        return value
    }

    private fun value(depth: Int): KopeesValue {
        // Deeper than any flow, and too deep would crash the app.
        if (depth > 200) fail()
        skipSpace()
        if (at >= text.length) fail()
        return when (text[at]) {
            '{' -> fields(depth)
            '[' -> items(depth)
            '"' -> KopeesValue.Text(string())
            't' -> word("true", KopeesValue.Bool(true))
            'f' -> word("false", KopeesValue.Bool(false))
            'n' -> word("null", KopeesValue.Null)
            else -> number()
        }
    }

    private fun fields(depth: Int): KopeesValue {
        val out = LinkedHashMap<String, KopeesValue>()
        at++
        skipSpace()
        if (at < text.length && text[at] == '}') {
            at++
            return KopeesValue.Fields(out)
        }
        while (true) {
            skipSpace()
            if (at >= text.length || text[at] != '"') fail()
            val key = string()
            skipSpace()
            take(':')
            out[key] = value(depth + 1)
            skipSpace()
            if (at < text.length && text[at] == ',') at++ else break
        }
        take('}')
        return KopeesValue.Fields(out)
    }

    private fun items(depth: Int): KopeesValue {
        val out = ArrayList<KopeesValue>()
        at++
        skipSpace()
        if (at < text.length && text[at] == ']') {
            at++
            return KopeesValue.Items(out)
        }
        while (true) {
            out.add(value(depth + 1))
            skipSpace()
            if (at < text.length && text[at] == ',') at++ else break
        }
        take(']')
        return KopeesValue.Items(out)
    }

    private fun string(): String {
        val start = ++at
        while (at < text.length && text[at] != '"' && text[at] != '\\' && text[at] >= ' ') at++
        if (at < text.length && text[at] == '"') return text.substring(start, at++)
        val out = StringBuilder(text.substring(start, at))
        while (true) {
            if (at >= text.length) fail()
            val char = text[at++]
            when {
                char == '"' -> return out.toString()
                char < ' ' -> fail()
                char != '\\' -> out.append(char)
                at >= text.length -> fail()
                else -> when (val escaped = text[at++]) {
                    '"', '\\', '/' -> out.append(escaped)
                    'b' -> out.append('\b')
                    'f' -> out.append('\u000C')
                    'n' -> out.append('\n')
                    'r' -> out.append('\r')
                    't' -> out.append('\t')
                    'u' -> {
                        if (at + 4 > text.length) fail()
                        var code = 0
                        repeat(4) {
                            val digit = HEX.indexOf(text[at++].lowercaseChar())
                            if (digit < 0) fail()
                            code = code * 16 + digit
                        }
                        out.append(code.toChar())
                    }
                    else -> fail()
                }
            }
        }
    }

    private fun digits(): Int {
        val start = at
        while (at < text.length && text[at] in '0'..'9') at++
        if (at == start) fail()
        return at - start
    }

    private fun number(): KopeesValue {
        val start = at
        if (text[at] == '-') at++
        val zero = at < text.length && text[at] == '0'
        if (digits() > 1 && zero) fail()
        if (at < text.length && text[at] == '.') {
            at++
            digits()
        }
        if (at < text.length && (text[at] == 'e' || text[at] == 'E')) {
            at++
            if (at < text.length && (text[at] == '+' || text[at] == '-')) at++
            digits()
        }
        return KopeesValue.Number(text.substring(start, at).toDouble() + 0.0)
    }

    private companion object {
        const val HEX = "0123456789abcdef"
    }
}

/** A number as text, the way JavaScript writes it, so copy like "{{answers.weight}}" reads the same everywhere. */
internal val Double.jsText: String
    get() {
        if (this == 0.0) return "0"
        if (isNaN()) return "NaN"
        if (isInfinite()) return if (this > 0) "Infinity" else "-Infinity"
        if (abs(this) < 1e15 && this == toLong().toDouble()) return toLong().toString()
        // The fewest digits that read back as the same number. `toString` sometimes writes more on older versions of Android.
        val exact = BigDecimal(abs(this))
        var short = exact
        for (precision in 1..17) {
            short = exact.round(MathContext(precision))
            if (short.toDouble() == abs(this)) break
        }
        short = short.stripTrailingZeros()
        val digits = short.unscaledValue().toString()
        // Where the point is, counted from the first digit.
        val point = digits.length - short.scale()
        val text = when {
            point > 21 || point < -5 -> {
                val rest = digits.drop(1)
                digits.take(1) + (if (rest.isEmpty()) "" else ".$rest") + "e" + (if (point > 0) "+" else "-") + abs(point - 1)
            }
            point <= 0 -> "0." + "0".repeat(-point) + digits
            digits.length <= point -> digits + "0".repeat(point - digits.length)
            else -> digits.take(point) + "." + digits.drop(point)
        }
        return if (this < 0) "-$text" else text
    }

// Short ways to read fields. The flow was checked before, so a missing field is an optional one.
internal operator fun KopeesValue.get(key: String): KopeesValue? = map?.get(key)
internal fun KopeesValue.text(key: String): String? = map?.get(key)?.string
internal fun KopeesValue.num(key: String): Double? = map?.get(key)?.number
internal fun KopeesValue.flag(key: String): Boolean = map?.get(key)?.boolean ?: false
internal fun KopeesValue.list(key: String): List<KopeesValue> = map?.get(key)?.list ?: emptyList()

/** The value as a person reads it. Null for nothing. */
internal val KopeesValue.plainText: String?
    get() = when (this) {
        KopeesValue.Null -> null
        is KopeesValue.Bool -> value.toString()
        is KopeesValue.Number -> value.jsText
        is KopeesValue.Text -> value
        is KopeesValue.Items -> value.joinToString(", ") { it.plainText ?: "" }
        is KopeesValue.Fields -> "[object Object]"
    }
