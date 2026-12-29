#if canImport(UIKit)
import SwiftUI
import UIKit

extension RGBA {
    var color: Color { Color(.sRGB, red: red, green: green, blue: blue, opacity: alpha) }
    var uiColor: UIColor { UIColor(red: red, green: green, blue: blue, alpha: alpha) }
}

/// A flow's colors, corners and letters for light or dark mode.
struct FlowTheme: Equatable {
    let background, surface, surfaceActive, border, primary, primaryText, textPrimary, textSecondary, accent: RGBA
    let fill: KopeesValue?
    let radius: Double
    /// The font of headings, the main button and big numbers.
    let font: String?
    /// Buttons inside the content never followed `font`, so flows from before `headingFont` look the same.
    let buttonFont: String?
    let bodyFont: String?
    let backStyle: String?

    init(_ json: KopeesValue) {
        let color = { (key: String) in RGBA(hex: json.text(key) ?? "#000000") }
        background = color("background")
        surface = color("surface")
        surfaceActive = color("surfaceActive")
        border = color("border")
        primary = color("primary")
        primaryText = color("primaryText")
        textPrimary = color("textPrimary")
        textSecondary = color("textSecondary")
        accent = color("accent")
        fill = json["backgroundFill"]
        radius = json.num("radius") ?? 14
        buttonFont = json.text("headingFont")
        font = buttonFont ?? json.text("font")
        bodyFont = json.text("bodyFont")
        backStyle = json.text("backStyle")
    }

    /// The color of a drawing: one of the theme's, or its own.
    func drawn(_ name: String) -> RGBA {
        switch name {
        case "primary": return primary
        case "accent", "blend": return accent
        case "surface": return surface
        default: return RGBA(hex: name)
        }
    }
}

/// What every part of a screen needs to draw itself.
struct FlowContext {
    let theme: FlowTheme
    let mode: KopeesColorMode
    /// The screen's color for text that isn't on a card.
    let ink: RGBA?
    let copy: FlowCopy
    let options: KopeesOptions
    let screenId: String
    /// The width of the screen, for cards that reach its edges.
    let width: Double
    let actions: FlowActions

    /// Space at the sides of a screen's content.
    static let side = 22.0

    func color(_ json: KopeesValue?, _ key: String) -> RGBA? { json?.text(key).map(RGBA.init(hex:)) }
}

/// What a tap in a screen can do.
@MainActor
struct FlowActions {
    var answer: (_ key: String, _ value: KopeesValue, _ input: FlowRun.Input) -> Void
    var next: (_ skipping: Bool) -> Void
    var back: () -> Void
    var complete: () -> Void
    /// Opens a screen by its id.
    var show: (_ screenId: String) -> Void
    var ask: (_ permission: String) -> Void
    var setMode: (KopeesColorMode) -> Void
    var open: (_ url: String) -> Void
}

// MARK: - Text

