import Foundation

/// Where a person is in a flow. The same steps as `packages/core/src/engine.ts`.
struct FlowSession: Equatable {
    var screenId: String
    var history: [String]
    var answers: [String: KopeesValue] = [:]
    var attributes: [String: KopeesValue]
    var completed = false

    init(_ flow: KopeesFlow, attributes: [String: KopeesValue] = [:]) {
        screenId = flow.entryScreenId
        history = [flow.entryScreenId]
        self.attributes = attributes
    }
}

enum FlowEngine {
    static let complete = "__complete__"

    static func matches(_ condition: KopeesValue, _ answers: [String: KopeesValue], _ attributes: [String: KopeesValue]) -> Bool {
        let key = condition.text("key") ?? ""
        let actual = key.hasPrefix("attr.") ? attributes[String(key.dropFirst(5))] : answers[key]
        let value = condition["value"]
        switch condition.text("op") {
        case "exists":
            if let list = actual?.array { return !list.isEmpty }
            return actual != nil && actual != .null && actual != .string("")
        case "eq": return actual == value
        case "neq": return actual != value
        case "contains":
            guard let wanted = value?.plainText else { return false }
            if let list = actual?.array { return list.contains(.string(wanted)) }
            return actual?.string.map { wanted.isEmpty || $0.contains(wanted) } ?? false
        default: return false
        }
    }

    static func nextScreenId(_ flow: KopeesFlow, from screen: KopeesValue, _ answers: [String: KopeesValue], _ attributes: [String: KopeesValue]) -> String {
        for rule in screen.list("next") {
            guard let condition = rule["when"] else { return rule.text("target") ?? complete }
            if matches(condition, answers, attributes) { return rule.text("target") ?? complete }
        }
        return screen.flag("disconnected") ? complete : following(flow, screen)
    }

    /// The next screen in the list, or the end.
    private static func following(_ flow: KopeesFlow, _ screen: KopeesValue) -> String {
        let index = flow.screens.firstIndex { $0.text("id") == screen.text("id") } ?? -1
        return index + 1 < flow.screens.count ? flow.screens[index + 1].text("id") ?? complete : complete
    }

    /// Every screen that can come right after this one.
    static func targets(_ flow: KopeesFlow, from screen: KopeesValue) -> [String] {
        let rules = screen.list("next")
        let named = rules.compactMap { $0.text("target") }
        let always = rules.contains { $0["when"] == nil }
        return always || screen.flag("disconnected") ? named : named + [following(flow, screen)]
    }

    static func advance(_ flow: KopeesFlow, _ before: FlowSession) -> FlowSession {
        if before.completed { return before }
        var state = before
        guard let screen = flow.screen(before.screenId) else {
            state.completed = true
            return state
        }
        // A picker left as it was still answers with the number it shows.
        for block in screen.list("blocks") where block.text("type") == "text_input" {
            guard let picker = block["picker"].map(NumberPicker.init), let key = block.text("answerKey"), state.answers[key]?.number == nil else { continue }
            state.answers[key] = .number(picker.value(for: nil))
        }
        let target = nextScreenId(flow, from: screen, state.answers, state.attributes)
        // The last check guards against rules that lead in circles.
        guard target != complete, flow.screen(target) != nil, state.history.count < flow.screens.count * 2 else {
            state.completed = true
            return state
        }
        state.screenId = target
        state.history.append(target)
        return state
    }

    /// Opens a screen by its id. An unknown one changes nothing.
    static func open(_ flow: KopeesFlow, _ before: FlowSession, _ target: String) -> FlowSession {
        guard !before.completed, target == complete || (flow.screen(target) != nil && target != before.screenId) else { return before }
        var state = before
        if target == complete || state.history.count >= flow.screens.count * 2 {
            state.completed = true
        } else {
            state.screenId = target
            state.history.append(target)
        }
        return state
    }

