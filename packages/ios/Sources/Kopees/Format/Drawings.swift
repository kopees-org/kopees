import CoreGraphics
import Foundation

/// One shape of a drawing, in the drawing's own coordinates.
struct DrawnShape: Equatable {
    enum Kind: Equatable {
        case oval(cx: Double, cy: Double, rx: Double, ry: Double)
        /// Corners: top left, top right, bottom right, bottom left.
        case rect(x: Double, y: Double, width: Double, height: Double, corners: [Double])
        /// Its tip is at `x`, `y`. It points up, before it's turned around its tip.
        case triangle(x: Double, y: Double, length: Double, base: Double)
        case line(points: [CGPoint], width: Double)
    }

    var kind: Kind
    var opacity = 1.0
    var rotate = 0.0
    /// `primary`, `accent`, `blend` or a hex color. A line has only a stroke.
    var fill: String?
    var stroke: String?
    var strokeWidth = 0.0
    /// Lies inside the others, so it doesn't widen the white edge around a sticker.
    var inner = false

    init(_ kind: Kind, fill: String? = nil, opacity: Double = 1, rotate: Double = 0) {
        (self.kind, self.fill, self.opacity, self.rotate) = (kind, fill, opacity, rotate)
    }

    init?(_ json: KopeesValue) {
        let n = { (key: String) in json.num(key) ?? 0 }
        switch json.text("kind") {
        case "oval": kind = .oval(cx: n("cx"), cy: n("cy"), rx: n("rx"), ry: n("ry"))
        case "rect":
            let corners = json.list("radius").compactMap(\.number)
            kind = .rect(x: n("x"), y: n("y"), width: n("width"), height: n("height"), corners: corners.count == 4 ? corners : Array(repeating: n("radius"), count: 4))
        case "triangle": kind = .triangle(x: n("x"), y: n("y"), length: n("length"), base: n("base"))
        case "line":
            kind = .line(points: json.list("points").compactMap { point in
                guard let at = point.array, at.count == 2 else { return nil }
                return CGPoint(x: at[0].number ?? 0, y: at[1].number ?? 0)
            }, width: n("width"))
        default: return nil
        }
        opacity = json.num("opacity") ?? 1
        rotate = n("rotate")
        fill = json.text("fill")
        stroke = json.text("stroke") ?? json.text("color")
        strokeWidth = n("strokeWidth")
        inner = json.flag("inner")
    }

    /// Wider on all sides, for the white edge around a sticker.
    func grown(by: Double, color: String) -> DrawnShape {
        var out = self
        out.opacity = 1
        out.fill = fill == nil ? nil : color
        out.stroke = stroke == nil ? nil : color
        let ring = stroke != nil
        // A ring grows through its line, not its size.
        let grow = ring ? 0 : by
        switch kind {
        case .line(let points, let width):
            out.kind = .line(points: points, width: width + by * 2)
        case .triangle(let x, let y, let length, let base):
            let half = atan(base / 2 / length)
            // A thin tip would grow into a long needle.
            let ahead = min(by * 2.4, by / sin(half))
            let turn = rotate * .pi / 180
            out.kind = .triangle(x: x + sin(turn) * ahead, y: y - cos(turn) * ahead, length: length + ahead + by,
                                 base: 2 * (ahead * tan(half) + (length + by) * tan(half) + by))
        case .oval(let cx, let cy, let rx, let ry):
            out.strokeWidth = ring ? strokeWidth + by * 2 : 0
            out.kind = .oval(cx: cx, cy: cy, rx: rx + grow, ry: ry + grow)
        case .rect(let x, let y, let width, let height, let corners):
            out.strokeWidth = ring ? strokeWidth + by * 2 : 0
            out.kind = .rect(x: x - grow, y: y - grow, width: width + grow * 2, height: height + grow * 2, corners: corners.map { $0 + grow })
        }
        return out
    }
}

/// The built-in drawings, from `packages/core/src/stickers.ts` and `visuals.ts`.
enum Drawings {
    static let stickerBox = 100.0
    static let illustrationSize = CGSize(width: 280, height: 160)

    private static let all = (try? KopeesValue(json: Data(GeneratedData.drawings.utf8))) ?? .object([:])
    private static func shapes(_ group: String) -> [String: [DrawnShape]] {
        (all[group]?.object ?? [:]).mapValues { ($0.array ?? []).compactMap(DrawnShape.init) }
    }

    static let stickers = shapes("stickers")
    static let illustrations = shapes("illustrations")
    /// `from`, `to` and `edge` for each 3D icon.
    static let icons3d = all["icons3d"]?.object ?? [:]

    enum StickerKind: String {
        case drawn, image, emoji, none
    }

