#if canImport(UIKit)
import SwiftUI
import UIKit

enum BlockSlot { case header, body, footer }

/// One element of a screen, in its place.
struct BlockView: View {
    let block: KopeesValue
    let slot: BlockSlot
    let context: FlowContext
    @Environment(\.interactions) private var player
    @Environment(\.tapped) private var tapped

    /// A button starts its interaction itself, instead of its own action.
    private var tap: (() -> Void)? {
        guard !["button", "icon"].contains(block.text("type")), let interaction = player?.forTap(on: block.text("id") ?? "") else { return nil }
        return { tapped(interaction) }
    }

    private var hold: (() -> Void)? {
        player?.forHold(on: block.text("id") ?? "").map { interaction in { tapped(interaction) } }
    }

    var body: some View {
        let layout = block["layout"]
        let hug = slot == .header || layout?.text("widthMode") == "hug"
        let fixed = slot != .header && layout?.text("widthMode") == "fixed" ? layout?.num("widthPx").map { CGFloat($0) } : nil

        BlockContent(block: block, slot: slot, context: context)
            .elementMotion(layout?["animation"])
            .modifier(Tappable(action: tap, hold: hold))
            .allowsHitTesting(!(player?.letsTapsThrough(block) ?? false))
            .moved(by: "block:\(block.text("id") ?? "")")
            .environment(\.fillsWidth, !hug)
            .padding(.horizontal, layout?.num("paddingX") ?? 0)
            .padding(.vertical, layout?.num("paddingY") ?? 0)
            .frame(width: fixed)
            .modifier(Faded(opacity: (layout?.num("opacity") ?? 100) / 100))
            .offset(x: layout?.num("offsetX") ?? 0, y: layout?.num("offsetY") ?? 0)
            .frame(maxWidth: slot == .header ? nil : .infinity, alignment: Alignment(side: layout?.text("horizontalAlign") ?? "center"))
            .zIndex(Shapes.layer(of: block))
    }
}

/// Fades as one picture, so what lies on a card isn't faded twice.
private struct Faded: ViewModifier {
    let opacity: Double
    func body(content: Content) -> some View {
        if opacity < 1 { content.compositingGroup().opacity(opacity) } else { content }
    }
}

