package com.kopees.sdk

import kotlin.math.floor

/**
 * Checks a flow against the rules in `packages/core/src/schema.ts`, which are written to
 * `GeneratedData.format`. Fills in defaults and leaves out unknown fields, like `FlowSchema.safeParse`.
 */
internal class FlowFormat private constructor(spec: KopeesValue) {
    /** A problem with the first field that doesn't fit, such as `screens[2].blocks[0].text`. */
    class Problem(val path: String, val problem: String) : Exception("$path $problem") {
        // Often thrown while trying which kind fits, and never printed.
        override fun fillInStackTrace(): Throwable = this
    }

    /** The newest `schemaVersion` this SDK can show. */
    val version: Int
    private val flow: Rule

    private sealed class Rule {
        class Of(val fields: Map<String, Rule>) : Rule()
        class ListOf(val inner: Rule, val min: Int, val max: Int) : Rule()
        class Record(val inner: Rule) : Rule()
        class Kinds(val key: String, val rules: Map<String, Rule>) : Rule()
        class AnyOf(val rules: List<Rule>) : Rule()
        class OneOf(val choices: Set<String>) : Rule()
        class Literal(val only: KopeesValue) : Rule()
        class Text(val min: Int, val max: Int, val hex: Boolean, val url: Boolean, val datetime: Boolean) : Rule()
        class Number(val int: Boolean, val min: Double, val max: Double) : Rule()
        object Bool : Rule()
        object Unknown : Rule()
        class Optional(val inner: Rule) : Rule()
        class Nullable(val inner: Rule) : Rule()
        class Fallback(val inner: Rule, val value: KopeesValue) : Rule()
    }

    init {
        val defs = ArrayList<Rule>()
        // Each definition only uses the ones before it.
        for (def in spec.list("defs")) defs.add(rule(def, defs))
        flow = rule(requireNotNull(spec["flow"]), defs)
        version = requireNotNull(spec.num("version")).toInt()
    }

    private fun rule(spec: KopeesValue, defs: List<Rule>): Rule {
        spec.number?.let { return defs[it.toInt()] }
        fun inner() = rule(requireNotNull(spec["of"]), defs)
        fun limit(key: String, none: Int) = spec.num(key)?.toInt() ?: none
        fun rules() = spec["of"]?.map.orEmpty().mapValues { rule(it.value, defs) }
        return when (val type = spec.text("t")) {
            "object" -> Rule.Of(rules().toSortedMap())
            "array" -> Rule.ListOf(inner(), limit("min", 0), limit("max", Int.MAX_VALUE))
            "record" -> Rule.Record(inner())
            "kinds" -> Rule.Kinds(spec.text("key").orEmpty(), rules())
            "any_of" -> Rule.AnyOf(spec.list("of").map { rule(it, defs) })
            "enum" -> Rule.OneOf(spec.list("of").mapNotNull { it.string }.toSet())
            "literal" -> Rule.Literal(spec["is"] ?: KopeesValue.Null)
            "string" -> Rule.Text(limit("min", 0), limit("max", Int.MAX_VALUE), spec.flag("hex"), spec.flag("url"), spec.flag("datetime"))
            "number" -> Rule.Number(spec.flag("int"), spec.num("min") ?: Double.NEGATIVE_INFINITY, spec.num("max") ?: Double.POSITIVE_INFINITY)
            "boolean" -> Rule.Bool
            "unknown" -> Rule.Unknown
            "optional" -> Rule.Optional(inner())
            "nullable" -> Rule.Nullable(inner())
            "default" -> Rule.Fallback(inner(), spec["is"] ?: KopeesValue.Null)
            else -> throw IllegalArgumentException("Unknown rule $type")
        }
    }

    /** The flow with defaults filled in. Throws a [Problem]. */
    fun check(value: KopeesValue): KopeesValue {
        val checked = apply(flow, value, "") ?: throw Problem("", "is missing")
        checkScreens(checked)
        return checked
    }

