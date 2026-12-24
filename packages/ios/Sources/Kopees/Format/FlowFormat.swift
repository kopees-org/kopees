import Foundation

/// Checks a flow against the rules in `packages/core/src/schema.ts`, which are written to
/// `GeneratedData.format`. Fills in defaults and leaves out unknown fields, like `FlowSchema.safeParse`.
struct FlowFormat {
    /// A problem with the first field that doesn't fit, such as `screens[2].blocks[0].text`.
    struct Problem: Error {
        let path: String
        let message: String
    }

    static let shared: FlowFormat? = try? FlowFormat(spec: KopeesValue(json: Data(GeneratedData.format.utf8)))

    /// The newest `schemaVersion` this SDK can show.
    let version: Int
    private let flow: Rule

    private indirect enum Rule {
        case object([(key: String, rule: Rule)])
        case array(Rule, min: Int, max: Int)
        case record(Rule)
        case kinds(key: String, [String: Rule])
        case anyOf([Rule])
        case oneOf(Set<String>)
        case literal(KopeesValue)
        case string(StringLimits)
        case number(int: Bool, min: Double, max: Double)
        case boolean, unknown
        case optional(Rule), nullable(Rule)
        case fallback(Rule, KopeesValue)
    }

    private struct StringLimits {
        var min = 0, max = Int.max
        var hex = false, url = false, datetime = false
    }

    private struct UnknownRule: Error {}

    private init(spec: KopeesValue) throws {
        var defs: [Rule] = []
        // Each definition only uses the ones before it.
        for def in spec.list("defs") { defs.append(try FlowFormat.rule(def, defs)) }
        guard let flow = spec["flow"], let version = spec.num("version") else { throw UnknownRule() }
        self.flow = try FlowFormat.rule(flow, defs)
        self.version = Int(version)
    }

    private static func rule(_ spec: KopeesValue, _ defs: [Rule]) throws -> Rule {
        if let index = spec.number { return defs[Int(index)] }
        let inner = { () throws -> Rule in
            guard let of = spec["of"] else { throw UnknownRule() }
            return try rule(of, defs)
        }
        let limit = { (key: String, none: Int) in spec.num(key).map { Int($0) } ?? none }
        switch spec.text("t") {
        case "object":
            return .object(try (spec["of"]?.object ?? [:]).sorted { $0.key < $1.key }.map { ($0.key, try rule($0.value, defs)) })
        case "array": return .array(try inner(), min: limit("min", 0), max: limit("max", .max))
        case "record": return .record(try inner())
        case "kinds": return .kinds(key: spec.text("key") ?? "", try (spec["of"]?.object ?? [:]).mapValues { try rule($0, defs) })
        case "any_of": return .anyOf(try spec.list("of").map { try rule($0, defs) })
        case "enum": return .oneOf(Set(spec.list("of").compactMap(\.string)))
        case "literal": return .literal(spec["is"] ?? .null)
        case "string":
            return .string(StringLimits(min: limit("min", 0), max: limit("max", .max), hex: spec.flag("hex"), url: spec.flag("url"), datetime: spec.flag("datetime")))
        case "number": return .number(int: spec.flag("int"), min: spec.num("min") ?? -.infinity, max: spec.num("max") ?? .infinity)
        case "boolean": return .boolean
        case "unknown": return .unknown
        case "optional": return .optional(try inner())
        case "nullable": return .nullable(try inner())
        case "default": return .fallback(try inner(), spec["is"] ?? .null)
        default: throw UnknownRule()
        }
    }

    /// The flow with defaults filled in. Throws a `Problem`.
    func check(_ value: KopeesValue) throws -> KopeesValue {
        guard let checked = try apply(flow, to: value, at: "") else { throw Problem(path: "", message: "is missing") }
        try checkScreens(checked)
        return checked
    }

