#if canImport(UIKit)
import SwiftUI

/// What cards look like in a block.
struct CardLook {
    let context: FlowContext
    let surface, border, text: RGBA
    let radius: Double
    func t(_ text: String?) -> String { context.copy.fill(text ?? "") }
}

/// Lays out cards in one of the ways that isn't a plain list.
struct CardSet<Card: View>: View {
    enum Style: String { case grid, carousel, marquee, columns }

    let items: [KopeesValue]
    let style: Style
    let width: Double
    let dots: RGBA
    /// `width` is nil when a card has its own width.
    @ViewBuilder let card: (_ item: KopeesValue, _ index: Int, _ width: CGFloat?, _ style: Style) -> Card
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let gap = 12.0

    var body: some View {
        let inner = max(0, width - FlowContext.side * 2)
        let half = (inner - gap) / 2
        // Nothing moves by itself with "Reduce Motion" on, so people swipe or see a grid instead.
        switch !reduceMotion ? style : style == .marquee ? .carousel : style == .columns ? .grid : style {
        case .carousel:
            Carousel(items: items, width: min(340, inner * 0.86), gap: gap, dots: dots) { item, index, width in card(item, index, width, .carousel) }
        case .grid:
            // An odd one out comes first, over the full width.
            Rows(style: .pairs(wideFirst: true, sameHeight: true), gap: gap) {
                ForEach(Array(items.enumerated()), id: \.offset) { index, item in
                    card(item, index, items.count % 2 == 1 && index == 0 ? inner : half, .grid)
                }
            }
        case .marquee:
            VStack(spacing: gap) {
                ForEach(0..<(items.count > 3 ? 2 : 1), id: \.self) { row in
                    lane(row, .horizontal, nil, .marquee)
                }
            }
            .padding(.horizontal, -FlowContext.side)
        case .columns:
            HStack(spacing: gap) {
                ForEach(0..<2, id: \.self) { column in lane(column, .vertical, half, .columns).frame(width: half) }
            }
            .frame(height: 380)
            .clipped()
        }
    }

    private func lane(_ lane: Int, _ axis: Axis, _ width: CGFloat?, _ style: Style) -> some View {
        let order = Drawings.driftOrder(Array(items.enumerated()), lane: lane, least: 4)
        return Drift(axis: axis, back: lane == 1, gap: gap) {
            ForEach(Array(order.enumerated()), id: \.offset) { _, item in card(item.element, item.offset, width, style) }
        }
    }
}

/// One endless row or column. The second copy follows the first, then it starts over unseen.
private struct Drift<Cards: View>: View {
    let axis: Axis
    let back: Bool
    let gap: Double
    @ViewBuilder let cards: Cards
    @State private var length = 0.0

    /// Points per second: slow enough to read.
    private let speed = 13.0

    var body: some View {
        let stack = axis == .horizontal ? AnyLayout(HStackLayout(alignment: .top, spacing: 0)) : AnyLayout(VStackLayout(spacing: 0))
        Window(axis: axis) {
            Rounds(seconds: length / speed, still: length == 0) { round in
                let travel = (back ? round - 1 : -round) * length
                stack {
                    lane.background(GeometryReader { place in
                        Color.clear.preference(key: LengthKey.self, value: axis == .horizontal ? place.size.width : place.size.height)
                    })
                    lane.accessibilityHidden(true)
                }
                .offset(x: axis == .horizontal ? travel : 0, y: axis == .vertical ? travel : 0)
            }
            .id(length)
        }
        .clipped()
        .onPreferenceChange(LengthKey.self) { length = $0.rounded() }
    }

    private var lane: some View {
        let stack = axis == .horizontal ? AnyLayout(HStackLayout(alignment: .top, spacing: gap)) : AnyLayout(VStackLayout(spacing: gap))
        return stack { cards }
            .fixedSize(horizontal: axis == .horizontal, vertical: true)
            .padding(axis == .horizontal ? .trailing : .bottom, gap)
    }
}

private struct LengthKey: PreferenceKey {
    static let defaultValue: Double = 0
    static func reduce(value: inout Double, nextValue: () -> Double) { value = max(value, nextValue()) }
}

private struct ScrolledKey: PreferenceKey {
    static let defaultValue: Double = 0
    static func reduce(value: inout Double, nextValue: () -> Double) { value += nextValue() }
}

private struct Carousel<Card: View>: View {
    let items: [KopeesValue]
    let width, gap: Double
    let dots: RGBA
    @ViewBuilder let card: (KopeesValue, Int, Double) -> Card
    @State private var page = 0
    @State private var space = UUID()

    var body: some View {
        VStack(spacing: 14) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: gap) {
                    ForEach(Array(items.enumerated()), id: \.offset) { index, item in card(item, index, width) }
                }
                .snapTargets()
                .fixedSize(horizontal: false, vertical: true)
                .background(GeometryReader { place in
                    Color.clear.preference(key: ScrolledKey.self, value: -place.frame(in: .named(space)).minX)
                })
            }
            .snaps(margin: FlowContext.side)
            .coordinateSpace(name: space)
            .onPreferenceChange(ScrolledKey.self) { scrolled in
                // The first card starts `side` from the edge.
                page = max(0, min(items.count - 1, Int(((scrolled + FlowContext.side) / (width + gap)).rounded())))
            }
            .padding(.horizontal, -FlowContext.side)

            HStack(spacing: 6) {
                ForEach(items.indices, id: \.self) { index in
                    Capsule(style: .circular).fill(dots.color).opacity(index == page ? 1 : 0.3).frame(width: index == page ? 20 : 7, height: 7)
                }
            }
            .animation(.easeOut(duration: 0.2), value: page)
            .frame(maxWidth: .infinity)
            .accessibilityHidden(true)
        }
    }
}

