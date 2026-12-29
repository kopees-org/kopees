import Foundation

/// Results worked out from answers, such as a BMI or a quiz score. The same steps as `packages/core/src/calculations.ts`.
enum Calculations {
    static let prefix = "calc."

    /// A number, or text a person typed as one ("72" or "72,5").
    static func number(_ value: KopeesValue?) -> Double? {
        if let number = value?.number { return number.isFinite ? number : nil }
        guard let text = value?.string?.trimmingCharacters(in: .whitespacesAndNewlines),
              text.range(of: #"^[+-]?[0-9]{1,15}([.,][0-9]{1,15})?$"#, options: .regularExpression) == text.startIndex..<text.endIndex else { return nil }
        return Double(text.replacingOccurrences(of: ",", with: "."))
    }

    static func withPickedNumbers(_ screen: KopeesValue?, _ answers: [String: KopeesValue]) -> [String: KopeesValue] {
        var all = answers
        for block in screen?.list("blocks") ?? [] where block.text("type") == "text_input" {
            guard let picker = block["picker"].map(NumberPicker.init), let key = block.text("answerKey"), all[key]?.number == nil else { continue }
            all[key] = .number(picker.value(for: nil))
        }
        return all
    }

    /// The answers with the flow's results added, as `calc.<key>` and `calc.<key>.label`.
    static func withResults(_ flow: KopeesFlow, _ answers: [String: KopeesValue], _ screen: KopeesValue? = nil) -> [String: KopeesValue] {
        guard !flow.calculations.isEmpty else { return answers }
        let given = withPickedNumbers(screen, answers)
        var all = answers.filter { !$0.key.hasPrefix(prefix) }
        var switches: [String: KopeesValue] = [:]
        for block in flow.screens.flatMap({ $0.list("blocks") }) where block.text("type") == "switch" {
            switches[block.text("answerKey") ?? block.text("id") ?? ""] = .bool(block.flag("defaultChecked"))
        }
        var results: [String: Double] = [:]
        for calculation in flow.calculations {
            let key = calculation.text("key") ?? ""
            var formula = Formula(calculation.text("formula") ?? "") { name in
                results[name] ?? counts(given[name] ?? switches[name], calculation["points"]?[name])
            }
            guard let value = formula.run() else { continue }
            let scale = pow(10, calculation.num("decimals") ?? 0)
            // Adding 0 turns -0 into 0.
            let rounded = (value * scale + 0.5).rounded(.down) / scale + 0
            guard rounded.isFinite else { continue }
            results[key] = rounded
            all[prefix + key] = .number(rounded)
            if let label = calculation.list("labels").first(where: { rounded < $0.num("below") ?? .infinity })?.text("text") {
                all[prefix + key + ".label"] = .string(label)
            }
        }
        return all
    }

    /// The number an answer counts for: its points, its own number, or 1 and 0 for a switch.
    private static func counts(_ answer: KopeesValue?, _ points: KopeesValue?) -> Double? {
        guard let answer, answer != .null else { return nil }
        if let points { return (answer.array ?? [answer]).reduce(0) { $0 + (points.num($1.plainText ?? "") ?? 0) } }
        if let on = answer.bool { return on ? 1 : 0 }
        return number(answer)
    }

    /// Nil when the rule doesn't ask for a range: from `atLeast` up to, but not including, `below`.
    static func inRange(_ condition: KopeesValue, _ actual: KopeesValue?) -> Bool? {
        let atLeast = condition.num("atLeast"), below = condition.num("below")
        if atLeast == nil && below == nil { return nil }
        guard let number = number(actual) else { return false }
        return number >= atLeast ?? -.infinity && number < below ?? .infinity
    }
}

/// Works out one formula. Gives nothing when it isn't one, and NaN when a name has no number.
struct Formula {
    private enum Token: Equatable {
        case number(Double), name(String), sign(String)
    }

    private struct NotAFormula: Error {}
    private static let pattern = try! NSRegularExpression(pattern: #"\s*(?:([0-9]+(?:\.[0-9]+)?)|([A-Za-z_][A-Za-z0-9_]*)|\[([^\[\]]+)\]|([-+*/^(),]))"#)

    private let text: String
    private let lookup: (String) -> Double?
    private var tokens: [Token] = []
    private var at = 0

    init(_ text: String, lookup: @escaping (String) -> Double?) {
        self.text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        self.lookup = lookup
    }

    mutating func run() -> Double? {
        do {
            tokens = try read()
            at = 0
            let value = try sum()
            return at == tokens.count ? value : nil
        } catch {
            return nil
        }
    }

    private func read() throws -> [Token] {
        let source = text as NSString
        var out: [Token] = [], done = 0
        while done < source.length {
            let rest = NSRange(location: done, length: source.length - done)
            guard let match = Formula.pattern.firstMatch(in: text, options: .anchored, range: rest) else { throw NotAFormula() }
            func part(_ index: Int) -> String? {
                let range = match.range(at: index)
                return range.location == NSNotFound ? nil : source.substring(with: range)
            }
            if let number = part(1) {
                out.append(.number(Double(number) ?? .nan))
            } else if let sign = part(4) {
                out.append(.sign(sign))
            } else {
                out.append(.name((part(2) ?? part(3) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)))
            }
            done += match.range.length
        }
        return out
    }

    private func isSign(_ sign: String) -> Bool { at < tokens.count && tokens[at] == .sign(sign) }

    private mutating func take(_ sign: String) -> Bool {
        guard isSign(sign) else { return false }
        at += 1
        return true
    }

    private mutating func sum() throws -> Double {
        var value = try product()
        while true {
            if take("+") { value += try product() } else if take("-") { value -= try product() } else { return value }
        }
    }

    private mutating func product() throws -> Double {
        var value = try signed()
        while true {
            if take("*") { value *= try signed() } else if take("/") { value /= try signed() } else { return value }
        }
    }

    private mutating func signed() throws -> Double { take("-") ? -(try signed()) : try power() }

    private mutating func power() throws -> Double {
        let base = try single()
        return take("^") ? pow(base, try signed()) : base
    }

    private mutating func single() throws -> Double {
        if take("(") {
            let value = try sum()
            guard take(")") else { throw NotAFormula() }
            return value
        }
        guard at < tokens.count else { throw NotAFormula() }
        let token = tokens[at]
        at += 1
        switch token {
        case .sign: throw NotAFormula()
        case .number(let value): return value
        case .name(let name):
            guard take("(") else { return lookup(name) ?? .nan }
            var values = [try sum()]
            while take(",") { values.append(try sum()) }
            guard take(")") else { throw NotAFormula() }
            return try call(name, values)
        }
    }

    private func call(_ name: String, _ values: [Double]) throws -> Double {
        if name == "min" || name == "max" {
            if values.contains(where: \.isNaN) { return .nan }
            return (name == "min" ? values.min() : values.max()) ?? .nan
        }
        guard values.count == 1, name == "abs" || name == "round" else { throw NotAFormula() }
        return name == "abs" ? abs(values[0]) : (values[0] + 0.5).rounded(.down)
    }
}
