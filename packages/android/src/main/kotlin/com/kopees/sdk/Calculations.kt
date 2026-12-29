package com.kopees.sdk

import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.pow

/** Results worked out from answers, such as a BMI or a quiz score. The same steps as `packages/core/src/calculations.ts`. */
internal object Calculations {
    private const val PREFIX = "calc."
    private val TYPED = Regex("[+-]?[0-9]{1,15}([.,][0-9]{1,15})?")

    /** A number, or text a person typed as one ("72" or "72,5"). */
    fun number(value: KopeesValue?): Double? {
        value?.number?.let { return if (it.isFinite()) it else null }
        val text = value?.string?.trim() ?: return null
        return if (TYPED.matches(text)) text.replace(',', '.').toDouble() else null
    }

    fun withPickedNumbers(screen: KopeesValue?, answers: Map<String, KopeesValue>): Map<String, KopeesValue> {
        val all = answers.toMutableMap()
        for (block in screen?.list("blocks").orEmpty()) {
            if (block.text("type") != "text_input") continue
            val picker = NumberPicker(block["picker"] ?: continue)
            val key = block.text("answerKey") ?: continue
            if (all[key]?.number == null) all[key] = KopeesValue.Number(picker.valueFor(null))
        }
        return all
    }

    /** The answers with the flow's results added, as `calc.<key>` and `calc.<key>.label`. */
    fun withResults(flow: KopeesFlow, answers: Map<String, KopeesValue>, screen: KopeesValue? = null): Map<String, KopeesValue> {
        if (flow.calculations.isEmpty()) return answers
        val given = withPickedNumbers(screen, answers)
        val all = answers.filterKeys { !it.startsWith(PREFIX) }.toMutableMap()
        val switches = flow.screens.flatMap { it.list("blocks") }.filter { it.text("type") == "switch" }
            .associate { (it.text("answerKey") ?: it.text("id").orEmpty()) to (KopeesValue.Bool(it.flag("defaultChecked")) as KopeesValue) }
        val results = HashMap<String, Double>()
        for (calculation in flow.calculations) {
            val key = calculation.text("key").orEmpty()
            val value = Formula(calculation.text("formula").orEmpty()) { name ->
                results[name] ?: (given[name] ?: switches[name])?.let { counts(it, calculation["points"]?.get(name)) }
            }.run() ?: continue
            val scale = 10.0.pow(calculation.num("decimals") ?: 0.0)
            // Adding 0 turns -0 into 0.
            val rounded = floor(value * scale + 0.5) / scale + 0.0
            if (!rounded.isFinite()) continue
            results[key] = rounded
            all[PREFIX + key] = KopeesValue.Number(rounded)
            val label = calculation.list("labels").firstOrNull { rounded < (it.num("below") ?: Double.POSITIVE_INFINITY) }?.text("text")
            if (label != null) all["$PREFIX$key.label"] = KopeesValue.Text(label)
        }
        return all
    }

    /** The number an answer counts for: its points, its own number, or 1 and 0 for a switch. */
    private fun counts(answer: KopeesValue, points: KopeesValue?): Double? {
        if (answer == KopeesValue.Null) return null
        if (points != null) return (answer.list ?: listOf(answer)).sumOf { points.num(it.plainText.orEmpty()) ?: 0.0 }
        return answer.boolean?.let { if (it) 1.0 else 0.0 } ?: number(answer)
    }

    /** Null when the rule doesn't ask for a range: from `atLeast` up to, but not including, `below`. */
    fun inRange(condition: KopeesValue, actual: KopeesValue?): Boolean? {
        val atLeast = condition.num("atLeast")
        val below = condition.num("below")
        if (atLeast == null && below == null) return null
        val number = number(actual) ?: return false
        return number >= (atLeast ?: Double.NEGATIVE_INFINITY) && number < (below ?: Double.POSITIVE_INFINITY)
    }
}

/** Works out one formula. Gives nothing when it isn't one, and NaN when a name has no number. */
internal class Formula(formula: String, private val lookup: (String) -> Double?) {
    private sealed interface Token {
        data class Number(val value: Double) : Token
        data class Name(val name: String) : Token
        data class Sign(val sign: Char) : Token
    }

    private class NotAFormula : Exception()

    private val text = formula.trim()
    private var tokens = emptyList<Token>()
    private var at = 0

    fun run(): Double? = try {
        tokens = read()
        at = 0
        sum().takeIf { at == tokens.size }
    } catch (_: NotAFormula) {
        null
    }

    private fun read(): List<Token> {
        val out = ArrayList<Token>()
        val matcher = TOKEN.matcher(text)
        var done = 0
        while (done < text.length) {
            matcher.region(done, text.length)
            if (!matcher.lookingAt()) throw NotAFormula()
            val number = matcher.group(1)
            val sign = matcher.group(4)
            out += when {
                number != null -> Token.Number(number.toDouble())
                sign != null -> Token.Sign(sign[0])
                else -> Token.Name((matcher.group(2) ?: matcher.group(3).orEmpty()).trim())
            }
            done = matcher.end()
        }
        return out
    }

    private fun take(sign: Char): Boolean {
        if (tokens.getOrNull(at) != Token.Sign(sign)) return false
        at += 1
        return true
    }

    private fun need(sign: Char) {
        if (!take(sign)) throw NotAFormula()
    }

    private fun sum(): Double {
        var value = product()
        while (true) value = if (take('+')) value + product() else if (take('-')) value - product() else return value
    }

    private fun product(): Double {
        var value = signed()
        while (true) value = if (take('*')) value * signed() else if (take('/')) value / signed() else return value
    }

    private fun signed(): Double = if (take('-')) -signed() else power()

    private fun power(): Double {
        val base = single()
        return if (take('^')) base.pow(signed()) else base
    }

    private fun single(): Double {
        if (take('(')) return sum().also { need(')') }
        val token = tokens.getOrNull(at) ?: throw NotAFormula()
        at += 1
        return when (token) {
            is Token.Sign -> throw NotAFormula()
            is Token.Number -> token.value
            is Token.Name -> {
                if (!take('(')) return lookup(token.name) ?: Double.NaN
                val values = arrayListOf(sum())
                while (take(',')) values += sum()
                need(')')
                call(token.name, values)
            }
        }
    }

    private fun call(name: String, values: List<Double>): Double = when {
        name == "min" || name == "max" -> if (values.any(Double::isNaN)) Double.NaN else if (name == "min") values.min() else values.max()
        values.size > 1 -> throw NotAFormula()
        name == "abs" -> abs(values[0])
        name == "round" -> floor(values[0] + 0.5)
        else -> throw NotAFormula()
    }

    private companion object {
        val TOKEN: java.util.regex.Pattern = java.util.regex.Pattern.compile("\\s*(?:([0-9]+(?:\\.[0-9]+)?)|([A-Za-z_][A-Za-z0-9_]*)|\\[([^\\[\\]]+)\\]|([-+*/^(),]))")
    }
}
