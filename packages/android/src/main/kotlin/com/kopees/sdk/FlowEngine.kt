package com.kopees.sdk

import kotlin.math.min

/** Where a person is in a flow. The same steps as `packages/core/src/engine.ts`. */
internal data class FlowSession(
    val screenId: String,
    val history: List<String> = listOf(screenId),
    val answers: Map<String, KopeesValue> = emptyMap(),
    val attributes: Map<String, KopeesValue> = emptyMap(),
    val completed: Boolean = false,
) {
    constructor(flow: KopeesFlow, attributes: Map<String, KopeesValue> = emptyMap()) : this(flow.entryScreenId, attributes = attributes)
}

internal object FlowEngine {
    const val COMPLETE = "__complete__"

    fun matches(condition: KopeesValue, answers: Map<String, KopeesValue>, attributes: Map<String, KopeesValue>): Boolean {
        val key = condition.text("key").orEmpty()
        val actual = if (key.startsWith("attr.")) attributes[key.drop(5)] else answers[key]
        val value = condition["value"]
        return when (condition.text("op")) {
            "exists" -> actual?.list?.isNotEmpty() ?: (actual != null && actual != KopeesValue.Null && actual.string != "")
            "eq" -> actual == value
            "neq" -> actual != value
            "contains" -> {
                val wanted = value?.plainText ?: return false
                actual?.list?.contains(KopeesValue.Text(wanted)) ?: actual?.string?.contains(wanted) ?: false
            }
            else -> false
        }
    }

    fun nextScreenId(flow: KopeesFlow, screen: KopeesValue, answers: Map<String, KopeesValue>, attributes: Map<String, KopeesValue>): String {
        for (rule in screen.list("next")) {
            val condition = rule["when"]
            if (condition == null || matches(condition, answers, attributes)) return rule.text("target") ?: COMPLETE
        }
        return if (screen.flag("disconnected")) COMPLETE else following(flow, screen)
    }

    /** The next screen in the list, or the end. */
    private fun following(flow: KopeesFlow, screen: KopeesValue): String {
        val index = flow.screens.indexOfFirst { it.text("id") == screen.text("id") }
        return flow.screens.getOrNull(index + 1)?.text("id") ?: COMPLETE
    }

    /** Every screen that can come right after this one. */
    fun targets(flow: KopeesFlow, screen: KopeesValue): List<String> {
        val rules = screen.list("next")
        val named = rules.mapNotNull { it.text("target") }
        val always = rules.any { it["when"] == null }
        return if (always || screen.flag("disconnected")) named else named + following(flow, screen)
    }

    fun advance(flow: KopeesFlow, before: FlowSession): FlowSession {
        if (before.completed) return before
        val screen = flow.screen(before.screenId) ?: return before.copy(completed = true)
        // A picker left as it was still answers with the number it shows.
        val answers = before.answers.toMutableMap()
        for (block in screen.list("blocks")) {
            if (block.text("type") != "text_input") continue
            val picker = NumberPicker(block["picker"] ?: continue)
            val key = block.text("answerKey") ?: continue
            if (answers[key]?.number == null) answers[key] = KopeesValue.Number(picker.valueFor(null))
        }
        val state = before.copy(answers = answers)
        val target = nextScreenId(flow, screen, answers, state.attributes)
        // The last check guards against rules that lead in circles.
        if (target == COMPLETE || flow.screen(target) == null || state.history.size >= flow.screens.size * 2) return state.copy(completed = true)
        return state.copy(screenId = target, history = state.history + target)
    }

    /** Opens a screen by its id. An unknown one changes nothing. */
    fun open(flow: KopeesFlow, before: FlowSession, target: String): FlowSession {
        if (before.completed) return before
        if (target == COMPLETE) return before.copy(completed = true)
        if (flow.screen(target) == null || target == before.screenId) return before
        if (before.history.size >= flow.screens.size * 2) return before.copy(completed = true)
        return before.copy(screenId = target, history = before.history + target)
    }

    fun back(before: FlowSession): FlowSession {
        if (before.history.size <= 1) return before
        val history = before.history.dropLast(1)
        return before.copy(screenId = history.last(), history = history, completed = false)
    }

    fun progress(flow: KopeesFlow, state: FlowSession): Double {
        if (state.completed) return 1.0
        val index = flow.screens.indexOfFirst { it.text("id") == state.screenId }
        return if (index < 0) 0.0 else min(1.0, (index + 1.0) / flow.screens.size)
    }

    fun isValid(screen: KopeesValue, answers: Map<String, KopeesValue>): Boolean = screen.list("blocks").all { block ->
        val answer = answers[block.text("answerKey").orEmpty()]
        when (block.text("type")) {
            "quiz_single" -> !block.flag("required") || !answer?.string.isNullOrEmpty()
            "quiz_multi" -> {
                val count = (answer?.list?.size ?: 0).toDouble()
                count >= (block.num("minSelect") ?: 0.0) && count <= (block.num("maxSelect") ?: Double.POSITIVE_INFINITY)
            }
            "text_input" -> !block.flag("required") || block["picker"] != null || !answer?.string.isNullOrBlank()
            else -> true
        }
    }
}

/** Fills in texts like "Hi {{answers.name | friend}}". */
internal data class FlowCopy(
    val answers: Map<String, KopeesValue> = emptyMap(),
    val attributes: Map<String, KopeesValue> = emptyMap(),
    /** The words of each quiz option, by answer key and option id. */
    val labels: Map<String, Map<String, String>> = emptyMap(),
) {
    fun fill(template: String): String {
        if ("{{" !in template) return template
        return TOKEN.replace(template) { match ->
            val fallback = match.groups[2]?.value?.trim().orEmpty()
            value(match.groupValues[1].trim())?.plainText.orEmpty().ifEmpty { fallback }
        }
    }

    private fun value(path: String): KopeesValue? {
        if (path.startsWith("attr.")) return attributes[path.drop(5)]
        if (!path.startsWith("answers.")) return answers[path] ?: attributes[path]
        val key = path.drop(8)
        answers[key]?.let { return it }
        if (!key.endsWith(".label")) return null
        val question = key.dropLast(6)
        val picked = answers[question]?.let { it.list ?: listOf(it) }.orEmpty()
        return KopeesValue.Text(picked.mapNotNull { labels[question]?.get(it.plainText.orEmpty()) }.joinToString(", "))
    }

    companion object {
        private val TOKEN = Regex("\\{\\{\\s*([^}|]+?)(?:\\s*\\|\\s*([^}]+?))?\\s*\\}\\}")

        fun labels(flow: KopeesFlow): Map<String, Map<String, String>> {
            val labels = HashMap<String, MutableMap<String, String>>()
            for (block in flow.screens.flatMap { it.list("blocks") }) {
                if (block.text("type") != "quiz_single" && block.text("type") != "quiz_multi") continue
                val own = labels.getOrPut(block.text("answerKey").orEmpty()) { HashMap() }
                for (option in block.list("options")) own[option.text("id").orEmpty()] = option.text("label").orEmpty()
            }
            return labels
        }
    }
}