private struct BlockContent: View {
    let block: KopeesValue
    let slot: BlockSlot
    let context: FlowContext
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.interactions) private var player
    @Environment(\.tapped) private var tapped
    @Environment(\.flowFonts) private var fonts

    private var theme: FlowTheme { context.theme }
    private var layout: KopeesValue? { block["layout"] }
    private var ink: RGBA? { context.ink }
    private var surface: RGBA { context.color(layout, "backgroundColor") ?? theme.surface }
    private var border: RGBA { context.color(layout, "borderColor") ?? theme.border }
    /// Text on a card, and text on the screen itself.
    private var cardText: RGBA { context.color(layout, "textColor") ?? theme.textPrimary }
    private var openText: RGBA { context.color(layout, "textColor") ?? ink ?? theme.textPrimary }
    private var openMuted: RGBA { ink.map(\.softer) ?? theme.textSecondary }
    private var accent: RGBA { context.color(layout, "accentColor") ?? theme.accent }
    /// The theme's accent may not show on a screen with its own color.
    private var mark: RGBA { context.color(layout, "accentColor") ?? ink ?? theme.accent }
    private var track: RGBA { ink.map(\.faint) ?? surface }
    private var radius: Double { layout?.num("cornerRadius") ?? theme.radius }
    private var look: CardLook { CardLook(context: context, surface: surface, border: border, text: cardText, radius: radius) }
    private var key: String { block.text("answerKey") ?? block.text("id") ?? "" }

    private func t(_ text: String?) -> String { context.copy.fill(text ?? "") }
    private func own(_ key: String) -> RGBA? { context.color(block, key) }

    var body: some View {
        switch block.text("type") {
        case "heading": heading
        case "subtext":
            let size = block.num("fontSize") ?? 15
            FlowText(t(block.text("text")), size: size, weight: block.text("fontWeight") ?? "400", color: own("textColor") ?? context.color(layout, "textColor") ?? openMuted)
                .styled(block["textStyle"]).aligned(block.text("align")).line((size * (block.num("lineHeight") ?? 1.48)).rounded())
                .stretch(Alignment(side: block.text("align")))
        case "badge":
            Badge(text: t(block.text("text")), color: own("textColor") ?? accent, fill: own("bgColor") ?? surface, line: own("borderColor") ?? border, style: block["textStyle"])
                .stretch(Alignment(side: block.text("align") ?? "center"))
        case "media": media
        case "icon": icon
        case "switch": toggle
        case "button": button
        case "spacer":
            if let shape = block["shape"] {
                ShapeView(shape: shape, theme: theme)
                    .frame(maxWidth: slot == .header ? nil : .infinity, alignment: Alignment(side: layout?.text("horizontalAlign") ?? "center"))
            } else {
                Rectangle().fill((own("dividerColor") ?? border).color)
                    .frame(height: 1).opacity(block.flag("showDivider") ? 1 : 0)
                    .stretch().frame(height: block.num("heightPx") ?? 16).accessibilityHidden(true)
            }
        case "hero": hero
        case "quiz_single", "quiz_multi": quiz
        case "text_input": input
        case "social_proof": reviews
        case "loader": LoaderView(block: block, context: context, look: look, openText: openText, openMuted: openMuted, accent: accent, mark: mark, track: track)
        case "permission": permission
        case "feature_list": features
        case "media_showcase":
            VStack(spacing: 14) {
                if let media = block["media"] { MediaView(media: media, context: context) }
                if let badge = filled("captionBadge") { Badge(text: badge, color: accent, fill: surface, line: border) }
                title(block.text("title"), align: "center")
                subtitle(block.text("description"), align: "center")
            }
            .stretch(.center)
        case "comparison": comparison
        case "paywall_handoff": timeline
        case "custom":
            if let screen = context.options.customScreens[block.text("componentName") ?? ""] {
                let actions = context.actions
                screen(KopeesCustomScreen(
                    answers: context.copy.answers, props: block["props"]?.object ?? [:],
                    next: { actions.next(false) }, setAnswer: { actions.answer($0, $1, .choice) }
                ))
            }
        default: EmptyView()
        }
    }

    /// A text of the block, unless it's empty.
    private func filled(_ key: String) -> String? {
        let text = t(block.text(key))
        return text.isEmpty ? nil : text
    }

    @ViewBuilder private func title(_ text: String?, align: String? = nil) -> some View {
        if let text, !text.isEmpty {
            FlowText(t(text), size: 28, weight: "700", color: openText).line(34).font(theme.font).aligned(align)
                .with { $0.isHeading = true }.stretch(align == nil ? .leading : Alignment(side: align))
        }
    }

    @ViewBuilder private func subtitle(_ text: String?, align: String? = nil) -> some View {
        if let text, !text.isEmpty {
            FlowText(t(text), size: 16, color: openMuted).line(23).aligned(align).stretch(align == nil ? .leading : Alignment(side: align))
        }
    }

    private var heading: some View {
        let size = block.num("displaySize") ?? block.num("fontSize") ?? 28
        let highlight = block.text("highlight").map { ($0, own("highlightColor") ?? theme.accent) }
        return FlowText(t(block.text("text")), size: size, weight: block.text("fontWeight") ?? "700", color: own("textColor") ?? openText)
            .aligned(block.text("align")).line((size * (block.num("lineHeight") ?? 1.2)).rounded()).font(theme.font)
            .with { ($0.mark, $0.isHeading) = (highlight, true) }.styled(block["textStyle"])
            .stretch(Alignment(side: block.text("align")))
    }

    private var media: some View {
        let sticker = block.text("sticker").flatMap { Drawings.kind(of: $0) == .none ? nil : $0 }
        return PhoneFrame(on: block.text("frame") == "phone") {
            if let sticker {
                StickerView(sticker: sticker, size: block.num("stickerSize") ?? 200, theme: theme)
            } else if let media = block["media"] {
                MediaView(media: media, context: context)
            }
        }
        .stretch(Alignment(side: block.text("align")))
        // A picture wider than the screen runs over its edges. Without this it would widen the column, and push the other blocks aside.
        .frame(minWidth: 0, alignment: Alignment(side: block.text("align")))
        .padding(.horizontal, block.flag("fullBleed") ? -FlowContext.side : 0)
    }

    private var hero: some View {
        let align = block.text("align") ?? "center"
        return VStack(alignment: Alignment(side: align).horizontal, spacing: 14) {
            if let badge = filled("badge") { Badge(text: badge, color: accent, fill: surface, line: border) }
            picture
            title(block.text("title"), align: align)
            subtitle(block.text("subtitle"), align: align)
        }
        .stretch(Alignment(side: align))
    }

    /// The block's picture, or its emoji.
    @ViewBuilder private var picture: some View {
        if let media = block["media"] {
            MediaView(media: media, context: context)
        } else if let emoji = block.text("emoji"), !emoji.isEmpty {
            FlowText(emoji, size: 48, color: openText).accessibilityHidden(true)
        }
    }

    // MARK: Buttons and switches

    private func act() {
        if let interaction = player?.forTap(on: block.text("id") ?? "") { return tapped(interaction) }
        let actions = context.actions
        switch block.text("action") {
        case "none": break
        case "back": actions.back()
        case "complete": actions.complete()
        case "permission": actions.ask(block.text("permissionType") ?? "push")
        case "toggle_theme": actions.setMode(context.mode == .dark ? .light : .dark)
        case "set_light_mode": actions.setMode(.light)
        case "set_dark_mode": actions.setMode(.dark)
        case "open_url": if let url = block.text("url") { actions.open(url) }
        case "skip": actions.next(true)
        default: actions.next(false)
        }
    }

    private var icon: some View {
        let variant = block.text("variant")
        let size = block.num("containerSize") ?? 44
        let color = own("iconColor") ?? (variant == "filled" ? theme.primaryText : cardText)
        let fill = own("bgColor") ?? (variant == "filled" ? theme.primary : variant == "tinted" ? surface : .clear)
        let corners = block.text("shape") == "circle" ? size / 2 : block.text("shape") == "rounded" ? (size * 0.28).rounded() : 4
        let label = block.flag("showLabel") ? filled("label") : nil
        return Button(action: act) {
            HStack(spacing: 6) {
                IconView(url: block.text("iconUrl"), glyph: Glyph.of(block.text("icon"), context.mode), size: block.num("size") ?? 20, color: color)
                if let label { FlowText(label, size: 13, weight: "600", color: color) }
            }
            .padding(.horizontal, label == nil ? 0 : 12)
            .frame(minWidth: size, minHeight: size, maxHeight: size)
            .box(fill, radius: corners, line: variant == "outline" || variant == "tinted" ? own("borderColor") ?? border : nil, width: 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(filled("label") ?? (block.text("icon") ?? "").replacingOccurrences(of: "_", with: " "))
        .stretch(slot == .header ? .center : Alignment(side: block.text("align") ?? "center"))
    }

    private var button: some View {
        let variant = block.text("variant") ?? "primary"
        let small = block.text("size") == "sm" || slot == .header
        let height = layout?.num("heightPx") ?? (small ? 34 : block.text("size") == "lg" ? 54 : 48)
        let fill = own("bgColor") ?? (variant == "primary" ? theme.primary : variant == "secondary" ? surface : .clear)
        let color = own("textColor") ?? (variant == "primary" ? theme.primaryText : variant == "secondary" ? cardText : theme.textSecondary)
        return Button(action: act) {
            HStack(spacing: 6) {
                IconView(url: block.text("iconUrl"), glyph: block.text("icon").map { Glyph.of($0, context.mode) }, size: small ? 13 : 16, color: color).accessibilityHidden(true)
                FlowText(t(block.text("label")), size: small ? 13 : 16, weight: "700", color: color).font(theme.buttonFont).styled(block["textStyle"])
            }
            .padding(.horizontal, small ? 12 : 18)
            .stretch(.center)
            .frame(height: height)
            .box(fill, radius: min(height / 2, layout?.num("cornerRadius") ?? (small ? height / 2 : theme.radius)), line: variant == "secondary" ? own("borderColor") ?? border : nil, width: 1)
            .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(t(block.text("label")))
    }

    private var toggle: some View {
        let action = block.text("action")
        let on = action == "toggle_theme" ? context.mode == .dark : context.copy.answers[key]?.bool ?? block.flag("defaultChecked")
        let color = own("textColor") ?? cardText
        let label = t(block.text("label"))
        let control = SwitchView(
            isOn: on, label: label, onColor: own("activeTrackColor") ?? theme.primary, offColor: own("inactiveTrackColor") ?? border, thumb: own("thumbColor") ?? RGBA(hex: "#FFFFFF")
        ) { on in
            if action == "toggle_theme" { return context.actions.setMode(on ? .dark : .light) }
            context.actions.answer(key, .bool(on), .choice)
            if action == "permission", on { context.actions.ask(block.text("permissionType") ?? "push") }
        }
        .fixedSize()
        return Group {
            if block.flag("compact") || slot == .header {
                HStack(spacing: 6) {
                    FlowText(label, size: 12, weight: "600", color: color).accessibilityHidden(true)
                    control
                }
                .padding(.horizontal, 10).padding(.vertical, 4)
                .background(Capsule(style: .circular).fill((own("bgColor") ?? surface).color))
                .overlay(Capsule(style: .circular).strokeBorder(border.color, lineWidth: 1))
            } else {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        FlowText(label, size: 16, weight: "600", color: color).accessibilityHidden(true)
                        if let text = filled("subtitle") { FlowText(text, size: 13, color: theme.textSecondary) }
                    }
                    .stretch()
                    control
                }
                .optionCard(own("bgColor") ?? surface, radius: radius, line: border)
            }
        }
    }

    // MARK: Questions

    private var quiz: some View {
        let several = block.text("type") == "quiz_multi"
        let answer = context.copy.answers[key]
        let picked = Set(several ? answer?.strings ?? [] : [answer?.string].compactMap { $0 })
        let display = block.text("display") ?? "list"
        return VStack(alignment: .leading, spacing: 10) {
            title(block.text("question"))
            subtitle(block.text("subtitle"))
            let options = ForEach(Array(block.list("options").enumerated()), id: \.offset) { _, option in
                let id = option.text("id") ?? ""
                let words = [t(option.text("label")), t(option.text("subtitle"))].filter { !$0.isEmpty }.joined(separator: ", ")
                Button {
                    pick(id, several, answer)
                } label: {
                    if display == "list" { row(option, picked.contains(id), several) } else { tile(option, picked.contains(id), chip: display == "chips") }
                }
                .buttonStyle(PressStyle(scale: display == "list" ? 1 : 0.95))
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(words)
                .accessibilityAddTraits(picked.contains(id) ? [.isButton, .isSelected] : .isButton)
                .accessibilityAction { pick(id, several, answer) }
            }
            if display == "list" {
                VStack(spacing: 10) { options }
            } else {
                Rows(style: display == "chips" ? .fitting : .pairs(wideFirst: false, sameHeight: false), gap: 10) { options }
            }
        }
    }

    private func pick(_ id: String, _ several: Bool, _ answer: KopeesValue?) {
        guard several else {
            context.actions.answer(key, .string(id), .choice)
            if block.flag("autoAdvance") { context.actions.next(false) }
            return
        }
        // In the order they were picked, like the other SDKs.
        let before = answer?.array ?? []
        let after = before.contains(.string(id)) ? before.filter { $0 != .string(id) } : before + [.string(id)]
        context.actions.answer(key, .array(after), .choice)
    }

    private func row(_ option: KopeesValue, _ picked: Bool, _ several: Bool) -> some View {
        HStack(spacing: 12) {
            if let sticker = option.text("sticker") {
                StickerView(sticker: sticker, size: 36, theme: theme)
            } else if let emoji = option.text("emoji"), !emoji.isEmpty {
                FlowText(emoji, size: 22, color: cardText)
            }
            words(option.text("label"), option.text("subtitle"))
            if several { FlowText(picked ? "✓" : "○", size: 14, color: picked ? accent : theme.textSecondary) }
        }
        .optionCard(picked ? theme.surfaceActive : surface, radius: radius, line: picked ? theme.primary : border)
        .contentShape(Rectangle())
    }

    private func words(_ label: String?, _ subtitle: String?) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            FlowText(t(label), size: 16, weight: "600", color: cardText)
            if let subtitle, !subtitle.isEmpty { FlowText(t(subtitle), size: 13, color: theme.textSecondary) }
        }
        .stretch()
    }

    /// A quiz option as a tile with a big picture, or as a small pill.
    @ViewBuilder private func tile(_ option: KopeesValue, _ picked: Bool, chip: Bool) -> some View {
        let art = option.text("sticker") ?? option.text("emoji")
        let label = FlowText(t(option.text("label")), size: 16, weight: "600", color: cardText)
        let fill = picked ? theme.surfaceActive : surface, line = picked ? theme.primary : border
        if chip {
            HStack(spacing: 8) {
                if let art { StickerView(sticker: art, size: 24, theme: theme) }
                label
            }
            .padding(.vertical, 14).padding(.horizontal, 18)
            .background(Capsule(style: .circular).fill(fill.color))
            .overlay(Capsule(style: .circular).strokeBorder(line.color, lineWidth: 2))
            .contentShape(Capsule(style: .circular))
        } else {
            VStack(spacing: 12) {
                if let art { StickerView(sticker: art, size: 92, theme: theme, outline: option.text("sticker") != nil && !Drawings.isCutout(art)) }
                VStack(spacing: 8) {
                    label.aligned("center")
                    if let subtitle = option.text("subtitle"), !subtitle.isEmpty {
                        FlowText(t(subtitle), size: 13, color: theme.textSecondary).aligned("center")
                    }
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 176)
            .box(fill, radius: radius + 4, line: line, width: 2)
            .overlay(alignment: .topTrailing) {
                if picked {
                    FlowText("✓", size: 13, weight: "800", color: theme.primaryText).with { $0.grows = false }
                        .frame(width: 24, height: 24).background(Circle().fill(theme.primary.color)).padding(10)
                }
            }
            .contentShape(Rectangle())
        }
    }

    private var input: some View {
        let label = filled("label") ?? block.text("placeholder") ?? ""
        let answer = context.copy.answers[key]
        return VStack(alignment: .leading, spacing: 10) {
            title(block.text("label"))
            subtitle(block.text("subtitle"))
            if let picker = block["picker"] {
                NumberPickerView(
                    picker: NumberPicker(picker), answer: answer, theme: theme, label: label,
                    colors: PickerColors(text: openText, muted: openMuted, accent: mark, track: track),
                    onMove: { context.actions.answer(key, .number($0), .moving) }, onSettle: { context.actions.answer(key, .number($0), .choice) }
                )
            } else {
                TextField(
                    "", text: Binding(get: { answer?.string ?? "" }, set: { if $0 != answer?.string ?? "" { context.actions.answer(key, .string($0), .typed) } }),
                    prompt: Text(block.text("placeholder") ?? "").foregroundColor(theme.textSecondary.color)
                )
                .font(Font(fonts.uiFont(nil, size: 16 * typeSize.factor, weight: "400").font))
                .foregroundColor(cardText.color)
                .submitLabel(.done)
                .padding(.horizontal, 17.5).padding(.vertical, 15.5)
                .box(surface, radius: radius, line: border, width: 1.5)
                .accessibilityLabel(label)
            }
        }
    }

    // MARK: Lists

    @ViewBuilder private var reviews: some View {
        let rating = block.num("rating") ?? 5
        let stars = String(repeating: "★", count: Int(rating.jsRounded))
        let number = String(format: "%.1f", rating)
        let count = block.text("ratingCountLabel") ?? ""
        let items = block.list("testimonials")
        if let style = CardSet<ReviewCard>.Style(rawValue: block.text("display") ?? "list") {
            VStack(spacing: 18) {
                VStack(spacing: 2) {
                    FlowText(number, size: 68, weight: "800", color: openText).line(76).font(theme.font)
                    FlowText(stars, size: 22, color: mark).with { $0.spacing = 3 }
                    FlowText(count, size: 14, weight: "600", color: openMuted).aligned("center").padding(.top, 4)
                }
                .frame(maxWidth: .infinity)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("\(number) of 5 stars, \(count)")
                title(block.text("headline"), align: "center")
                CardSet(items: items, style: style, width: context.width, dots: openText) { item, index, width, style in
                    ReviewCard(item: item, index: index, width: width, style: style.rawValue, look: look, stars: accent)
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 12) {
                FlowText("\(stars) \(number) · \(count)", size: 14, weight: "700", color: accent)
                    .accessibilityElement(children: .ignore).accessibilityLabel("\(number) of 5 stars, \(count)")
                title(block.text("headline"))
                ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                    VStack(alignment: .leading, spacing: 8) {
                        FlowText("“\(t(item.text("quote")))”", size: 15, color: cardText).line(22)
                        FlowText("— \([item.text("author"), item.text("role")].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", "))", size: 13, weight: "500", color: theme.textSecondary)
                    }
                    .stretch().padding(17).box(surface, radius: radius, line: border, width: 1)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private var features: some View {
        let items = block.list("items")
        return VStack(alignment: .leading, spacing: 12) {
            title(block.text("headline"))
            subtitle(block.text("subtitle"))
            if let style = CardSet<FeatureCard>.Style(rawValue: block.text("display") ?? "list") {
                CardSet(items: items, style: style, width: context.width, dots: openText) { item, index, width, style in
                    FeatureCard(item: item, width: width, style: style.rawValue, wide: style == .grid && items.count % 2 == 1 && index == 0, look: look)
                }
            } else {
                VStack(spacing: 10) {
                    ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                        HStack(spacing: 12) {
                            if let sticker = item.text("sticker") {
                                StickerView(sticker: sticker, size: 44, theme: theme)
                            } else {
                                FlowText(item.text("icon") ?? "", size: 20, color: accent).accessibilityHidden(true)
                            }
                            words(item.text("title"), item.text("description"))
                        }
                        .optionCard(surface, radius: radius, line: border)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
        }
    }

    private var comparison: some View {
        VStack(alignment: .leading, spacing: 12) {
            title(block.text("headline"))
            VStack(spacing: 8) {
                ForEach(Array(block.list("rows").enumerated()), id: \.offset) { _, row in
                    VStack(alignment: .leading, spacing: 12) {
                        FlowText(t(row.text("metric")), size: 16, weight: "600", color: cardText)
                        HStack {
                            FlowText("\(block.text("beforeLabel") ?? ""): \(row.text("before") ?? "")", size: 13, color: theme.textSecondary)
                            Spacer(minLength: 8)
                            FlowText("\(block.text("afterLabel") ?? ""): \(row.text("after") ?? "")", size: 13, weight: "700", color: accent)
                        }
                    }
                    .stretch().padding(17).box(surface, radius: radius, line: border, width: 1)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    /// Only in older flows: Studio doesn't offer it any more.
    private var timeline: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let badge = filled("badge") { Badge(text: badge, color: accent, fill: surface, line: border) }
            title(block.text("headline"))
            VStack(spacing: 10) {
                ForEach(Array(block.list("timeline").enumerated()), id: \.offset) { _, step in
                    HStack(spacing: 12) {
                        FlowText(step.text("day") ?? "", size: 12, weight: "700", color: accent)
                            .padding(.horizontal, 10).padding(.vertical, 6).box(theme.surfaceActive, radius: 8)
                        words(step.text("title"), step.text("subtitle"))
                    }
                    .optionCard(surface, radius: radius, line: border)
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private var permission: some View {
        VStack(spacing: 12) {
            picture
            title(block.text("title"), align: "center")
            subtitle(block.text("description"), align: "center")
            Button { context.actions.ask(block.text("permissionType") ?? "push") } label: {
                FlowText(t(block.text("allowLabel")), size: 16, weight: "700", color: context.color(layout, "textColor") ?? theme.primaryText).font(theme.buttonFont)
                    .stretch(.center).frame(height: 52)
                    .box(context.color(layout, "backgroundColor") ?? theme.primary, radius: min(26, theme.radius))
                    .contentShape(Rectangle())
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(t(block.text("allowLabel")))
            Button { context.actions.next(true) } label: {
                FlowText(t(block.text("skipLabel")), size: 15, color: openMuted).padding(.vertical, 8).roomyTap()
            }
            .buttonStyle(PressStyle())
            .accessibilityLabel(t(block.text("skipLabel")))
        }
        .stretch(.center)
    }
}

// MARK: - Small parts

extension RGBA {
    static let clear = RGBA(red: 0, green: 0, blue: 0, alpha: 0)
    /// Colors with their own see-through part stay as they are.
    var softer: RGBA { alpha < 1 ? self : opacity(214 / 255) }
    var faint: RGBA { alpha < 1 ? self : opacity(51 / 255) }
}

private extension View {
    func optionCard(_ fill: RGBA, radius: Double, line: RGBA) -> some View {
        stretch().padding(17.5).box(fill, radius: radius, line: line, width: 1.5)
    }
}

struct PressStyle: ButtonStyle {
    var scale = 1.0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? scale : 1)
            .opacity(configuration.isPressed ? 0.88 : 1)
            .animation(.interpolatingSpring(stiffness: 260, damping: 18), value: configuration.isPressed)
    }
}

private struct Badge: View {
    let text: String
    let color, fill, line: RGBA
    var style: KopeesValue?

    var body: some View {
        FlowText(text, size: 11, weight: "700", color: color).with { $0.spacing = 0.8 }.styled(style)
            .padding(.horizontal, 13).padding(.vertical, 7)
            .background(Capsule(style: .circular).fill(fill.color))
            .overlay(Capsule(style: .circular).strokeBorder(line.color, lineWidth: 1))
    }
}

/// A drawn phone around a picture.
private struct PhoneFrame<Content: View>: View {
    let on: Bool
    @ViewBuilder let content: Content

    var body: some View {
        if on {
            content
                .frame(minWidth: 200, minHeight: 390)
                .background(Color.white)
                .clipShape(RoundedRectangle(cornerRadius: 30, style: .circular))
                .padding(9.5)
                .box(RGBA(hex: "#15161A"), radius: 38, line: RGBA(hex: "#3A3C44"), width: 1.5)
                .overlay(alignment: .top) { Capsule(style: .circular).fill(RGBA(hex: "#15161A").color).frame(width: 62, height: 18).padding(.top, 19.5) }
        } else {
            content
        }
    }
}

private enum Glyph {
    private static let all = [
        "sun": "☀", "moon": "☾", "arrow_right": "→", "arrow_left": "←", "chevron_right": "›", "chevron_left": "‹", "close": "✕", "check": "✓",
        "skip_forward": "⏭", "bell": "🔔", "sparkles": "✦", "star": "★", "heart": "♥", "shield": "🛡", "lock": "🔒", "settings": "⚙", "info": "ⓘ",
        "help": "?", "user": "👤", "home": "⌂", "bolt": "⚡", "flame": "🔥", "globe": "🌐", "eye": "◉", "share": "↗",
    ]

    static func of(_ name: String?, _ mode: KopeesColorMode) -> String {
        name == "theme_auto" ? (mode == .dark ? "☀" : "☾") : all[name ?? ""] ?? "✦"
    }
}

/// The phone's own switch, with a flow's colors.
private struct SwitchView: UIViewRepresentable {
    let isOn: Bool
    let label: String
    let onColor, offColor, thumb: RGBA
    let onChange: (Bool) -> Void

    final class Target: NSObject {
        var onChange: (Bool) -> Void = { _ in }
        @objc func changed(_ sender: UISwitch) { onChange(sender.isOn) }
    }

    func makeCoordinator() -> Target { Target() }

    func makeUIView(context: Context) -> UISwitch {
        let view = UISwitch()
        view.addTarget(context.coordinator, action: #selector(Target.changed), for: .valueChanged)
        return view
    }

    func updateUIView(_ view: UISwitch, context: Context) {
        context.coordinator.onChange = onChange
        view.accessibilityLabel = label
        view.onTintColor = onColor.uiColor
        view.thumbTintColor = thumb.uiColor
        view.backgroundColor = offColor.uiColor
        view.layer.cornerRadius = view.intrinsicContentSize.height / 2
        if view.isOn != isOn { view.setOn(isOn, animated: !context.transaction.disablesAnimations) }
    }
}

/// Steps that are ticked off one by one, or a number that counts to 100.
private struct LoaderView: View {
    let block: KopeesValue
    let context: FlowContext
    let look: CardLook
    let openText, openMuted, accent, mark, track: RGBA
    @State private var done = 0
    @State private var percent = 0

    var body: some View {
        let theme = context.theme
        let steps = block.list("steps").compactMap(\.string)
        let title = context.copy.fill(block.text("title") ?? "")
        let heading = FlowText(title, size: 28, weight: "700", color: openText).line(34).font(theme.font).aligned("center")
            .with { $0.isHeading = true }.stretch(.center)
        Group {
            if block.text("display") == "percent" {
                VStack(spacing: 18) {
                    FlowText("\(percent)%", size: 104, weight: "800", color: openText).line(116).font(theme.font)
                        .with { ($0.evenNumbers, $0.grows, $0.lines) = (true, false, 1) }
                    Capsule(style: .circular).fill(track.color).frame(height: 14).overlay {
                        GeometryReader { place in
                            RoundedRectangle(cornerRadius: 7, style: .circular).fill(mark.color).frame(width: place.size.width * Double(percent) / 100)
                        }
                        .clipShape(Capsule(style: .circular))
                    }
                    .accessibilityHidden(true)
                    if !title.isEmpty { heading }
                    FlowText(context.copy.fill(steps.isEmpty ? "" : steps[min(done, steps.count - 1)]), size: 16, color: openMuted).line(23).aligned("center").stretch(.center)
                }
            } else {
                VStack(spacing: 14) {
                    if !title.isEmpty { heading }
                    VStack(spacing: 10) {
                        ForEach(Array(steps.enumerated()), id: \.offset) { index, step in
                            HStack(spacing: 12) {
                                FlowText(index < done ? "✓" : "•", size: 14, color: index < done ? accent : theme.textSecondary).accessibilityHidden(true)
                                FlowText(context.copy.fill(step), size: 16, weight: "600", color: look.text).stretch()
                            }
                            .optionCard(look.surface, radius: theme.radius, line: index < done ? theme.primary : look.border)
                        }
                    }
                }
            }
        }
        .task(id: block.text("id")) { await run(steps.count) }
    }

    private func run(_ steps: Int) async {
        let total = (block.num("durationMs") ?? 3200) / 1000
        let step = max(0.4, total / Double(max(1, steps)))
        let started = Date()
        while !Task.isCancelled {
            let passed = Date().timeIntervalSince(started)
            done = min(steps, Int(passed / step))
            // Slows down near the end, like something that's really being worked out.
            percent = Int(((1 - pow(1 - min(1, passed / (total * 0.94)), 1.7)) * 100).rounded())
            if passed >= total { break }
            try? await Task.sleep(nanoseconds: UInt64(min(0.05, max(0.001, total - passed)) * 1_000_000_000))
        }
        if !Task.isCancelled, block.flag("autoAdvance") { context.actions.next(false) }
    }
}
#endif
