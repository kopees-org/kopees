import Foundation

/// A JSON value: an answer, an attribute, or a part of a flow.
public enum KopeesValue: Hashable, Sendable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([KopeesValue])
    case object([String: KopeesValue])

    public var string: String? {
        if case .string(let value) = self { return value }
        return nil
    }

    public var number: Double? {
        if case .number(let value) = self { return value }
        return nil
    }

    public var bool: Bool? {
        if case .bool(let value) = self { return value }
        return nil
    }

    /// The items of a list, or nil when this isn't a list.
    public var array: [KopeesValue]? {
        if case .array(let value) = self { return value }
        return nil
    }

    public var object: [String: KopeesValue]? {
        if case .object(let value) = self { return value }
        return nil
    }

    /// The ids a person picked in a question with several answers.
    public var strings: [String]? { array?.compactMap(\.string) }
}

extension KopeesValue: ExpressibleByStringLiteral, ExpressibleByBooleanLiteral, ExpressibleByFloatLiteral,
    ExpressibleByIntegerLiteral, ExpressibleByArrayLiteral, ExpressibleByDictionaryLiteral {
    public init(stringLiteral value: String) { self = .string(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
    public init(floatLiteral value: Double) { self = .number(value) }
    public init(integerLiteral value: Int) { self = .number(Double(value)) }
    public init(arrayLiteral elements: KopeesValue...) { self = .array(elements) }
    public init(dictionaryLiteral elements: (String, KopeesValue)...) {
        self = .object(Dictionary(elements, uniquingKeysWith: { _, last in last }))
    }
}

// MARK: - JSON

extension KopeesValue {
    init(json data: Data) throws {
        self = KopeesValue(any: try JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed]))
    }

    private init(any value: Any) {
        switch value {
        case let value as String:
            self = .string(value)
        case let value as NSNumber:
            // `true` and 1 are both NSNumber.
            self = CFGetTypeID(value) == CFBooleanGetTypeID() ? .bool(value.boolValue) : .number(value.doubleValue)
        case let value as [Any]:
            self = .array(value.map(KopeesValue.init(any:)))
        case let value as [String: Any]:
            self = .object(value.mapValues(KopeesValue.init(any:)))
        default:
            self = .null
        }
    }

    /// The same text for the same value: keys are in order, and numbers are written as JavaScript does.
    var json: String {
        var out = ""
        write(to: &out)
        return out
    }

    private func write(to out: inout String) {
        switch self {
        case .null: out += "null"
        case .bool(let value): out += value ? "true" : "false"
        case .number(let value): out += value.isFinite ? value.jsText : "null"
        case .string(let value): KopeesValue.write(value, to: &out)
        case .array(let values):
            out += "["
            for (index, value) in values.enumerated() {
                if index > 0 { out += "," }
                value.write(to: &out)
            }
            out += "]"
        case .object(let fields):
            out += "{"
            for (index, key) in fields.keys.sorted(by: { $0.utf16.lexicographicallyPrecedes($1.utf16) }).enumerated() {
                if index > 0 { out += "," }
                KopeesValue.write(key, to: &out)
                out += ":"
                fields[key]?.write(to: &out)
            }
            out += "}"
        }
    }

    private static func write(_ text: String, to out: inout String) {
        out += "\""
        for scalar in text.unicodeScalars {
            switch scalar {
            case "\"": out += "\\\""
            case "\\": out += "\\\\"
            case "\n": out += "\\n"
            case "\r": out += "\\r"
            case "\t": out += "\\t"
            case "\u{8}": out += "\\b"
            case "\u{C}": out += "\\f"
            case _ where scalar.value < 0x20: out += String(format: "\\u%04x", scalar.value)
            default: out.unicodeScalars.append(scalar)
            }
        }
        out += "\""
    }
}

extension Double {
    /// A number as text, the way JavaScript writes it, so copy like "{{answers.weight}}" reads the same everywhere.
    var jsText: String {
        if self == 0 { return "0" }
        guard isFinite else { return isNaN ? "NaN" : self > 0 ? "Infinity" : "-Infinity" }
        // Swift finds the same shortest digits, but puts the point and the exponent elsewhere.
        let parts = "\(magnitude)".split(separator: "e")
        let mantissa = parts[0].split(separator: ".")
        let whole = String(mantissa[0]), part = mantissa.count > 1 && mantissa[1] != "0" ? String(mantissa[1]) : ""
        var digits = whole + part
        // Where the point is, counted from the first digit.
        var point = whole.count + (parts.count > 1 ? Int(parts[1]) ?? 0 : 0)
        let leading = digits.prefix { $0 == "0" }.count
        digits.removeFirst(leading)
        point -= leading
        while digits.last == "0" { digits.removeLast() }

        let text: String
        if point > 21 || point < -5 {
            let rest = digits.dropFirst()
            text = "\(digits.prefix(1))\(rest.isEmpty ? "" : ".\(rest)")e\(point > 0 ? "+" : "-")\(Swift.abs(point - 1))"
        } else if point <= 0 {
            text = "0." + String(repeating: "0", count: -point) + digits
        } else if digits.count <= point {
            text = digits + String(repeating: "0", count: point - digits.count)
        } else {
            text = "\(digits.prefix(point)).\(digits.dropFirst(point))"
        }
        return self < 0 ? "-" + text : text
    }
}

// MARK: - Reading a checked flow

/// Short ways to read fields. The flow was checked before, so a missing field is an optional one.
extension KopeesValue {
    subscript(key: String) -> KopeesValue? { object?[key] }
    func text(_ key: String) -> String? { object?[key]?.string }
    func num(_ key: String) -> Double? { object?[key]?.number }
    func flag(_ key: String) -> Bool { object?[key]?.bool ?? false }
    func list(_ key: String) -> [KopeesValue] { object?[key]?.array ?? [] }
}
