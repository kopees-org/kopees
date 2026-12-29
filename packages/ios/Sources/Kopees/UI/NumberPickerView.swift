#if canImport(UIKit)
import SwiftUI
import UIKit

struct PickerColors {
    let text, muted, accent, track: RGBA
}

/// A ruler or slider for a height, a weight or another number.
struct NumberPickerView: View {
    let picker: NumberPicker
    let answer: KopeesValue?
    let theme: FlowTheme
    let label: String
    let colors: PickerColors
    /// While it moves, and once it stops.
    let onMove, onSettle: (Double) -> Void
    @State private var alt = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.flowFonts) private var fonts

    private static let tall = 350.0

    var body: some View {
        let value = picker.value(for: answer)
        let text = picker.text(value, alt: alt)
        let tall = picker.style == "tall_ruler"
        let sticker = tall ? picker.stickers.first : picker.sticker(at: value)

        VStack(spacing: 18) {
            if let other = picker.altLabel { units(other) }
            Group {
                if tall {
                    HStack(spacing: 0) {
                        VStack(spacing: 6) {
                            Spacer(minLength: 0)
                            readout(text, tall: true)
                            if let sticker { StickerView(sticker: sticker, size: 150 + picker.share(of: value) * 110, theme: theme, outline: true) }
                        }
                        .frame(maxWidth: .infinity)
                        ruler(value).frame(width: 128)
                    }
                    .frame(height: Self.tall)
                } else {
                    VStack(spacing: 22) {
                        if let sticker { StickerView(sticker: sticker, size: 132, theme: theme, outline: true) }
                        readout(text, tall: false)
                        if picker.style == "slider" {
                            SliderView(share: picker.share(of: value), colors: colors) { share in
                                onMove(picker.value(at: share * Double(picker.steps)))
                            } onEnd: {
                                onSettle(picker.value(for: .number(value)))
                            }
                        } else {
                            ruler(value).frame(height: 82).padding(.horizontal, -FlowContext.side)
                        }
                    }
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label)
            .accessibilityAdjustableAction { direction in
                let change = direction == .increment ? 1 : direction == .decrement ? -1 : 0
                onSettle(picker.value(at: Double(picker.step(of: value) + change)))
            }
            .accessibilityValue(Text(verbatim: "\(text.number) \(text.unit)"))
            if picker.minLabel != nil || picker.maxLabel != nil {
                HStack {
                    FlowText(picker.minLabel ?? "", size: 13, weight: "600", color: colors.muted)
                    Spacer()
                    FlowText(picker.maxLabel ?? "", size: 13, weight: "600", color: colors.muted)
                }
            }
        }
    }

    private func ruler(_ value: Double) -> some View {
        Ruler(picker: picker, value: value, colors: colors, onMove: onMove, onSettle: onSettle)
    }

    private func readout(_ text: (number: String, unit: String), tall: Bool) -> some View {
        HStack(alignment: .lastTextBaseline, spacing: 6) {
            Text(text.number)
                .font(Font(fonts.uiFont(theme.font, size: tall ? 52 : 72, weight: "800", evenNumbers: true).font))
                .foregroundColor(colors.text.color)
                .lineLimit(1)
                .minimumScaleFactor(0.5)
                .fixedSize(horizontal: false, vertical: true)
                .frame(height: tall ? 60 : 82)
            if !text.unit.isEmpty {
                Text(text.unit).font(Font(fonts.uiFont(nil, size: 22 * typeSize.factor, weight: "700").font)).foregroundColor(colors.muted.color)
            }
        }
    }

    private func units(_ other: String) -> some View {
        HStack(spacing: 0) {
            ForEach([false, true], id: \.self) { second in
                let picked = alt == second
                Button { alt = second } label: {
                    FlowText(second ? other : picker.unit, size: 14, weight: "700", color: picked ? RGBA(hex: colors.accent.readableText) : colors.text)
                        .padding(.vertical, 8).padding(.horizontal, 14)
                        .frame(minWidth: 58)
                        .background(Capsule(style: .circular).fill(picked ? colors.accent.color : .clear))
                        .roomyTap(8)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(second ? other : picker.unit)
                .accessibilityAddTraits(picked ? .isSelected : [])
            }
        }
        .padding(4)
        .background(Capsule(style: .circular).fill(colors.track.color))
    }
}

private struct SliderView: View {
    let share: Double
    let colors: PickerColors
    let onMove: (Double) -> Void
    let onEnd: () -> Void
    private let knob = 38.0
    @Environment(\.interactions) private var player

    var body: some View {
        GeometryReader { place in
            let room = max(1, place.size.width - knob)
            ZStack(alignment: .leading) {
                Capsule(style: .circular).fill(colors.track.color).frame(height: 14)
                Capsule(style: .circular).fill(colors.accent.color).frame(width: knob / 2 + share * room, height: 14)
                Circle().fill(.white).overlay(Circle().strokeBorder(colors.accent.color, lineWidth: 6)).frame(width: knob, height: knob).offset(x: share * room)
            }
            .frame(height: 48)
            .contentShape(Rectangle())
            .gesture(
                DragGesture(minimumDistance: 0, coordinateSpace: .global).onChanged {
                    player?.grabbedAt = $0.startLocation
                    onMove(($0.location.x - place.frame(in: .global).minX - knob / 2) / room)
                }.onEnded { _ in onEnd() }
            )
        }
        .frame(height: 48)
    }
}

// MARK: - Ruler

/// Marks that slide past a needle. A scroll view, so it moves and stops like everything else on the phone.
private struct Ruler: UIViewRepresentable {
    let picker: NumberPicker
    let value: Double
    let colors: PickerColors
    let onMove, onSettle: (Double) -> Void
    @Environment(\.flowFonts) private var fonts

    func makeUIView(context: Context) -> RulerView { RulerView(tall: picker.style == "tall_ruler") }

    func updateUIView(_ view: RulerView, context: Context) {
        view.onMove = onMove
        view.onSettle = onSettle
        view.show(picker, value, colors, font: fonts.uiFont(nil, size: 12, weight: "700").font)
    }

    func sizeThatFits(_ proposal: ProposedViewSize, uiView: RulerView, context: Context) -> CGSize? {
        CGSize(width: proposal.width ?? 340, height: proposal.height ?? 82)
    }
}

private final class RulerView: UIView, UIScrollViewDelegate {
    var onMove: (Double) -> Void = { _ in }
    var onSettle: (Double) -> Void = { _ in }

    private static let tick = 10.0
    private let tall: Bool
    private let scroll = UIScrollView()
    private let marks = MarksView()
    private let needle = UIView()
    private var picker: NumberPicker?
    private var last = 0.0
    private var placedFor = CGSize.zero

    init(tall: Bool) {
        self.tall = tall
        super.init(frame: .zero)
        scroll.delegate = self
        scroll.decelerationRate = .fast
        scroll.showsHorizontalScrollIndicator = false
        scroll.showsVerticalScrollIndicator = false
        scroll.contentInsetAdjustmentBehavior = .never
        scroll.scrollsToTop = false
        marks.isUserInteractionEnabled = false
        marks.isOpaque = false
        marks.contentMode = .redraw
        needle.isUserInteractionEnabled = false
        needle.layer.cornerRadius = 2
        for view in [marks, scroll, needle] { addSubview(view) }
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Not used") }

    func show(_ picker: NumberPicker, _ value: Double, _ colors: PickerColors, font: UIFont) {
        let changed = self.picker != picker
        self.picker = picker
        needle.backgroundColor = colors.accent.uiColor
        marks.color = colors.text.uiColor
        marks.font = font
        marks.picker = picker
        marks.tall = tall
        if changed { placedFor = .zero }
        // A value set from outside, such as by VoiceOver.
        if value != last, !scroll.isTracking, !scroll.isDecelerating {
            last = value
            placedFor = .zero
        }
        setNeedsLayout()
        marks.setNeedsDisplay()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        scroll.frame = bounds
        marks.frame = bounds
        if tall {
            needle.frame = CGRect(x: bounds.width - 74, y: bounds.midY - 2, width: 74, height: 4)
        } else {
            needle.frame = CGRect(x: bounds.midX - 2, y: -8, width: 4, height: 62)
        }
        guard let picker, placedFor != bounds.size, bounds.width > 0 else { return }
        placedFor = bounds.size
        let length = Double(picker.steps) * Self.tick
        scroll.contentSize = tall ? CGSize(width: bounds.width, height: length + bounds.height) : CGSize(width: length + bounds.width, height: bounds.height)
        let at = Double(picker.step(of: last)) * Self.tick
        scroll.contentOffset = tall ? CGPoint(x: 0, y: length - at) : CGPoint(x: at, y: 0)
        slide()
    }

    /// Where the needle is, in steps.
    private var step: Double {
        guard let picker else { return 0 }
        return tall ? Double(picker.steps) - scroll.contentOffset.y / Self.tick : scroll.contentOffset.x / Self.tick
    }

    private func slide() {
        marks.step = step
        marks.setNeedsDisplay()
    }

    func scrollViewDidScroll(_ scrollView: UIScrollView) {
        slide()
        // Only what a finger started counts: a ruler also "scrolls" when it's put in place.
        guard let picker, scroll.isTracking || scroll.isDecelerating else { return }
        let next = picker.value(at: step)
        guard next != last else { return }
        last = next
        onMove(next)
    }

    func scrollViewWillEndDragging(_ scrollView: UIScrollView, withVelocity velocity: CGPoint, targetContentOffset: UnsafeMutablePointer<CGPoint>) {
        let snap = { (offset: CGFloat) in (offset / Self.tick).rounded() * Self.tick }
        targetContentOffset.pointee = tall ? CGPoint(x: 0, y: snap(targetContentOffset.pointee.y)) : CGPoint(x: snap(targetContentOffset.pointee.x), y: 0)
    }

    func scrollViewDidEndDragging(_ scrollView: UIScrollView, willDecelerate decelerate: Bool) {
        if !decelerate { settle() }
    }

    func scrollViewDidEndDecelerating(_ scrollView: UIScrollView) { settle() }

    private func settle() {
        guard let picker else { return }
        last = picker.value(at: step)
        onSettle(last)
    }

    /// Draws only the marks that can be seen, whatever the length of the ruler.
    private final class MarksView: UIView {
        var picker: NumberPicker?
        var color = UIColor.label
        var font = UIFont.systemFont(ofSize: 12, weight: .bold)
        var tall = false
        var step = 0.0

        override func draw(_ rect: CGRect) {
            guard let picker else { return }
            let tick = RulerView.tick
            let middle = tall ? bounds.midY : bounds.midX
            let reach = Double(middle) / tick + 3
            let first = max(0, Int((step - reach).rounded(.down))), last = min(picker.steps, Int((step + reach).rounded(.up)))
            guard first <= last else { return }
            for index in first...last {
                let major = index % 10 == 0
                let length = major ? 46.0 : index % 5 == 0 ? 32 : 20
                let away = (Double(index) - step) * tick
                let at = middle + (tall ? -away : away)
                let box = tall ? CGRect(x: bounds.width - length, y: at - 1, width: length, height: 2) : CGRect(x: at - 1, y: 0, width: 2, height: length)
                color.withAlphaComponent(color.cgColor.alpha * (major ? 0.9 : 0.35)).setFill()
                UIBezierPath(roundedRect: box, cornerRadius: 1).fill()
                guard major else { continue }
                let text = NSAttributedString(
                    string: picker.value(at: Double(index)).jsText, attributes: [.font: font, .foregroundColor: color]
                )
                let size = text.size()
                text.draw(at: tall ? CGPoint(x: bounds.width - 54 - 24 - size.width / 2, y: at - size.height / 2) : CGPoint(x: at - size.width / 2, y: 54))
            }
        }
    }
}
#endif
