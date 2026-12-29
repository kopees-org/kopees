#if canImport(UIKit)
import SwiftUI
import UIKit

/// A permission a flow can ask for. Your app shows the system's question.
public enum KopeesPermission: String, Sendable {
    case push, att, location
}

/// An animation for your Lottie player to show.
public struct KopeesLottie {
    /// Where to load it from, or nil when it's in the app.
    public let url: URL?
    /// Its name in the app.
    public let asset: String?
    public let loop: Bool
    public let speed: Double
    public let height: Double
}

/// What a screen of your own gets from the flow it's in.
@MainActor
public struct KopeesCustomScreen {
    public let answers: [String: KopeesValue]
    /// What was filled in for it in Studio.
    public let props: [String: KopeesValue]
    /// Goes to the next screen.
    public let next: () -> Void
    /// Saves an answer. It's also sent to analytics, so don't pass anything private.
    public let setAnswer: (String, KopeesValue) -> Void
}

/// Everything about onboarding that isn't in the flow. All of it is optional.
public struct KopeesOptions {
    /// Always light or dark. Nil follows the phone.
    public var colorMode: KopeesColorMode?
    /// What you know about the person, for copy like `{{attr.plan}}` and for rules. Stays on the phone.
    public var attributes: [String: KopeesValue] = [:]
    /// Small vibrations when something is picked.
    public var haptics = true
    /// Sounds that a flow plays. Silent mode silences them.
    public var sounds = true
    /// Shows the system's question and returns whether the person said yes. Without it, the answer is no.
    public var requestPermission: ((KopeesPermission) async -> Bool)?
    /// A picture in the app, by the name used in the flow. Your asset catalog by default.
    public var image: (String) -> UIImage? = { UIImage(named: $0) }
    /// Draws Lottie animations with the player your app uses. Without it, people see their still picture, if there is one.
    public var lottie: ((KopeesLottie) -> AnyView)?
    /// Screens of your own, by the name used in the flow.
    public var customScreens: [String: (KopeesCustomScreen) -> AnyView] = [:]
    /// Shown while the flow loads, for the time limit at most. Nothing by default.
    public var loading: (() -> AnyView)?
    /// Your Next.js site, to resize pictures that ask for it.
    public var nextImageBaseURL: String?
    /// Adds a close button, and is called when it's tapped.
    public var onDismiss: (() -> Void)?
    public var onColorModeChange: ((KopeesColorMode) -> Void)?
    /// Called for each screen shown, for your own performance monitoring.
    public var onScreenTiming: ((KopeesScreenTiming) -> Void)?

    public init() {}
}

/// Shows the onboarding flow of a placement.
///
/// ```swift
/// KopeesOnboarding(placement: "onboarding", userId: user.id, fallback: offlineFlow) { result in
///     save(result.answers)
/// }
/// ```
public struct KopeesOnboarding: View {
    private let placement: String
    private let fallback: KopeesFlow
    private let options: KopeesOptions
    private let onComplete: (KopeesResult) -> Void

