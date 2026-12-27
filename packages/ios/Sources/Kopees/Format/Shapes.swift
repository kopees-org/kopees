import CoreGraphics
import Foundation

/// Shapes and layers. The same as `packages/core/src/shapes.ts`.
enum Shapes {
    /// Without its see-through part: pieces of one shape overlap, and would show where they do.
    private static func solid(_ hex: String) -> String { hex.count == 9 ? String(hex.prefix(7)) : hex }

    static func color(of shape: KopeesValue) -> String { solid(shape.text("color") ?? "accent") }
    static func strokeColor(of shape: KopeesValue) -> String { solid(shape.text("strokeColor") ?? shape.text("color") ?? "accent") }

    /// Pieces to draw in the shape's box, back to front, before it's turned. Empty for a kind this version doesn't know.
    static func pieces(of shape: KopeesValue) -> [DrawnShape] {
        let w = shape.num("width") ?? 120, h = shape.num("height") ?? 120
        let fill = shape["filled"]?.bool == false ? nil : color(of: shape)
        let line = shape.num("strokeWidth") ?? 0
        let stroke = line > 0 ? strokeColor(of: shape) : nil
        // The outline stays inside the box.
        let inset = min(line, w, h) / 2
        let cx = w / 2, cy = h / 2
        let r = max(0, min(w, h) / 2 - inset)

        func path(_ points: [CGPoint], _ color: String, _ width: Double) -> DrawnShape {
            var out = DrawnShape(.line(points: points, width: width))
            out.stroke = color
            return out
        }
        func outline(_ points: [CGPoint]) -> [DrawnShape] { stroke.map { [path(points + [points[0]], $0, line)] } ?? [] }
        /// Corners on a circle around the middle, the first one at the top.
        func around(_ count: Int, _ radius: Double, from: Double = 0) -> [CGPoint] {
            (0..<count).map { i in
                let turn = (from + Double(i) * 360 / Double(count)) * .pi / 180
                return CGPoint(x: cx + sin(turn) * radius, y: cy - cos(turn) * radius)
            }
        }
        func box(_ kind: DrawnShape.Kind) -> [DrawnShape] {
            var out = DrawnShape(kind, fill: fill)
            out.stroke = stroke
            out.strokeWidth = stroke == nil ? 0 : line
            return [out]
        }

        switch shape.text("kind") {
        case "rectangle":
            let corner = max(0, min(shape.num("radius") ?? 0, w / 2, h / 2) - inset)
            return box(.rect(x: inset, y: inset, width: w - inset * 2, height: h - inset * 2, corners: Array(repeating: corner, count: 4)))
        case "ellipse":
            return box(.oval(cx: cx, cy: cy, rx: cx - inset, ry: cy - inset))
        case "triangle":
            let base = w - inset * 2, length = h - inset * 2
            return (fill.map { [DrawnShape(.triangle(x: cx, y: inset, length: length, base: base), fill: $0)] } ?? [])
                + outline([CGPoint(x: cx, y: inset), CGPoint(x: cx + base / 2, y: inset + length), CGPoint(x: cx - base / 2, y: inset + length)])
        case "diamond":
            let side = r * 2.0.squareRoot()
            return (fill.map { [DrawnShape(.rect(x: cx - side / 2, y: cy - side / 2, width: side, height: side, corners: [0, 0, 0, 0]), fill: $0, rotate: 45)] } ?? [])
                + outline(around(4, r))
        case "hexagon":
            // Three bars across each other cover it without a seam.
            let tall = r * 3.0.squareRoot()
            return (fill.map { color in
                [0, 60, 120].map { DrawnShape(.rect(x: cx - r / 2, y: cy - tall / 2, width: r, height: tall, corners: [0, 0, 0, 0]), fill: color, rotate: $0) }
            } ?? []) + outline(around(6, r, from: 30))
        case "star":
            // Five triangles, one from each tip to the two dents past the middle.
            let tips = around(5, r), tenth = Double.pi / 5
            let inner = r * cos(2 * tenth) / cos(tenth), dents = around(5, inner, from: 36)
            return (fill.map { color in
                tips.enumerated().map { i, tip in
                    DrawnShape(.triangle(x: tip.x, y: tip.y, length: r + inner * cos(2 * tenth), base: 2 * inner * sin(2 * tenth)), fill: color, rotate: Double(i) * 72)
                }
            } ?? []) + outline(zip(tips, dents).flatMap { [$0, $1] })
        case "line", "arrow":
            let color = solid(shape.text("color") ?? shape.text("strokeColor") ?? "accent")
            let width = min(line == 0 ? 3 : line, h)
            let from = width / 2, to = w - width / 2
            let head = max(0, min(h / 2 - from, w / 2))
            return [path([CGPoint(x: from, y: cy), CGPoint(x: to, y: cy)], color, width)]
                + (shape.text("kind") == "arrow" ? [path([CGPoint(x: to - head, y: cy - head), CGPoint(x: to, y: cy), CGPoint(x: to - head, y: cy + head)], color, width)] : [])
        default:
            return []
        }
    }

    /// Whether a shape is drawn with its gradient. Other kinds are made of several pieces, and use the color.
    static func hasGradient(_ shape: KopeesValue) -> Bool {
        shape["gradient"] != nil && shape["filled"]?.bool != false && ["rectangle", "ellipse"].contains(shape.text("kind"))
    }

    /// How near an element is, among those in its part of the screen. The main button is at 0.
    static func layer(of block: KopeesValue) -> Double {
        let layout = block["layout"]
        if let layer = layout?.num("layer") { return layer }
        if block.text("slot") ?? "body" == "body", layout?.text("verticalAlign") ?? "flow" != "flow" { return 10 }
        return layout?.num("offsetX") ?? 0 != 0 || layout?.num("offsetY") ?? 0 != 0 ? 2 : 0
    }
}