    static func back(_ before: FlowSession) -> FlowSession {
        guard before.history.count > 1 else { return before }
        var state = before
        state.history.removeLast()
        state.screenId = state.history[state.history.count - 1]
        state.completed = false
        return state
    }

    static func progress(_ flow: KopeesFlow, _ state: FlowSession) -> Double {
        if state.completed { return 1 }
        guard let index = flow.screens.firstIndex(where: { $0.text("id") == state.screenId }) else { return 0 }
        return min(1, Double(index + 1) / Double(flow.screens.count))
    }

    static func isValid(_ screen: KopeesValue, _ answers: [String: KopeesValue]) -> Bool {
        screen.list("blocks").allSatisfy { block in
            let answer = answers[block.text("answerKey") ?? ""]
            switch block.text("type") {
            case "quiz_single":
                return !block.flag("required") || answer?.string?.isEmpty == false
            case "quiz_multi":
                let count = Double(answer?.array?.count ?? 0)
                return count >= block.num("minSelect") ?? 0 && count <= block.num("maxSelect") ?? .infinity
            case "text_input":
                if !block.flag("required") || block["picker"] != nil { return true }
                return answer?.string.map { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } ?? false
            default: return true
            }
        }
    }
}

// MARK: - Copy with answers in it

/// Fills in texts like "Hi {{answers.name | friend}}".
struct FlowCopy: Equatable {
    var answers: [String: KopeesValue] = [:]
    var attributes: [String: KopeesValue] = [:]
    /// The words of each quiz option, by answer key and option id.
    var labels: [String: [String: String]] = [:]

    static func labels(of flow: KopeesFlow) -> [String: [String: String]] {
        var labels: [String: [String: String]] = [:]
        for block in flow.screens.flatMap({ $0.list("blocks") }) where ["quiz_single", "quiz_multi"].contains(block.text("type")) {
            for option in block.list("options") {
                labels[block.text("answerKey") ?? "", default: [:]][option.text("id") ?? ""] = option.text("label")
            }
        }
        return labels
    }

    private static let token = try! NSRegularExpression(pattern: #"\{\{\s*([^}|]+?)(?:\s*\|\s*([^}]+?))?\s*\}\}"#)

    func fill(_ template: String) -> String {
        guard template.contains("{{") else { return template }
        let source = template as NSString
        var out = "", done = 0
        for match in FlowCopy.token.matches(in: template, range: NSRange(location: 0, length: source.length)) {
            out += source.substring(with: NSRange(location: done, length: match.range.location - done))
            let path = source.substring(with: match.range(at: 1)).trimmingCharacters(in: .whitespacesAndNewlines)
            let other = match.range(at: 2)
            let fallback = other.location == NSNotFound ? "" : source.substring(with: other).trimmingCharacters(in: .whitespacesAndNewlines)
            let text = value(at: path)?.plainText ?? ""
            out += text.isEmpty ? fallback : text
            done = match.range.location + match.range.length
        }
        return out + source.substring(from: done)
    }

    private func value(at path: String) -> KopeesValue? {
        if path.hasPrefix("attr.") { return attributes[String(path.dropFirst(5))] }
        guard path.hasPrefix("answers.") else { return answers[path] ?? attributes[path] }
        let key = String(path.dropFirst(8))
        if let answer = answers[key] { return answer }
        guard key.hasSuffix(".label") else { return nil }
        let question = String(key.dropLast(6))
        let picked = answers[question].map { $0.array ?? [$0] } ?? []
        return .string(picked.compactMap { labels[question]?[$0.plainText ?? ""] }.joined(separator: ", "))
    }
}

extension KopeesValue {
    /// The value as a person reads it. Nil for nothing.
    var plainText: String? {
        switch self {
        case .null: return nil
        case .bool(let value): return value ? "true" : "false"
        case .number(let value): return value.jsText
        case .string(let value): return value
        case .array(let values): return values.map { $0.plainText ?? "" }.joined(separator: ", ")
        case .object: return "[object Object]"
        }
    }
}