    /// `none` is a built-in name this version doesn't know.
    static func kind(of sticker: String) -> StickerKind {
        if stickers[sticker] != nil { return .drawn }
        if sticker.lowercased().hasPrefix("https://") { return .image }
        let isName = sticker.utf8.contains { (65...90).contains($0) || (97...122).contains($0) || [95, 58, 47].contains($0) }
        return isName || sticker.utf16.count > 16 ? .none : .emoji
    }

    /// A PNG by its address, so probably a cut-out with nothing behind it. Answer tiles leave out the
    /// white edge that other pictures get.
    static func isCutout(_ sticker: String) -> Bool {
        sticker.range(of: #"^https://[^?#]+\.png([?#]|$)"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// The shapes of a pattern behind a screen of this size, back to front.
    static func pattern(_ name: String, width: Double, height: Double, color: String) -> [DrawnShape] {
        let oval = { (cx: Double, cy: Double, rx: Double, ry: Double, opacity: Double) in
            DrawnShape(.oval(cx: cx, cy: cy, rx: rx, ry: ry), fill: color, opacity: opacity)
        }
        let rect = { (x: Double, y: Double, width: Double, height: Double) in
            DrawnShape(.rect(x: x, y: y, width: width, height: height, corners: [0, 0, 0, 0]), fill: color)
        }
        guard width > 0, height > 0 else { return [] }
        let rows = { (gap: Double) in (0..<Int((height / gap).rounded(.up))).map(Double.init) }
        let columns = { (n: Int) in (0..<n).map(Double.init) }

        switch name {
        case "sunburst":
            let length = hypot(width, height)
            let base = 2 * length * tan(Double.pi / 14 / 2)
            return columns(14).map {
                DrawnShape(.triangle(x: width / 2, y: height * 0.36, length: length, base: base), fill: color, rotate: $0 * 360 / 14)
            }
        case "dots":
            let gap = width / 9
            return rows(gap).flatMap { row in columns(9).map { oval(($0 + 0.5) * gap, (row + 0.5) * gap, 2, 2, 1) } }
        case "grid":
            let gap = width / 8
            return columns(7).map { rect(($0 + 1) * gap - 0.5, 0, 1, height) } + rows(gap).map { rect(0, ($0 + 0.5) * gap - 0.5, width, 1) }
        case "checker":
            let size = width / 6
            return rows(size).flatMap { row in
                columns(3).map { rect(($0 * 2 + row.truncatingRemainder(dividingBy: 2)) * size, row * size, size, size) }
            }
        case "blobs":
            return [
                oval(width * 0.98, height * 0.06, width * 0.42, width * 0.42, 1),
                oval(width * 0.02, height * 0.44, width * 0.26, width * 0.26, 0.7),
                oval(width * 0.86, height * 0.97, width * 0.5, width * 0.5, 0.85),
            ]
        case "rings":
            return [0.95, 0.72, 0.5, 0.3].map { oval(width / 2, height * 0.36, width * $0, width * $0, 0.28) }
        case "hills":
            return [
                oval(width * 0.12, height * 1.02, width * 0.75, height * 0.26, 0.45),
                oval(width * 0.92, height * 1.06, width * 0.8, height * 0.26, 0.7),
                oval(width * 0.4, height * 1.16, width, height * 0.26, 1),
            ]
        case "arch":
            return [oval(width / 2, height * 0.46 + width * 1.1, width * 1.1, width * 1.1, 1)]
        case "stripes":
            return columns(3).map { rect($0 * 2 * width / 5, 0, width / 5, height) }
        default: return []
        }
    }

    /// Cards for a drifting row or column: enough copies in a row that its end is never seen.
    static func driftOrder<T>(_ items: [T], lane: Int, least: Int) -> [T] {
        guard !items.isEmpty else { return [] }
        let from = (items.count * lane / 2) % items.count
        let turned = Array(items[from...] + items[..<from])
        return (0..<(least + items.count - 1) / items.count).flatMap { _ in turned }
    }
}

/// One sticker's own way of moving, so a group doesn't move as one.
struct StickerPath: Equatable {
    /// Seconds for one round.
    let duration: Double
    /// Where in the round it starts, 0 to 1.
    let phase: Double
    /// Points it moves sideways, and turns in degrees, on the way.
    let sway, turn: Double

    init(y: Double, size: Double, index: Int, motion: String, speed: Double) {
        let odd: Double = index % 2 == 0 ? 1 : -1
        // Steps of the golden ratio spread any number of stickers evenly.
        let spread = (Double(index) * 0.618034).truncatingRemainder(dividingBy: 1)
        if motion == "float" {
            (duration, phase, sway, turn) = ((2.6 + spread * 1.8) / speed, spread, 5 * odd, 4 * odd)
        } else {
            // Big ones are nearer, so they pass faster.
            let near = min(1, size / 110)
            (duration, phase) = ((11.5 - near * 4.5 + spread * 1.5) / speed, max(0, min(1, y / 100)))
            (sway, turn) = ((10 + spread * 16) * odd, (40 + spread * 70) * odd)
        }
    }
}