/// Text with exact line heights, which SwiftUI's own can't do, so copy breaks and lines up as in Studio.
struct FlowText: View {
    var text: String
    var size: Double
    var weight = "400"
    var color: RGBA
    var align: String?
    var lineHeight: Double?
    var font: String?
    var spacing = 0.0
    var lines = 0
    var mark: (text: String, color: RGBA)?
    /// Numbers of the same width, so a changing number doesn't shake.
    var evenNumbers = false
    /// Grows with the phone's text size.
    var grows = true
    var italic = false
    /// `underline` or `line_through`.
    var decoration: String?
    /// VoiceOver says it's a heading, and can jump to it.
    var isHeading = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.flowFonts) private var fonts

    init(_ text: String, size: Double, weight: String = "400", color: RGBA) {
        (self.text, self.size, self.weight, self.color) = (text, size, weight, color)
    }

    var body: some View {
        // Letters of some fonts reach past their own width.
        let overhang = italic || !Fonts.phone.contains(font ?? fonts.body ?? "system") ? size * 0.4 : 0
        Label(string: string, lines: lines, isHeading: isHeading, overhang: overhang).allowsHitTesting(false)
    }

    private var string: NSAttributedString {
        let factor = grows ? typeSize.factor : 1
        let (uiFont, isFile) = fonts.uiFont(font, size: size * factor, weight: weight, italic: italic, evenNumbers: evenNumbers)
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = align == "center" ? .center : align == "right" ? .right : align == "left" ? .left : .natural
        paragraph.lineBreakMode = lines == 1 ? .byTruncatingTail : .byWordWrapping
        var attributes: [NSAttributedString.Key: Any] = [.font: uiFont, .foregroundColor: color.uiColor]
        if spacing != 0 { attributes[.kern] = spacing * factor }
        if decoration == "underline" { attributes[.underlineStyle] = NSUnderlineStyle.single.rawValue }
        if decoration == "line_through" { attributes[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
        if let lineHeight {
            let height = lineHeight * factor
            paragraph.minimumLineHeight = height
            paragraph.maximumLineHeight = height
            // Font files can have lines higher than the text's own: then the letters move down to its middle.
            if height > uiFont.lineHeight || isFile { attributes[.baselineOffset] = (height - uiFont.lineHeight) / 2 }
        }
        attributes[.paragraphStyle] = paragraph
        let string = NSMutableAttributedString(string: text, attributes: attributes)
        if let mark, !mark.text.isEmpty {
            let range = (text as NSString).range(of: mark.text)
            if range.location != NSNotFound {
                string.addAttributes([.backgroundColor: mark.color.uiColor, .foregroundColor: RGBA(hex: mark.color.readableText).uiColor], range: range)
            }
        }
        return string
    }

    private struct Label: UIViewRepresentable {
        let string: NSAttributedString
        let lines: Int
        let isHeading: Bool
        let overhang: Double

        func makeUIView(context: Context) -> TextBox { TextBox() }

        func updateUIView(_ box: TextBox, context: Context) {
            box.label.numberOfLines = lines
            box.label.overhang = overhang
            box.label.accessibilityTraits = isHeading ? .header : .staticText
            guard box.label.attributedText != string else { return }
            box.label.attributedText = string
            box.setNeedsLayout()
        }

        func sizeThatFits(_ proposal: ProposedViewSize, uiView box: TextBox, context: Context) -> CGSize? {
            let widest = CGFloat.greatestFiniteMagnitude
            let width = proposal.width.map { $0.isFinite ? max(1, $0) : widest } ?? widest
            let size = box.label.sizeThatFits(CGSize(width: width, height: widest))
            let pixel = max(1, context.environment.displayScale)
            return CGSize(width: min(width, (size.width * pixel).rounded(.up) / pixel), height: (size.height * pixel).rounded(.up) / pixel)
        }
    }
}

/// A label cuts off what's outside it, so this one is bigger than its text by `overhang` on each side.
private final class RoomyLabel: UILabel {
    var overhang = 0.0 { didSet { if overhang != oldValue { superview?.setNeedsLayout() } } }

    override func drawText(in rect: CGRect) { super.drawText(in: rect.insetBy(dx: overhang, dy: overhang)) }
}

/// Holds a label that gets as much room as its text needs. SwiftUI puts views on whole pixels, which can
/// make one a hair narrower than it asked for. A label then breaks its lines elsewhere and drops the last one.
private final class TextBox: UIView {
    let label = RoomyLabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        isUserInteractionEnabled = false
        addSubview(label)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("Not used") }

    override func layoutSubviews() {
        super.layoutSubviews()
        let free = CGFloat.greatestFiniteMagnitude
        var size = CGSize(width: bounds.width, height: label.sizeThatFits(CGSize(width: bounds.width, height: free)).height)
        for spare in [1.0, 2, 4] where size.height > bounds.height + 1 {
            size = CGSize(width: bounds.width + spare, height: label.sizeThatFits(CGSize(width: bounds.width + spare, height: free)).height)
        }
        let extra = size.width - bounds.width
        let x: CGFloat
        switch label.textAlignment {
        case .center: x = -extra / 2
        case .right: x = -extra
        case .natural: x = effectiveUserInterfaceLayoutDirection == .rightToLeft ? -extra : 0
        default: x = 0
        }
        label.frame = CGRect(x: x, y: 0, width: size.width, height: max(size.height, bounds.height)).insetBy(dx: -label.overhang, dy: -label.overhang)
    }
}

/// The fonts text can be drawn with.
struct FlowFonts: Equatable {
    var loaded: [LoadedFont] = []
    /// The font of ordinary text.
    var body: String?

    /// `isFile` is false for the phone's own letters, which also stand in for a font that isn't there.
    func uiFont(_ family: String?, size: Double, weight: String, italic: Bool = false, evenNumbers: Bool = false) -> (font: UIFont, isFile: Bool) {
        let family = family ?? body ?? "system"
        let weight = Double(weight) ?? 400
        var descriptor: UIFontDescriptor
        let file = Fonts.phone.contains(family) ? nil : Fonts.pick(loaded.map(\.file), family, weight, italic: italic)
        if let file, let font = loaded.first(where: { $0.file == file }) {
            descriptor = font.descriptor as UIFontDescriptor
            if italic, !file.italic { descriptor = descriptor.withMatrix(CGAffineTransform(a: 1, b: 0, c: 0.2, d: 1, tx: 0, ty: 0)) }
        } else {
            descriptor = Self.phoneFont(family, size: size, weight: weight, italic: italic)
        }
        if evenNumbers {
            descriptor = descriptor.addingAttributes([.featureSettings: [[
                UIFontDescriptor.FeatureKey.type: kNumberSpacingType, UIFontDescriptor.FeatureKey.selector: kMonospacedNumbersSelector,
            ]]])
        }
        return (UIFont(descriptor: descriptor, size: size), file != nil)
    }