    @StateObject private var run: FlowRun
    @State private var chosenMode: KopeesColorMode?
    @State private var isAsking = false
    @Environment(\.colorScheme) private var phoneMode
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.openURL) private var openURL

    /// - Parameters:
    ///   - userId: The same for a person every time, so they keep the same flow in an A/B test.
    ///   - fallback: The flow in your app, for when the phone is offline and has no saved one.
    ///   - onComplete: Called once, when the person reaches the end.
    public init(
        placement: String, userId: String, fallback: KopeesFlow, configuration: KopeesConfiguration = KopeesConfiguration(),
        options: KopeesOptions = KopeesOptions(), onComplete: @escaping (KopeesResult) -> Void
    ) {
        self.placement = placement
        self.fallback = fallback
        self.options = options
        self.onComplete = onComplete
        _run = StateObject(wrappedValue: FlowRun(client: KopeesClient(userId: userId, configuration: configuration)))
    }

    private var mode: KopeesColorMode { chosenMode ?? options.colorMode ?? (phoneMode == .light ? .light : .dark) }

    public var body: some View {
        Group {
            if let flow = run.flow, let session = run.session, let screen = flow.screen(session.screenId) {
                let theme = FlowTheme(ColorModes.theme(of: flow.json, mode))
                let actions = actions(on: session.screenId)
                GeometryReader { place in
                    ScreenView(
                        screen: ColorModes.resolve(screen: screen, mode), session: session, progress: FlowEngine.progress(flow, session),
                        visit: run.visit, onDismiss: dismiss, size: CGSize(width: place.size.width, height: place.size.height + place.safeAreaInsets.top + place.safeAreaInsets.bottom),
                        context: FlowContext(
                            theme: theme, mode: mode, ink: nil, copy: FlowCopy(answers: Calculations.withResults(flow, session.answers, flow.screen(session.screenId)), attributes: session.attributes, labels: run.labels),
                            options: options, screenId: session.screenId, width: place.size.width, actions: actions
                        )
                    )
                }
                .environment(\.flowFonts, FlowFonts(loaded: run.fonts, body: theme.bodyFont))
                .task(id: "\(run.visit) \(mode)") {
                    for address in FlowImages.upcoming(flow, after: session.screenId, mode, base: options.nextImageBaseURL) {
                        Task { await ImageStore.shared.load(address) }
                    }
                }
            } else if let loading = options.loading {
                loading()
            } else {
                Color.clear
            }
        }
        .task {
            run.onComplete = onComplete
            run.onTiming = { options.onScreenTiming?($0) }
            await run.load(placement: placement, fallback: fallback, attributes: options.attributes)
        }
        .onChange(of: scenePhase) { if $0 != .active { run.client.flush() } }
        .onDisappear { run.client.flush() }
        .modifier(StatusBarMode(mode: run.flow == nil ? nil : mode))
        .environment(\.appeared) { run.screenAppeared() }
    }

    private func vibrate(strongly: Bool = false) {
        guard options.haptics else { return }
        if strongly { UIImpactFeedbackGenerator(style: .light).impactOccurred() } else { UISelectionFeedbackGenerator().selectionChanged() }
    }

    private var dismiss: (() -> Void)? {
        options.onDismiss.map { close in
            {
                run.dismissed()
                close()
            }
        }
    }

    private func actions(on screenId: String) -> FlowActions {
        FlowActions(
            answer: { key, value, input in
                if input != .typed { vibrate() }
                run.answer(key, value, input)
            },
            next: { skipping in
                vibrate(strongly: true)
                run.next(from: screenId, skipping: skipping)
            },
            back: {
                vibrate()
                run.back(from: screenId)
            },
            complete: { run.completeNow() },
            show: { target in run.open(target, from: screenId) },
            ask: { type in
                // A second tap while the system's question is up must not skip a screen.
                guard !isAsking else { return }
                isAsking = true
                Task {
                    var granted = false
                    if let permission = KopeesPermission(rawValue: type), let ask = options.requestPermission { granted = await ask(permission) }
                    isAsking = false
                    run.permissionAnswered(type, granted: granted, from: screenId)
                }
            },
            setMode: { mode in
                vibrate()
                chosenMode = mode
                options.onColorModeChange?(mode)
            },
            open: { address in if let url = URL(string: address) { openURL(url) } }
        )
    }
}

private struct TappedKey: EnvironmentKey { static let defaultValue: (Interaction) -> Void = { _ in } }

extension EnvironmentValues {
    /// Starts the interaction of a tapped element.
    var tapped: (Interaction) -> Void {
        get { self[TappedKey.self] }
        set { self[TappedKey.self] = newValue }
    }
}

private struct AppearedKey: EnvironmentKey { static let defaultValue: () -> Void = {} }

extension EnvironmentValues {
    var appeared: () -> Void {
        get { self[AppearedKey.self] }
        set { self[AppearedKey.self] = newValue }
    }
}

/// Makes the keyboard, the text cursor and system colors fit the flow's mode.
private struct StatusBarMode: ViewModifier {
    let mode: KopeesColorMode?
    func body(content: Content) -> some View {
        if let mode { content.environment(\.colorScheme, mode == .dark ? .dark : .light) } else { content }
    }
}

// MARK: - One screen

