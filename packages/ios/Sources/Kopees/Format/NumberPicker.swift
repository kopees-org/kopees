import Foundation

/// A ruler or slider for a number. The same steps as `packages/core/src/picker.ts`.
struct NumberPicker: Equatable {
    let style: String
    let min, max, step, initial: Double
    let unit: String
    /// The label of the second unit, when there is one.
    let altLabel: String?
    let stickers: [String]
    let minLabel, maxLabel: String?
    private let altUnit: String

    init(_ json: KopeesValue) {
        style = json.text("style") ?? "ruler"
        min = json.num("min") ?? 0
        max = json.num("max") ?? 100
        step = json.num("step") ?? 1
        initial = json.num("initial") ?? 0
        unit = json.text("unit") ?? ""
        altUnit = json.text("altUnit") ?? "none"
        altLabel = ["ft_in": "ft", "lb": "lb"][altUnit]
        stickers = json.list("stickers").compactMap(\.string)
        minLabel = json.text("minLabel")
        maxLabel = json.text("maxLabel")
    }

    /// Rounds away what adding steps like 0.1 leaves behind.
    private func tidy(_ number: Double) -> Double { (number * 1000).jsRounded / 1000 }

    /// Each step is a mark on the ruler, so there has to be an end to them.
    var steps: Int {
        // `min` and `max` can be the wrong way around.
        let count = (tidy((Swift.max(min, max) - min) / step)).rounded(.down)
        return count.isFinite ? Int(Swift.min(600, Swift.max(1, count))) : 1
    }

    func value(at step: Double) -> Double {
        tidy(min + Swift.max(0, Swift.min(Double(steps), step.jsRounded)) * self.step)
    }

    func step(of value: Double) -> Int {
        let step = ((value - min) / self.step).jsRounded
        return step.isNaN ? 0 : Int(Swift.max(0, Swift.min(Double(steps), step)))
    }

    /// The number to show: the person's answer, or where the picker starts.
    func value(for answer: KopeesValue?) -> Double { value(at: Double(step(of: answer?.number ?? initial))) }

    /// How far along a value is, from 0 to 1.
    func share(of value: Double) -> Double { Double(step(of: value)) / Double(steps) }

    /// The number and its unit, such as `172` and `cm`, or `5′ 8″` and nothing.
    func text(_ value: Double, alt: Bool = false) -> (number: String, unit: String) {
        if alt, altUnit == "ft_in" {
            let inches = Int((value / 2.54).jsRounded)
            let feet = Int((Double(inches) / 12).rounded(.down))
            return ("\(feet)′ \(inches % 12)″", "")
        }
        if alt, altUnit == "lb" { return ((value * 2.20462).jsRounded.jsText, "lb") }
        return (NumberPicker.withCommas(value), unit)
    }

    /// The first sticker at the low end, the last at the high end.
    func sticker(at value: Double) -> String? {
        guard !stickers.isEmpty else { return nil }
        return stickers[Swift.min(stickers.count - 1, Int(share(of: value) * Double(stickers.count)))]
    }

    private static func withCommas(_ value: Double) -> String {
        let parts = value.jsText.split(separator: ".", maxSplits: 1)
        var whole = "", digits = 0
        for character in parts[0].reversed() {
            if digits > 0, digits % 3 == 0, character != "-" { whole.append(",") }
            whole.append(character)
            digits += 1
        }
        return String(whole.reversed()) + (parts.count > 1 ? ".\(parts[1])" : "")
    }
}

extension Double {
    /// `Math.round`: halves go up, also below zero.
    var jsRounded: Double { (self + 0.5).rounded(.down) }
}