    private static func phoneFont(_ family: String, size: Double, weight: Double, italic: Bool) -> UIFontDescriptor {
        let weights: [UIFont.Weight] = [.ultraLight, .thin, .light, .regular, .medium, .semibold, .bold, .heavy, .black]
        let weight = weights[min(8, max(0, Int((weight / 100).rounded()) - 1))]
        var descriptor = UIFont.systemFont(ofSize: size, weight: weight).fontDescriptor
        switch family {
        case "rounded": descriptor = descriptor.withDesign(.rounded) ?? descriptor
        case "serif": descriptor = descriptor.withDesign(.serif) ?? descriptor
        case "mono": descriptor = descriptor.withDesign(.monospaced) ?? descriptor
        case "condensed":
            descriptor = UIFontDescriptor(fontAttributes: [.family: "Avenir Next Condensed", .traits: [UIFontDescriptor.TraitKey.weight: weight]])
        default: break
        }
        guard italic else { return descriptor }
        return descriptor.withSymbolicTraits(descriptor.symbolicTraits.union(.traitItalic)) ?? descriptor
    }
}

private struct FlowFontsKey: EnvironmentKey { static let defaultValue = FlowFonts() }

extension EnvironmentValues {
    var flowFonts: FlowFonts {
        get { self[FlowFontsKey.self] }
        set { self[FlowFontsKey.self] = newValue }
    }
}

extension FlowText {
    /// What the flow changes about this one text.
    func styled(_ style: KopeesValue?) -> FlowText {
        guard let style else { return self }
        return with {
            $0.text = Fonts.inCase(text, style.text("case"))
            $0.mark = mark.map { (Fonts.inCase($0.text, style.text("case")), $0.color) }
            $0.font = style.text("family") ?? font
            if let weight = style.num("weight") { $0.weight = String(Int(weight)) }
            $0.italic = style.flag("italic")
            $0.decoration = style.text("decoration")
            if let share = style.num("letterSpacing") { $0.spacing = size * share / 100 }
        }
    }
    func aligned(_ align: String?) -> FlowText { with { $0.align = align } }
    func line(_ height: Double) -> FlowText { with { $0.lineHeight = height } }
    func font(_ font: String?) -> FlowText { with { $0.font = font } }
    func with(_ change: (inout FlowText) -> Void) -> FlowText {
        var copy = self
        change(&copy)
        return copy
    }
}

extension DynamicTypeSize {
    /// How much text grows at each of the phone's text sizes: the same steps as React Native.
    var factor: Double {
        switch self {
        case .xSmall: return 0.823
        case .small: return 0.882
        case .medium: return 0.941
        case .large: return 1
        case .xLarge: return 1.118
        case .xxLarge: return 1.235
        case .xxxLarge: return 1.353
        case .accessibility1: return 1.786
        case .accessibility2: return 2.143
        case .accessibility3: return 2.643
        case .accessibility4: return 3.143
        case .accessibility5: return 3.571
        @unknown default: return 1
        }
    }
}

// MARK: - Layout helpers

private struct FillsWidthKey: EnvironmentKey { static let defaultValue = true }

extension EnvironmentValues {
    /// False in a block that is only as wide as its content.
    var fillsWidth: Bool {
        get { self[FillsWidthKey.self] }
        set { self[FillsWidthKey.self] = newValue }
    }
}

private struct Stretch: ViewModifier {
    let align: Alignment
    @Environment(\.fillsWidth) private var fills
    func body(content: Content) -> some View { content.frame(maxWidth: fills ? .infinity : nil, alignment: align) }
}

extension View {
    /// As wide as its block, unless the block is as wide as its content.
    func stretch(_ align: Alignment = .leading) -> some View { modifier(Stretch(align: align)) }

    /// A filled box with a line inside its edge.
    func box(_ fill: RGBA, radius: Double, line: RGBA? = nil, width: Double = 0) -> some View {
        let shape = RoundedRectangle(cornerRadius: max(0, radius), style: .circular)
        return background(shape.fill(fill.color)).overlay(shape.strokeBorder((line ?? fill).color, lineWidth: line == nil ? 0 : width))
    }

    /// Easier to hit than it looks.
    func roomyTap(_ extra: Double = 12) -> some View { contentShape(Rectangle().inset(by: -extra)) }
}

extension Alignment {
    init(side: String?) { self = side == "left" ? .leading : side == "right" ? .trailing : .center }
}

/// Puts views in rows: as many as fit, or two in each.
struct Rows: Layout {
    enum Style: Equatable {
        /// Each as wide as it is.
        case fitting
        /// Two in each row. An odd one out takes a whole row: the first or the last.
        case pairs(wideFirst: Bool, sameHeight: Bool)
    }

