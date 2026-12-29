#if canImport(UIKit)
import SwiftUI

/// A screen's pattern and moving stickers. Not read out by VoiceOver.
struct DecorView: View {
    enum Part { case pattern, stickers }

    let decor: KopeesValue
    let part: Part
    let theme: FlowTheme
    let touched: () -> Void

    var body: some View {
        GeometryReader { place in
            let size = place.size
            if part == .pattern {
                let shapes = Drawings.pattern(decor.text("pattern") ?? "none", width: size.width, height: size.height, color: decor.text("patternColor") ?? "surface")
                DrawingView(shapes: shapes, scale: 1, theme: theme).opacity((decor.num("patternOpacity") ?? 100) / 100)
            } else {
                let items = Array(decor.list("items").enumerated())
                let area = size.height * (decor.num("area") ?? 100) / 100
                ZStack(alignment: .topLeading) {
                    ZStack(alignment: .topLeading) {
                        Color.clear.allowsHitTesting(false)
                        ForEach(items.filter { passes($0.element) }, id: \.offset) { sticker($0, CGSize(width: size.width, height: area)) }
                    }
                    .frame(width: size.width, height: area)
                    .clipped()
                    ForEach(items.filter { !passes($0.element) }, id: \.offset) { sticker($0, size) }
                }
                .frame(width: size.width, height: size.height, alignment: .topLeading)
            }
        }
        .clipped()
        .allowsHitTesting(part == .stickers && decor.flag("playful"))
        .accessibilityHidden(true)
    }

    private func motion(_ item: KopeesValue) -> String { item.text("motion") ?? decor.text("motion") ?? "still" }
    private func passes(_ item: KopeesValue) -> Bool { ["fall", "rise"].contains(motion(item)) }

    private func sticker(_ item: (offset: Int, element: KopeesValue), _ size: CGSize) -> some View {
        MovingSticker(item: item.element, index: item.offset, decor: decor, motion: motion(item.element), area: size, theme: theme, touched: touched)
    }
}

private struct MovingSticker: View {
    let item: KopeesValue
    let index: Int
    let decor: KopeesValue
    let motion: String
    let area: CGSize
    let theme: FlowTheme
    let touched: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    @State private var drag = CGSize.zero
    @State private var isTouched = false
    @Environment(\.interactions) private var player

    var body: some View {
        let still = reduceMotion || motion == "still"
        let passing = !still && motion != "float"
        let size = item.num("size") ?? 60
        let path = StickerPath(y: item.num("y") ?? 0, size: size, index: index, motion: motion == "still" ? "float" : motion, speed: decor.num("speed") ?? 1)
        let here = shown || reduceMotion || passing

        Rounds(seconds: path.duration, still: still) { round in
            StickerView(sticker: item.text("sticker") ?? "", size: size, theme: theme, outline: decor.flag("outline"))
                .scaleEffect(here ? 1 : 0.001)
                .modifier(StickerMotion(
                    round: round, path: path, kind: still ? .still : motion == "fall" ? .fall : motion == "rise" ? .rise : .float,
                    reach: area.height, size: size, rotate: item.num("rotate") ?? 0
                ))
        }
        // Starts over when "Reduce Motion" is switched, or the phone is turned.
        .id("\(still) \(area.height)")
        .tilted(by: item.num("tilt"), width: area.width)
        .moved(by: "sticker:\(item.text("id") ?? "")")
        .opacity(here ? (item.num("opacity") ?? 100) / 100 : 0)
        .contentShape(Rectangle())
        .offset(drag)
        .gesture(touch, including: decor.flag("playful") ? .all : .none)
        .offset(x: (item.num("x") ?? 0) / 100 * area.width - size / 2, y: passing ? 0 : (item.num("y") ?? 0) / 100 * area.height - size / 2)
        .onAppear {
            withAnimation(.interpolatingSpring(stiffness: 170, damping: 11).delay(0.09 + Double(index) * 0.055)) { shown = true }
        }
    }

    private var touch: some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .global)
            .onChanged { value in
                if !isTouched { touched() }
                isTouched = true
                player?.grabbedAt = value.startLocation
                drag = value.translation
            }
            .onEnded { value in
                isTouched = false
                // A tap makes it jump. After a drag it springs back.
                if hypot(value.translation.width, value.translation.height) < 6 { drag = CGSize(width: 0, height: -16) }
                DispatchQueue.main.async { withAnimation(.interpolatingSpring(stiffness: 339, damping: 10.6)) { drag = .zero } }
            }
    }
}

/// Moves a sticker along its path without drawing it again.
private struct StickerMotion: GeometryEffect {
    enum Kind { case still, float, fall, rise }

    var round: Double
    let path: StickerPath
    let kind: Kind
    let reach, size, rotate: Double

    var animatableData: Double {
        get { round }
        set { round = newValue }
    }

    func effectValue(size box: CGSize) -> ProjectionTransform {
        let wave = { (phase: Double, amount: Double, waves: Double) in sin((round * waves + phase) * 2 * .pi) * amount }
        var x = 0.0, y = 0.0, turn = rotate
        if kind != .still {
            let passing = kind != .float
            x = wave(path.phase, path.sway, passing ? 2 : 1)
            turn += wave(path.phase + 0.2, abs(path.turn), 1)
            if passing {
                // From its own place to the edge, then from the other edge back to that place.
                let along = (path.phase + round).truncatingRemainder(dividingBy: 1)
                y = (kind == .fall ? along : 1 - along) * (reach + size * 2) - size * 1.5
            } else {
                y = wave(path.phase, 7, 1)
            }
        }
        return ProjectionTransform(
            CGAffineTransform(translationX: x + box.width / 2, y: y + box.height / 2)
                .rotated(by: turn * .pi / 180)
                .translatedBy(x: -box.width / 2, y: -box.height / 2)
        )
    }
}
#endif