    /** Null stays null when the field may be left out. */
    private fun apply(rule: Rule, value: KopeesValue?, path: String): KopeesValue? {
        fun fail(problem: String): Nothing = throw Problem(path, problem)
        when (rule) {
            is Rule.Optional -> return if (value == null) null else apply(rule.inner, value, path)
            is Rule.Nullable -> return if (value == KopeesValue.Null) value else apply(rule.inner, value, path)
            is Rule.Fallback -> return apply(rule.inner, value ?: rule.value, path)
            Rule.Unknown -> return value
            else -> Unit
        }
        if (value == null) fail("is missing")

        when (rule) {
            is Rule.Of -> {
                val fields = value.map ?: fail("isn't an object")
                val out = LinkedHashMap<String, KopeesValue>()
                for ((key, inner) in rule.fields) apply(inner, fields[key], if (path.isEmpty()) key else "$path.$key")?.let { out[key] = it }
                return KopeesValue.Fields(out)
            }
            is Rule.ListOf -> {
                val items = value.list ?: fail("isn't a list")
                if (items.size < rule.min || items.size > rule.max) fail("has ${items.size} items")
                return KopeesValue.Items(items.mapIndexed { index, item -> apply(rule.inner, item, "$path[$index]") ?: KopeesValue.Null })
            }
            is Rule.Record -> {
                val fields = value.map ?: fail("isn't an object")
                return KopeesValue.Fields(fields.mapValues { (key, field) -> apply(rule.inner, field, "$path.$key") ?: KopeesValue.Null })
            }
            is Rule.Kinds -> {
                val inner = rule.rules[value.text(rule.key)] ?: fail("has a ${rule.key} this version doesn't know")
                return apply(inner, value, path)
            }
            is Rule.AnyOf -> {
                for (inner in rule.rules) {
                    try {
                        return apply(inner, value, path)
                    } catch (_: Problem) {
                        // The next one may fit.
                    }
                }
                fail("fits none of its kinds")
            }
            is Rule.OneOf -> if (value.string !in rule.choices) fail("isn't one of its choices")
            is Rule.Literal -> if (value != rule.only) fail("isn't ${rule.only.json}")
            is Rule.Text -> {
                val text = value.string ?: fail("isn't text")
                if (text.length < rule.min || text.length > rule.max) fail("is too short or too long")
                if (rule.hex && !isHexColor(text)) fail("isn't a hex color")
                if (rule.url && !isUrl(text)) fail("isn't a web address")
                if (rule.datetime && !DATETIME.matches(text)) fail("isn't a date and time")
            }
            is Rule.Number -> {
                val number = value.number
                if (number == null || number.isNaN() || number.isInfinite()) fail("isn't a number")
                if (number < rule.min || number > rule.max || (rule.int && number != floor(number))) fail("is out of range")
            }
            Rule.Bool -> if (value.boolean == null) fail("isn't true or false")
            else -> Unit
        }
        return value
    }

    /** The refinement at the end of `FlowSchema`: screens have their own ids, and links lead somewhere. */
    private fun checkScreens(flow: KopeesValue) {
        val screens = flow.list("screens")
        val ids = screens.mapNotNull { it.text("id") }.toSet()
        if (ids.size != screens.size) throw Problem("screens", "have the same id twice")
        if (flow.text("entryScreenId") !in ids) throw Problem("entryScreenId", "isn't a screen")
        for (rule in screens.flatMap { it.list("next") }) {
            val target = rule.text("target")
            if (target != FlowEngine.COMPLETE && target !in ids) throw Problem("screens", "lead to a screen that doesn't exist")
        }
    }

    companion object {
        /** Null when the SDK can't read its own rules, which the tests rule out. */
        val shared: FlowFormat? by lazy { runCatching { FlowFormat(KopeesValue.parse(GeneratedData.format)) }.getOrNull() }

        private val HEX = Regex("#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})")
        private val SCHEME = Regex("([a-z][a-z0-9+.-]*):(.*)", setOf(RegexOption.IGNORE_CASE, RegexOption.DOT_MATCHES_ALL))
        private val HOST = Regex("(.*@)?(\\[[0-9a-fA-F:.]+]|[^\\s:@#%/<>?\\[\\\\\\]^|]+)(:[0-9]*)?")
        private val DATETIME = Regex(
            "((\\d\\d[2468][048]|\\d\\d[13579][26]|\\d\\d0[48]|[02468][048]00|[13579][26]00)-02-29|\\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\\d|3[01])|(0[469]|11)-(0[1-9]|[12]\\d|30)|(02)-(0[1-9]|1\\d|2[0-8])))T([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d(\\.\\d+)?)?Z",
        )

        fun isHexColor(text: String): Boolean = HEX.matches(text)

        /** Close to what `new URL(text)` takes: a scheme, and a host for the web's own schemes. */
        fun isUrl(text: String): Boolean {
            val (scheme, after) = SCHEME.matchEntire(text.trim())?.destructured ?: return false
            if (scheme.lowercase() !in setOf("http", "https", "ws", "wss", "ftp")) return true
            val host = after.trimStart('/', '\\').takeWhile { it !in "/\\?#" }
            return HOST.matches(host)
        }
    }
}