    var style: Style
    var gap: Double

    private struct Row {
        var items: [(index: Int, size: CGSize, x: Double)] = []
        var height = 0.0
    }

    private func rows(_ width: Double, _ views: Subviews) -> [Row] {
        var rows: [Row] = [Row()]
        var x = 0.0
        for (index, view) in views.enumerated() {
            var size: CGSize
            switch style {
            case .fitting:
                size = view.sizeThatFits(.unspecified)
                if size.width > width { size = view.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
            case .pairs(let wideFirst, _):
                let wide = views.count % 2 == 1 && index == (wideFirst ? 0 : views.count - 1)
                let own = wide ? width : (width - gap) / 2
                size = view.sizeThatFits(ProposedViewSize(width: own, height: nil))
                size.width = own
            }
            if x > 0, x + size.width > width + 0.5 {
                rows.append(Row())
                x = 0
            }
            rows[rows.count - 1].items.append((index, size, x))
            rows[rows.count - 1].height = max(rows[rows.count - 1].height, size.height)
            x += size.width + gap
        }
        return rows
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width.map { $0.isFinite ? $0 : 340 } ?? 340
        let rows = rows(width, subviews)
        return CGSize(width: width, height: rows.map(\.height).reduce(0, +) + gap * Double(max(0, rows.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in rows(bounds.width, subviews) {
            for item in row.items {
                var height = item.size.height
                if case .pairs(_, true) = style { height = row.height }
                subviews[item.index].place(at: CGPoint(x: bounds.minX + item.x, y: y), proposal: ProposedViewSize(width: item.size.width, height: height))
            }
            y += row.height + gap
        }
    }
}

/// Shows a part of something longer than the screen, without making the screen wider or taller.
struct Window: Layout {
    let axis: Axis

    private func ideal(_ proposal: ProposedViewSize, _ views: Subviews) -> (CGSize, ProposedViewSize) {
        let free = axis == .horizontal ? ProposedViewSize.unspecified : ProposedViewSize(width: proposal.width, height: nil)
        return (views.first?.sizeThatFits(free) ?? .zero, free)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let size = ideal(proposal, subviews).0
        return axis == .horizontal ? CGSize(width: proposal.width ?? size.width, height: size.height) : CGSize(width: proposal.width ?? size.width, height: proposal.height ?? size.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (size, _) = ideal(ProposedViewSize(bounds.size), subviews)
        subviews.first?.place(at: bounds.origin, proposal: ProposedViewSize(size))
    }
}

// MARK: - Backgrounds

/// A solid color or a gradient, drawn as CSS does.
struct FillView: View {
    let fill: KopeesValue?
    let base: RGBA

    var body: some View {
        if let fill, fill.text("kind") != "solid" {
            let stops = fill.list("stops")
                .sorted { ($0.num("position") ?? 0) < ($1.num("position") ?? 0) }
                .map { stop in
                    Gradient.Stop(color: RGBA(hex: stop.text("color") ?? "#000000").opacity((stop.num("opacity") ?? 100) / 100).color, location: (stop.num("position") ?? 0) / 100)
                }
            GeometryReader { place in
                ZStack {
                    base.color
                    if fill.text("kind") == "radial" {
                        // To the farthest corner from a point in the middle, a quarter of the way down.
                        RadialGradient(stops: stops, center: UnitPoint(x: 0.5, y: 0.25), startRadius: 0, endRadius: max(1, hypot(place.size.width / 2, place.size.height * 0.75)))
                    } else {
                        let ends = cssGradientEnds(fill.num("angle") ?? 180, in: CGRect(origin: .zero, size: place.size))
                        LinearGradient(
                            stops: stops,
                            startPoint: UnitPoint(x: ends.0.x / max(1, place.size.width), y: ends.0.y / max(1, place.size.height)),
                            endPoint: UnitPoint(x: ends.1.x / max(1, place.size.width), y: ends.1.y / max(1, place.size.height))
                        )
                    }
                }
            }
        } else {
            (fill?.text("color").map(RGBA.init(hex:)) ?? base).color
        }
    }
}

/// Where a CSS `linear-gradient` starts and ends: 0 degrees points up, and the corners get the first and last color.
func cssGradientEnds(_ degrees: Double, in box: CGRect) -> (CGPoint, CGPoint) {
    let angle = degrees * .pi / 180
    let half = (abs(box.width * sin(angle)) + abs(box.height * cos(angle))) / 2
    let (dx, dy) = (sin(angle) * half, -cos(angle) * half)
    return (CGPoint(x: box.midX - dx, y: box.midY - dy), CGPoint(x: box.midX + dx, y: box.midY + dy))
}
#endif