private extension View {
    /// Stops at a card. Before iOS 17 it stops where the finger leaves it.
    @ViewBuilder func snaps(margin: Double) -> some View {
        if #available(iOS 17, *) {
            safeAreaPadding(.horizontal, margin).scrollTargetBehavior(.viewAligned)
        } else {
            safeAreaInset(edge: .leading, spacing: 0) { Color.clear.frame(width: margin, height: 0) }
                .safeAreaInset(edge: .trailing, spacing: 0) { Color.clear.frame(width: margin, height: 0) }
        }
    }

    @ViewBuilder func snapTargets() -> some View {
        if #available(iOS 17, *) { scrollTargetLayout() } else { self }
    }
}

// MARK: - The cards

struct FeatureCard: View {
    let item: KopeesValue
    let width: CGFloat?
    let style: String
    /// The odd one out in a grid: a row over the full width.
    let wide: Bool
    let look: CardLook

    var body: some View {
        let own = item.text("color").map(RGBA.init(hex:))
        let color = own.map { RGBA(hex: $0.readableText) } ?? look.text
        let big = style == "carousel", row = style == "marquee"
        let radius = look.radius + 6
        let padding = big ? 24.0 : 16
        let title = FlowText(look.t(item.text("title")), size: big ? 26 : wide ? 19 : 16, weight: "800", color: color)
            .line(big ? 31 : wide ? 24 : 20).font(look.context.theme.font)
        let words = VStack(alignment: .leading, spacing: 4) {
            title
            if let description = item.text("description"), !description.isEmpty {
                FlowText(look.t(description), size: big ? 16 : 13, color: own == nil ? look.context.theme.textSecondary : color).line(big ? 22 : 18)
            }
        }

        Group {
            if wide {
                HStack(spacing: 12) {
                    if let photo = item.text("photo") {
                        RemoteImage(url: photo, fills: true).frame(width: 92, height: 92).clipShape(RoundedRectangle(cornerRadius: 14, style: .circular))
                    } else {
                        sticker(92, own != nil)
                    }
                    words.frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    if let photo = item.text("photo") {
                        RemoteImage(url: photo, fills: true)
                            .frame(height: big ? 236 : 116)
                            .background(look.border.color)
                            .padding([.horizontal, .top], -padding)
                    } else if big {
                        sticker(190, own != nil).padding(.top, 8).frame(maxWidth: .infinity)
                    } else {
                        sticker(row ? 72 : 78, own != nil)
                    }
                    // The words sit at the bottom of a big card.
                    words.frame(maxHeight: big ? .infinity : nil, alignment: .bottom)
                }
            }
        }
        .padding(padding)
        .frame(width: row ? CGFloat(172) : width, alignment: .leading)
        .frame(minHeight: big ? CGFloat(330) : nil, maxHeight: .infinity, alignment: .top)
        .background((own ?? look.surface).color)
        .clipShape(RoundedRectangle(cornerRadius: radius, style: .circular))
        .overlay(RoundedRectangle(cornerRadius: radius, style: .circular).strokeBorder(look.border.color, lineWidth: own == nil ? 1 : 0))
        .accessibilityElement(children: .combine)
    }

    private func sticker(_ size: Double, _ outline: Bool) -> some View {
        StickerView(sticker: item.text("sticker") ?? item.text("icon") ?? "", size: size, theme: look.context.theme, outline: outline)
    }
}

struct ReviewCard: View {
    let item: KopeesValue
    let index: Int
    let width: CGFloat?
    let style: String
    let look: CardLook
    let stars: RGBA

    private static let avatars = ["#FFD66B", "#FF9DBB", "#9BE3C0", "#A9C5FF"]

    var body: some View {
        let own = item.text("color").map(RGBA.init(hex:))
        let color = own.map { RGBA(hex: $0.readableText) } ?? look.text
        let theme = look.context.theme
        let big = style == "carousel"
        let avatar = big ? 48.0 : 34
        let author = item.text("author") ?? ""

        VStack(alignment: .leading, spacing: big ? 16 : 10) {
            FlowText("★★★★★", size: big ? 18 : 13, color: own == nil ? stars : color).with { $0.spacing = 2 }
                .accessibilityElement(children: .ignore).accessibilityLabel("5 stars")
            FlowText("“\(look.t(item.text("quote")))”", size: big ? 21 : 14, weight: big ? "700" : "500", color: color)
                .line(big ? 29 : 20).font(big ? theme.font : nil)
            HStack(spacing: 10) {
                ZStack {
                    Circle().fill((own == nil ? RGBA(hex: Self.avatars[index % Self.avatars.count]) : RGBA(hex: "#FFFFFF")).color)
                    if let sticker = item.text("sticker") {
                        StickerView(sticker: sticker, size: avatar * 0.72, theme: theme)
                    } else {
                        FlowText(String(author.prefix(1)), size: 16, weight: "800", color: RGBA(hex: "#17181A")).with { $0.grows = false }.accessibilityHidden(true)
                    }
                }
                .frame(width: avatar, height: avatar)
                VStack(alignment: .leading, spacing: 0) {
                    FlowText(author, size: big ? 15 : 13, weight: "700", color: color).with { $0.lines = 1 }
                    if let role = item.text("role"), !role.isEmpty {
                        FlowText(role, size: big ? 13 : 11, color: own == nil ? theme.textSecondary : color).with { $0.lines = 1 }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(big ? 24 : 16)
        .frame(width: style == "marquee" ? CGFloat(264) : width, alignment: .leading)
        .frame(maxHeight: .infinity, alignment: .top)
        .box(own ?? look.surface, radius: look.radius + 6, line: own == nil ? look.border : nil, width: 1)
        .accessibilityElement(children: .combine)
    }
}
#endif