    /// Nil stays nil when the field may be left out.
    private func apply(_ rule: Rule, to value: KopeesValue?, at path: String) throws -> KopeesValue? {
        func fail(_ message: String) -> Problem { Problem(path: path, message: message) }

        switch rule {
        case .optional(let inner): return value == nil ? nil : try apply(inner, to: value, at: path)
        case .nullable(let inner): return value == .null ? .null : try apply(inner, to: value, at: path)
        case .fallback(let inner, let fallback): return try apply(inner, to: value ?? fallback, at: path)
        case .unknown: return value
        default: break
        }
        guard let value else { throw fail("is missing") }

        switch rule {
        case .object(let fields):
            guard let object = value.object else { throw fail("isn't an object") }
            var out: [String: KopeesValue] = [:]
            for (key, rule) in fields {
                out[key] = try apply(rule, to: object[key], at: path.isEmpty ? key : "\(path).\(key)")
            }
            return .object(out)

        case .array(let inner, let min, let max):
            guard let items = value.array else { throw fail("isn't a list") }
            guard items.count >= min, items.count <= max else { throw fail("has \(items.count) items") }
            return .array(try items.enumerated().map { item in try apply(inner, to: item.element, at: "\(path)[\(item.offset)]") ?? .null })

        case .record(let inner):
            guard let object = value.object else { throw fail("isn't an object") }
            var out: [String: KopeesValue] = [:]
            for (key, field) in object { out[key] = try apply(inner, to: field, at: "\(path).\(key)") }
            return .object(out)

        case .kinds(let key, let rules):
            guard let kind = value.text(key), let rule = rules[kind] else { throw fail("has a \(key) this version doesn't know") }
            return try apply(rule, to: value, at: path)

        case .anyOf(let rules):
            for rule in rules {
                if let fits = try? apply(rule, to: value, at: path) { return fits }
            }
            throw fail("fits none of its kinds")

        case .oneOf(let choices):
            guard let text = value.string, choices.contains(text) else { throw fail("isn't one of its choices") }

        case .literal(let only):
            guard value == only else { throw fail("isn't \(only.json)") }

        case .string(let limits):
            guard let text = value.string else { throw fail("isn't text") }
            guard text.utf16.count >= limits.min, text.utf16.count <= limits.max else { throw fail("is too short or too long") }
            if limits.hex, !FlowFormat.isHexColor(text) { throw fail("isn't a hex color") }
            if limits.url, !FlowFormat.isURL(text) { throw fail("isn't a web address") }
            if limits.datetime, text.wholeMatch(of: FlowFormat.datetime) == nil { throw fail("isn't a date and time") }

        case .number(let int, let min, let max):
            guard let number = value.number, number.isFinite else { throw fail("isn't a number") }
            guard number >= min, number <= max, !int || number == number.rounded() else { throw fail("is out of range") }

        case .boolean:
            guard value.bool != nil else { throw fail("isn't true or false") }

        case .unknown, .optional, .nullable, .fallback: break
        }
        return value
    }

    /// The refinement at the end of `FlowSchema`: screens have their own ids, and links lead somewhere.
    private func checkScreens(_ flow: KopeesValue) throws {
        let screens = flow.list("screens")
        let ids = Set(screens.compactMap { $0.text("id") })
        guard ids.count == screens.count else { throw Problem(path: "screens", message: "have the same id twice") }
        guard let entry = flow.text("entryScreenId"), ids.contains(entry) else {
            throw Problem(path: "entryScreenId", message: "isn't a screen")
        }
        for screen in screens {
            for rule in screen.list("next") {
                guard let target = rule.text("target"), target == FlowEngine.complete || ids.contains(target) else {
                    throw Problem(path: "screens", message: "lead to a screen that doesn't exist")
                }
            }
        }
    }

    // MARK: Texts with a form

    static func isHexColor(_ text: String) -> Bool {
        guard text.first == "#", [4, 7, 9].contains(text.utf8.count) else { return false }
        return text.utf8.dropFirst().allSatisfy { (48...57).contains($0) || (65...70).contains($0) || (97...102).contains($0) }
    }

    /// Close to what `new URL(text)` takes: a scheme, and a host for the web's own schemes.
    static func isURL(_ text: String) -> Bool {
        let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let colon = text.firstIndex(of: ":") else { return false }
        let scheme = text[..<colon].lowercased()
        guard let first = scheme.utf8.first, (97...122).contains(first),
              scheme.utf8.allSatisfy({ (97...122).contains($0) || (48...57).contains($0) || [43, 45, 46].contains($0) })
        else { return false }
        guard ["http", "https", "ws", "wss", "ftp"].contains(scheme) else { return true }
        let rest = text[text.index(after: colon)...].drop { $0 == "/" || $0 == "\\" }
        guard let first = rest.first else { return false }
        return !"?#:@ ".contains(first) && URL(string: text) != nil
    }

    private static let datetime = try! Regex(
        #"((\d\d[2468][048]|\d\d[13579][26]|\d\d0[48]|[02468][048]00|[13579][26]00)-02-29|\d{4}-((0[13578]|1[02])-(0[1-9]|[12]\d|3[01])|(0[469]|11)-(0[1-9]|[12]\d|30)|(02)-(0[1-9]|1\d|2[0-8])))T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?Z"#
    )
}
