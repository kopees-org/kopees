import Foundation

/// A font file of a flow: one weight of one font.
struct FontFile: Hashable, Sendable {
    let family: String
    let weight: Double
    let italic: Bool
    let url: String

    init(_ json: KopeesValue) {
        family = json.text("family") ?? ""
        weight = json.num("weight") ?? 400
        italic = json.flag("italic")
        url = json.text("url") ?? ""
    }
}

/// Which letters a text gets. The same as `packages/core/src/fonts.ts`.
enum Fonts {
    /// Fonts that come with the phone.
    static let phone: Set<String> = ["system", "rounded", "serif", "condensed", "mono"]

    /// The file that comes closest, or nil when there is none of this font.
    static func pick(_ files: [FontFile], _ family: String, _ weight: Double, italic: Bool) -> FontFile? {
        let score = { (file: FontFile) -> Double in
            let side: Double = (file.weight > weight) == (weight >= 500) ? 0 : 1
            return (file.italic == italic ? 0 : 10_000) + abs(file.weight - weight) * 2 + side
        }
        return files.filter { $0.family == family }.min { score($0) < score($1) }
    }

    static func inCase(_ text: String, _ letters: String?) -> String {
        switch letters {
        case "upper": return text.uppercased()
        case "lower": return text.lowercased()
        case "title":
            var starts = true
            return text.reduce(into: "") { out, letter in
                out += starts && !letter.isWhitespace ? letter.uppercased() : String(letter)
                starts = letter.isWhitespace
            }
        default: return text
        }
    }
}