private struct ScreenView: View {
    let screen: KopeesValue
    let session: FlowSession
    let progress: Double
    let visit: Int
    let onDismiss: (() -> Void)?
    /// The whole phone screen, with the parts behind the bars.
    let size: CGSize
    let base: FlowContext
    @StateObject private var player = InteractionPlayer()
    @State private var sounds = SoundPlayer()
    @StateObject private var motion = PhoneMotion()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.appeared) private var appeared

    init(screen: KopeesValue, session: FlowSession, progress: Double, visit: Int, onDismiss: (() -> Void)?, size: CGSize, context: FlowContext) {
        (self.screen, self.session, self.progress, self.visit, self.onDismiss, self.size) = (screen, session, progress, visit, onDismiss, size)
        base = FlowContext(
            theme: context.theme, mode: context.mode, ink: screen.text("inkColor").map(RGBA.init(hex:)), copy: context.copy,
            options: context.options, screenId: context.screenId, width: context.width, actions: context.actions
        )
    }

    private var theme: FlowTheme { base.theme }
    private var ink: RGBA? { base.ink }

    private func blocks(_ slot: String) -> [KopeesValue] { screen.list("blocks").filter { ($0.text("slot") ?? "body") == slot } }

    var body: some View {
        let footer = blocks("footer")
        let _ = player.sounds = base.options.sounds ? sounds : nil
        let _ = player.prepare(screen, visit: visit, size: size)
        let _ = player.onEnd = ended
        let _ = player.onShake = tapped
        VStack(spacing: 0) {
            topBar
            content
            if !screen.flag("hideCta") || !footer.isEmpty {
                VStack(spacing: 10) {
                    if !screen.flag("hideCta") { cta.id(visit) }
                    ForEach(footer, id: \.blockId) { BlockView(block: $0, slot: .footer, context: base) }
                }
                .padding(.horizontal, FlowContext.side).padding(.top, 10).padding(.bottom, 18)
            }
        }
        .background { behind.ignoresSafeArea() }
        .overlay {
            if let decor = screen["decor"], decor.flag("playful") { stickers(decor).ignoresSafeArea() }
        }
        .overlay { StickerTaps(decor: screen["decor"], player: player, tapped: tapped).ignoresSafeArea() }
        .environment(\.interactions, player)
        .environment(\.phoneMotion, motion)
        .environment(\.tapped, tapped)
        .task(id: visit) { player.open(reduceMotion: reduceMotion) }
        .task(id: Listening(visit: visit, tilts: !reduceMotion && MotionReader.followsTilt(screen))) {
            motion.listen(shake: player.forShake.map { interaction in { player.onShake(interaction) } }, tilts: !reduceMotion && MotionReader.followsTilt(screen))
        }
        .onDisappear {
            sounds.close()
            motion.stop()
        }
        .simultaneousGesture(swipe, including: player.listensToSwipes ? .all : .subviews)
        .onChange(of: Answered(visit: visit, answers: session.answers)) { [before = Answered(visit: visit, answers: session.answers)] now in
            guard now.visit == before.visit, let reaction = player.forAnswer(on: screen, before: before.answers, after: now.answers) else { return }
            player.play(reaction, reduceMotion: reduceMotion)
        }
    }

    // MARK: Interactions

    private var ready: Bool { FlowEngine.isValid(screen, session.answers) }

    private func tapped(_ interaction: Interaction) {
        // Like the main button: a question on the screen still needs its answer.
        if interaction.end == "next", !ready { return }
        if player.play(interaction, reduceMotion: reduceMotion), base.options.haptics { UISelectionFeedbackGenerator().selectionChanged() }
    }

    private struct Listening: Equatable {
        let visit: Int
        let tilts: Bool
    }

    /// The answers on one screen.
    private struct Answered: Equatable {
        let visit: Int
        let answers: [String: KopeesValue]
    }

    private var swipe: some Gesture {
        DragGesture(minimumDistance: 24, coordinateSpace: .global).onEnded { drag in
            if let interaction = player.forSwipe(drag) { tapped(interaction) }
        }
    }

    private func ended(_ interaction: Interaction) {
        switch interaction.end {
        case "next": if ready { base.actions.next(false) }
        case "skip": base.actions.next(true)
        case "back": base.actions.back()
        case "complete": base.actions.complete()
        case "screen": base.actions.show(interaction.screenId ?? "")
        default: break
        }
    }

    // MARK: Behind and in front

    private var behind: some View {
        ZStack {
            FillView(fill: screen["backgroundFill"] ?? theme.fill, base: theme.background)
            if let media = screen["backgroundMedia"] { BackgroundMedia(background: media, options: base.options).id(visit) }
            if let decor = screen["decor"] {
                if decor.text("pattern") ?? "none" != "none" { DecorView(decor: decor, part: .pattern, theme: theme, touched: {}) }
                if !decor.flag("playful") { stickers(decor) }
            }
        }
    }

    private func stickers(_ decor: KopeesValue) -> some View {
        DecorView(decor: decor, part: .stickers, theme: theme) {
            if base.options.haptics { UISelectionFeedbackGenerator().selectionChanged() }
        }
        .id(visit)
    }

    // MARK: Top bar

    private var topBar: some View {
        let header = blocks("header")
        let side = { (block: KopeesValue) in block.text("align") ?? block["layout"]?.text("horizontalAlign") ?? "center" }
        let left = header.filter { side($0) == "left" }, right = header.filter { side($0) == "right" }
        let quiet = ink?.softer ?? theme.textSecondary
        let canGoBack = screen.flag("showBack") && session.history.count > 1

        return HStack(spacing: 10) {
            HStack(spacing: 8) {
                if canGoBack {
                    Button(action: base.actions.back) { backMark(quiet).frame(width: 52, alignment: .leading).roomyTap() }
                        .buttonStyle(PressStyle()).accessibilityLabel("Back")
                } else if left.isEmpty {
                    Color.clear.frame(width: 52, height: 1)
                }
                ForEach(left, id: \.blockId) { BlockView(block: $0, slot: .header, context: base) }
            }
            HStack(spacing: 8) {
                if screen.flag("showProgress") {
                    Capsule(style: .circular).fill((ink?.faint ?? theme.surface).color).frame(height: 6)
                        .overlay {
                            GeometryReader { place in Capsule(style: .circular).fill((ink ?? theme.primary).color).frame(width: place.size.width * progress) }
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("Progress")
                        .accessibilityValue("\(Int((progress * 100).rounded())) percent")
                }
                ForEach(header.filter { side($0) == "center" }, id: \.blockId) { BlockView(block: $0, slot: .header, context: base) }
            }
            .frame(maxWidth: .infinity)
            HStack(spacing: 8) {
                ForEach(right, id: \.blockId) { BlockView(block: $0, slot: .header, context: base) }
                if screen.flag("skipAllowed") {
                    topButton("Skip", "Skip", quiet) { base.actions.next(true) }
                } else if let onDismiss {
                    topButton("✕", "Close", quiet, action: onDismiss)
                } else if right.isEmpty {
                    Color.clear.frame(width: 52, height: 1)
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
    }

    private func topButton(_ text: String, _ label: String, _ color: RGBA, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            FlowText(text, size: 15, weight: "500", color: color).frame(minWidth: 52, alignment: .trailing).roomyTap()
        }
        .buttonStyle(PressStyle())
        .accessibilityLabel(label)
    }

    @ViewBuilder private func backMark(_ quiet: RGBA) -> some View {
        if theme.backStyle == "chevron" || theme.backStyle == "round" {
            let round = theme.backStyle == "round"
            Path { path in path.addLines([CGPoint(x: 7.8, y: 0), CGPoint(x: 0, y: 7.8), CGPoint(x: 7.8, y: 15.6)]) }
                .stroke((ink ?? theme.textPrimary).color, style: StrokeStyle(lineWidth: 2.4, lineCap: .square, lineJoin: .miter))
                .frame(width: 7.8, height: 15.6)
                .padding(.leading, round ? 0 : 3)
                .padding(.trailing, round ? 3 : 0)
                .frame(width: round ? 34 : 24, height: 34, alignment: round ? .center : .leading)
                .background(Circle().fill(round ? (ink?.faint ?? theme.surface).color : .clear))
        } else {
            FlowText("Back", size: 15, weight: "500", color: quiet)
        }
    }

    // MARK: Content

    private var content: some View {
        let align = screen.text("contentAlign")

        return GeometryReader { room in
            ScrollView {
                // One layout for all, so an element's layer counts for pinned ones too.
                ContentLayout(room: max(0, room.size.height - 40), align: align, gap: screen.num("contentGap") ?? 12) {
                    ForEach(blocks("body"), id: \.blockId) { block in
                        BlockView(block: block, slot: .body, context: base)
                            .layoutValue(key: ContentPlace.self, value: block["layout"]?.text("verticalAlign") ?? "flow")
                    }
                }
                .frame(maxWidth: .infinity)
                .screenEntrance(screen["animation"])
                .padding(.horizontal, FlowContext.side)
                .padding(.vertical, 20)
            }
            .scrollDismissesKeyboard(.interactively)
            .scrollBounceWhenNeeded()
        }
        // A new one for each screen, so every screen starts at the top.
        // Before the id, so it runs again for every screen.
        .onAppear(perform: appeared)
        .id(visit)
    }

    // MARK: Main button

    private var cta: some View {
        let style = screen["ctaStyle"]
        let height = style?.num("heightPx") ?? 52
        let hug = style?.text("widthMode") == "hug"
        let fixed = style?.text("widthMode") == "fixed" ? style?.num("widthPx").map { CGFloat($0) } : nil
        let label = base.copy.fill(screen.text("ctaLabel") ?? "Continue")
        let tap = style?["animation"]?.text("tapEffect")
        return Button {
            // A second tap doesn't wait for the interaction to end.
            if let interaction = player.forMainButton, player.play(interaction, reduceMotion: reduceMotion) { return }
            base.actions.next(false)
        } label: {
            FlowText(label, size: 16, weight: "700", color: base.color(style, "textColor") ?? theme.primaryText).font(theme.font).aligned("center").styled(style?["textStyle"])
                .padding(.horizontal, hug ? 28 : 16)
                .frame(maxWidth: hug || fixed != nil ? nil : .infinity)
                .frame(width: fixed, height: height)
                .box(base.color(style, "backgroundColor") ?? theme.primary, radius: min(height / 2, style?.num("cornerRadius") ?? theme.radius))
                .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle(scale: tap == "bounce" ? 0.93 : tap == "scale" ? 0.96 : 1))
        .disabled(!ready)
        // As one picture, so the label isn't dimmed twice.
        .compositingGroup()
        .opacity((style?.num("opacity") ?? 100) / 100 * (ready ? 1 : 0.45))
        .accessibilityLabel(label)
        .offset(x: style?.num("offsetX") ?? 0, y: style?.num("offsetY") ?? 0)
        .elementMotion(style?["animation"])
        .moved(by: "cta")
        .frame(maxWidth: .infinity, alignment: Alignment(side: style?.text("horizontalAlign") ?? "center"))
    }
}

private extension View {
    /// A screen that fits doesn't move under the finger.
    @ViewBuilder func scrollBounceWhenNeeded() -> some View {
        if #available(iOS 16.4, *) { scrollBounceBehavior(.basedOnSize) } else { self }
    }
}

private extension KopeesValue {
    var blockId: String { text("id") ?? "" }
}
/// Where an element of a screen's content is: `flow`, or pinned to the `top`, `center` or `bottom`.
private struct ContentPlace: LayoutValueKey {
    static let defaultValue = "flow"
}

/// The elements between the top bar and the button. At least `room` high, and as high as they need.
private struct ContentLayout: Layout {
    let room: Double
    let align: String?
    let gap: Double

    private func sizes(_ proposal: ProposedViewSize, _ views: Subviews) -> [CGSize] {
        views.map { $0.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil)) }
    }

    private func needed(_ views: Subviews, _ sizes: [CGSize]) -> Double {
        let flow = zip(views, sizes).filter { $0.0[ContentPlace.self] == "flow" }
        return flow.isEmpty ? 0 : flow.reduce(-gap) { $0 + $1.1.height + gap }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let sizes = sizes(proposal, subviews)
        return CGSize(width: proposal.width ?? sizes.map(\.width).max() ?? 0, height: max(room, needed(subviews, sizes)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let width = ProposedViewSize(width: bounds.width, height: nil)
        let sizes = sizes(width, subviews)
        let free = bounds.height - needed(subviews, sizes)
        var y = align == "top" ? 0 : align == "bottom" ? free : free / 2
        for (view, size) in zip(subviews, sizes) {
            let top: Double
            // Pinned elements lie on top, and don't push the others away.
            switch view[ContentPlace.self] {
            case "top": top = 0
            case "center": top = bounds.height * 0.45
            case "bottom": top = bounds.height - size.height
            default:
                top = y
                y += size.height + gap
            }
            view.place(at: CGPoint(x: bounds.midX, y: bounds.minY + top), anchor: .top, proposal: width)
        }
    }
}
#endif
