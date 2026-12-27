#if canImport(UIKit)
import SwiftUI

/// Draws a sticker, an illustration or a pattern.
struct DrawingView: View {
    let shapes: [DrawnShape]
    let scale: Double
    let theme: FlowTheme
    /// A white edge and a soft shadow, like a sticker you can peel off.
    var outline = false
    /// Room around the drawing for its edge.
    var margin = 0.0

    private static let edge = 4.5

    var body: some View {
        Canvas { context, _ in
            context.translateBy(x: margin, y: margin)
            context.scaleBy(x: scale, y: scale)
            if outline {
                let edges = shapes.filter { !$0.inner }
                context.drawLayer { layer in
                    layer.translateBy(x: 0, y: Drawings.stickerBox * 0.045)
                    layer.opacity = 0.14
                    layer.drawLayer { shadow in
                        for shape in edges { draw(shape.grown(by: Self.edge, color: "#000000"), in: shadow) }
                    }
                }
                for shape in edges { draw(shape.grown(by: Self.edge, color: "#FFFFFF"), in: context) }
            }
            for shape in shapes { draw(shape, in: context) }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func draw(_ shape: DrawnShape, in context: GraphicsContext) {
        var context = context
        let turn = Angle.degrees(shape.rotate)
        func rotate(around x: Double, _ y: Double) {
            guard shape.rotate != 0 else { return }
            context.translateBy(x: x, y: y)
            context.rotate(by: turn)
            context.translateBy(x: -x, y: -y)
        }

        let path: Path
        switch shape.kind {
        case .line(let points, let width):
            context.opacity *= shape.opacity
            guard let color = shape.stroke.map(theme.drawn) else { return }
            context.stroke(Path { $0.addLines(points) }, with: .color(color.color), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
            return
        case .triangle(let x, let y, let length, let base):
            rotate(around: x, y)
            path = Path { path in
                path.addLines([CGPoint(x: x, y: y), CGPoint(x: x + base / 2, y: y + length), CGPoint(x: x - base / 2, y: y + length)])
                path.closeSubpath()
            }
        case .oval(let cx, let cy, let rx, let ry):
            rotate(around: cx, cy)
            path = Path(ellipseIn: CGRect(x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2))
        case .rect(let x, let y, let width, let height, let corners):
            rotate(around: x + width / 2, y + height / 2)
            path = Self.rounded(CGRect(x: x, y: y, width: width, height: height), corners)
        }

        let paint = { (context: GraphicsContext) in
            if let fill = shape.fill {
                context.fill(path, with: shading(fill, path.boundingRect))
            }
            if let stroke = shape.stroke, shape.strokeWidth > 0 {
                context.stroke(path, with: .color(theme.drawn(stroke).color), lineWidth: shape.strokeWidth)
            }
        }
        guard shape.opacity < 1 else { return paint(context) }
        context.opacity *= shape.opacity
        // As one layer, so a line doesn't show the fill below it.
        if shape.fill != nil, shape.stroke != nil { context.drawLayer(content: { paint($0) }) } else { paint(context) }
    }

    private func shading(_ name: String, _ box: CGRect) -> GraphicsContext.Shading {
        guard name == "blend" else { return .color(theme.drawn(name).color) }
        let ends = cssGradientEnds(135, in: box)
        return .linearGradient(Gradient(colors: [theme.accent.color, theme.accent.darker.color]), startPoint: ends.0, endPoint: ends.1)
    }

    /// Corners that don't fit are made smaller together, as in CSS.
    static func rounded(_ box: CGRect, _ corners: [Double]) -> Path {
        let (tl, tr, br, bl) = (corners[0], corners[1], corners[2], corners[3])
        let fit = [box.width / max(tl + tr, 0.001), box.width / max(bl + br, 0.001), box.height / max(tl + bl, 0.001), box.height / max(tr + br, 0.001)].min()!
        let r = [tl, tr, br, bl].map { $0 * min(1, fit) }
        return Path { path in
            path.move(to: CGPoint(x: box.minX + r[0], y: box.minY))
            path.addArc(tangent1End: CGPoint(x: box.maxX, y: box.minY), tangent2End: CGPoint(x: box.maxX, y: box.maxY), radius: r[1])
            path.addArc(tangent1End: CGPoint(x: box.maxX, y: box.maxY), tangent2End: CGPoint(x: box.minX, y: box.maxY), radius: r[2])
            path.addArc(tangent1End: CGPoint(x: box.minX, y: box.maxY), tangent2End: CGPoint(x: box.minX, y: box.minY), radius: r[3])
            path.addArc(tangent1End: CGPoint(x: box.minX, y: box.minY), tangent2End: CGPoint(x: box.maxX, y: box.minY), radius: r[0])
            path.closeSubpath()
        }
    }
}

struct IllustrationView: View {
    let name: String
    let height: Double
    let context: FlowContext

    var body: some View {
        let size = Drawings.illustrationSize
        let scale = max(0, min(height / size.height, (context.width - FlowContext.side * 2) / size.width))
        DrawingView(shapes: Drawings.illustrations[name] ?? [], scale: scale, theme: context.theme)
            .frame(width: size.width * scale, height: size.height * scale)
            .clipShape(RoundedRectangle(cornerRadius: 20 * scale, style: .circular))
    }
}

/// A shape of the flow. It may be wider than the screen's content, and keeps its size.
struct ShapeView: View {
    let shape: KopeesValue
    let theme: FlowTheme

    var body: some View {
        let width = shape.num("width") ?? 120, height = shape.num("height") ?? 120
        Group {
            if !Shapes.hasGradient(shape) {
                DrawingView(shapes: Shapes.pieces(of: shape), scale: 1, theme: theme)
            } else if shape.text("kind") == "ellipse" {
                gradient(in: Ellipse())
            } else {
                gradient(in: RoundedRectangle(cornerRadius: min(shape.num("radius") ?? 0, width / 2, height / 2), style: .circular))
            }
        }
        .frame(width: width, height: height)
        .rotationEffect(.degrees(shape.num("rotate") ?? 0))
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func gradient(in outline: some InsettableShape) -> some View {
        FillView(fill: shape["gradient"], base: RGBA(hex: "#00000000"))
            .clipShape(outline)
            .overlay(outline.strokeBorder(theme.drawn(Shapes.strokeColor(of: shape)).color, lineWidth: shape.num("strokeWidth") ?? 0))
    }
}

/// A built-in sticker, an emoji or a picture. Nothing for a name this version doesn't know.
struct StickerView: View {
    let sticker: String
    let size: Double
    let theme: FlowTheme
    var outline = false

    var body: some View {
        Group {
            switch Drawings.kind(of: sticker) {
            case .none: EmptyView()
            case .emoji:
                Text(sticker).font(.system(size: size * 0.78)).fixedSize().frame(width: size, height: size)
            case .image:
                let shape = RoundedRectangle(cornerRadius: size * 0.18, style: .circular)
                RemoteImage(url: sticker, fills: true)
                    .frame(width: size, height: size)
                    .clipShape(shape)
                    .overlay(shape.strokeBorder(.white, lineWidth: outline ? max(2, size * 0.045) : 0))
            case .drawn:
                let margin = outline ? size * 0.15 : 0
                DrawingView(shapes: Drawings.stickers[sticker] ?? [], scale: size / Drawings.stickerBox, theme: theme, outline: outline, margin: margin)
                    .frame(width: size + margin * 2, height: size + margin * 2)
                    .padding(-margin)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
#endif
