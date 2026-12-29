import Foundation

/// Light or dark.
public enum KopeesColorMode: String, Sendable, CaseIterable {
    case light, dark
}

/// What a flow looks like in light and dark mode. The same as `packages/core/src/colorMode.ts`.
enum ColorModes {
    private static let layout: [String: KopeesValue] = [
        "horizontalAlign": "center", "verticalAlign": "flow", "offsetX": 0, "offsetY": 0, "widthMode": "fill",
        "paddingX": 0, "paddingY": 0, "opacity": 100, "effect": "none",
    ]
    private static let cta: [String: KopeesValue] = [
        "horizontalAlign": "center", "offsetX": 0, "offsetY": 0, "widthMode": "fill", "heightPx": 52, "opacity": 100, "effect": "drop_shadow",
    ]

    /// Fields of `changes` replace those of `base`. A null removes one.
    private static func merge(_ base: [String: KopeesValue], _ changes: [String: KopeesValue]) -> [String: KopeesValue] {
        base.merging(changes) { _, new in new }.filter { changes[$0.key] != .null }
    }

    private static func resolve(_ json: KopeesValue, _ mode: KopeesColorMode, nested: String, defaults: [String: KopeesValue]) -> [String: KopeesValue] {
        let base = json.object ?? [:]
        guard var changes = json["modes"]?[mode.rawValue]?.object else { return base }
        if let own = changes[nested]?.object {
            changes[nested] = .object(merge(defaults.merging(json[nested]?.object ?? [:]) { _, new in new }, own))
        }
        return merge(base, changes)
    }

    static func resolve(screen: KopeesValue, _ mode: KopeesColorMode) -> KopeesValue {
        var out = resolve(screen, mode, nested: "ctaStyle", defaults: cta)
        out["blocks"] = .array(screen.list("blocks").map { .object(resolve($0, mode, nested: "layout", defaults: layout)) })
        return .object(out)
    }

    // MARK: Themes

    static func theme(of flow: KopeesValue, _ mode: KopeesColorMode) -> KopeesValue {
        if let own = flow["themes"]?[mode.rawValue] { return own }
        let base = flow["theme"] ?? .object([:])
        return natural(base) == mode ? base : counterpart(of: base, mode)
    }

    /// Whether a theme is a light or a dark one.
    static func natural(_ theme: KopeesValue) -> KopeesColorMode {
        let fill = theme["backgroundFill"]
        let sample = fill?.text("kind") == "solid" ? fill?.text("color") : fill?.list("stops").first?.text("color")
        return RGBA(hex: sample ?? theme.text("background") ?? "#000000").luminance >= 0.42 ? .light : .dark
    }

    /// A readable theme for the other mode, with the same brand colors.
    private static func counterpart(of base: KopeesValue, _ mode: KopeesColorMode) -> KopeesValue {
        let light = mode == .light
        let primary = base.text("primary") ?? "#000000", accent = base.text("accent") ?? "#000000"
        let shine = RGBA(hex: primary).luminance, accentShine = RGBA(hex: accent).luminance
        let swap = light ? shine > 0.72 : shine < 0.08
        let newAccent: String
        if light { newAccent = accentShine > 0.56 ? mix(accent, "#0F172A", 0.34) : accent }
        else { newAccent = accentShine < 0.2 ? mix(accent, "#FFFFFF", 0.36) : accent }
        let background = light ? "#F6F7F6" : "#111312"
        var out: [String: KopeesValue] = [
            "background": .string(background),
            "backgroundFill": ["kind": "solid", "color": .string(background)],
            "surface": light ? "#FFFFFF" : "#1C1F1E",
            "surfaceActive": .string(light ? mix("#FFFFFF", newAccent, 0.11) : mix("#1B1F1E", newAccent, 0.22)),
            "border": light ? "#E1E5E3" : "#2E3331",
            "primary": .string(swap ? (light ? "#111315" : "#FFFFFF") : primary),
            "primaryText": swap ? (light ? "#FFFFFF" : "#090909") : base["primaryText"] ?? "#FFFFFF",
            "textPrimary": light ? "#111513" : "#F5F7F6",
            "textSecondary": light ? "#5B645F" : "#9CA6A0",
            "accent": .string(newAccent),
        ]
        out["radius"] = base["radius"]
        out["cardEffect"] = light && base.text("cardEffect") == "glass" ? "drop_shadow" : base["cardEffect"]
        for key in ["font", "headingFont", "bodyFont", "backStyle"] { out[key] = base[key] }
        return .object(out)
    }

    private static func mix(_ a: String, _ b: String, _ weight: Double) -> String {
        let a = RGBA(hex: a), b = RGBA(hex: b)
        let channel = { (from: Double, to: Double) in String(format: "%02X", Int(((from + (to - from) * weight) * 255).jsRounded)) }
        return "#" + channel(a.red, b.red) + channel(a.green, b.green) + channel(a.blue, b.blue)
    }
}

/// A color's channels, each from 0 to 1.
struct RGBA: Hashable {
    var red, green, blue: Double
    var alpha = 1.0

    init(red: Double, green: Double, blue: Double, alpha: Double = 1) {
        (self.red, self.green, self.blue, self.alpha) = (red, green, blue, alpha)
    }

    /// `#RGB`, `#RRGGBB` or `#RRGGBBAA`.
    init(hex: String) {
        var digits = Array(hex.utf8.drop { $0 == 35 })
        if digits.count == 3 { digits = digits.flatMap { [$0, $0] } }
        let channel = { (at: Int) -> Double? in
            guard at + 1 < digits.count else { return nil }
            return Int(String(decoding: digits[at...at + 1], as: UTF8.self), radix: 16).map { Double($0) / 255 }
        }
        self.init(red: channel(0) ?? 0, green: channel(2) ?? 0, blue: channel(4) ?? 0, alpha: channel(6) ?? 1)
    }

    /// WCAG relative luminance, from 0 to 1.
    var luminance: Double {
        let linear = { (c: Double) in c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    /// Dark or light text, whichever is easier to read on this color.
    var readableText: String {
        let light = luminance
        return (light + 0.05) / 0.0587 >= 1.05 / (light + 0.05) ? "#17181A" : "#FFFFFF"
    }

    func opacity(_ alpha: Double) -> RGBA { RGBA(red: red, green: green, blue: blue, alpha: self.alpha * alpha) }

    /// The dark end of a drawing's blend.
    var darker: RGBA {
        let channel = { (c: Double) in (c * 255 * 0.62).jsRounded / 255 }
        return RGBA(red: channel(red), green: channel(green), blue: channel(blue))
    }
}
