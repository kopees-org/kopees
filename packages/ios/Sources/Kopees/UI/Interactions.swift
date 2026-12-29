#if canImport(UIKit)
import SwiftUI

/// Plays the interactions of the screen that's shown.
@MainActor
final class InteractionPlayer: ObservableObject {
    /// One interaction, and where everything was when it started.
    struct Playing {
        var interaction: Interaction?
        var from: [String: Pose] = [:]

        func pose(of target: String, at ms: Double) -> Pose {
            let start = from[target] ?? .rest
            return interaction?.pose(of: target, at: ms, from: start) ?? start
        }
    }

    @Published private(set) var playing = Playing()
    /// Goes from 0 to the interaction's length.
    @Published private(set) var ms = 0.0
    private(set) var targets: Set<String> = []
    private(set) var size = CGSize.zero
    var onEnd: (Interaction) -> Void = { _ in }
    var onShake: (Interaction) -> Void = { _ in }

    /// Nil when the app wants no sounds.
    var sounds: SoundPlayer?

    private var visit: Int?
    private var all: [Interaction] = []
    /// Where a slider or a sticker was last grabbed: that drag isn't a swipe.
    var grabbedAt: CGPoint?
    private var lastId: String?
    private var timer: Task<Void, Never>?
    private var isBusy = false

    /// Called while a screen is drawn, before anything on it is, so something that starts out of sight never shows.
    func prepare(_ screen: KopeesValue, visit: Int, size: CGSize) {
        self.size = size
        guard self.visit != visit else { return }
        self.visit = visit
        timer?.cancel()
        (timer, isBusy, lastId) = (nil, false, nil)
        all = Interaction.all(of: screen)
        sounds?.leaveScreen()
        sounds?.load(all.compactMap(\.sound))
        targets = all.reduce(into: []) { $0.formUnion($1.targets) }
        let opening = Playing(interaction: all.first { $0.on == "open" })
        // Not published: this screen is being drawn with it right now.
        _playing = Published(initialValue: opening)
        _ms = Published(initialValue: 0)
    }

    func forTap(on id: String) -> Interaction? { all.first { $0.on == "tap" && $0.tapId == id } }

    func forHold(on id: String) -> Interaction? { all.first { $0.on == "hold" && $0.tapId == id } }

    var listensToSwipes: Bool { all.contains { $0.on == "swipe" } }

    func forSwipe(_ drag: DragGesture.Value) -> Interaction? {
        if let grabbedAt, hypot(grabbedAt.x - drag.startLocation.x, grabbedAt.y - drag.startLocation.y) < 2 { return nil }
        guard let direction = Interaction.swipeDirection(drag.translation.width, drag.translation.height) else { return nil }
        return all.first { $0.on == "swipe" && $0.direction == direction }
    }

    func forAnswer(on screen: KopeesValue, before: [String: KopeesValue], after: [String: KopeesValue]) -> Interaction? {
        Interaction.forAnswer(in: all, on: screen, before: before, after: after)
    }

    /// True when a tap on this element is meant for what lies behind it, such as a title behind a picture.
    func letsTapsThrough(_ block: KopeesValue) -> Bool {
        let id = block.text("id") ?? ""
        return ["heading", "subtext", "badge", "media", "spacer"].contains(block.text("type")) && forTap(on: id) == nil && forHold(on: id) == nil
            && all.contains { $0.on == "tap" || $0.on == "hold" }
    }

    var forShake: Interaction? { all.first { $0.on == "shake" } }

    var forMainButton: Interaction? { all.first { $0.on == "cta" } }

    func open(reduceMotion: Bool) {
        if let opening = all.first(where: { $0.on == "open" }) { play(opening, reduceMotion: reduceMotion) }
    }

    /// False when another one still plays.
    @discardableResult
    func play(_ interaction: Interaction, reduceMotion: Bool) -> Bool {
        // A tap while the opening still plays: the opening is over at once.
        if isBusy, playing.interaction?.on != "open" { return false }
        timer?.cancel()
        var from = playing.from
        if interaction.on != "open" {
            for target in playing.interaction?.targets ?? [] { from[target] = playing.pose(of: target, at: .infinity) }
        }
        // The second time, it starts over.
        if lastId == interaction.id { for target in interaction.targets { from[target] = .rest } }
        lastId = interaction.id
        isBusy = true
        if let sound = interaction.sound { sounds?.play(sound) }

        let shown = reduceMotion ? interaction.reduced(from: from) : interaction
        var still = Transaction()
        still.disablesAnimations = true
        withTransaction(still) {
            playing = Playing(interaction: shown, from: from)
            ms = 0
        }
        // In its own update: otherwise it would animate from the last interaction's end.
        timer = Task { [weak self] in
            await Task.yield()
            guard !Task.isCancelled, let self else { return }
            withAnimation(.linear(duration: shown.totalMs / 1000)) { self.ms = shown.totalMs }
            try? await Task.sleep(nanoseconds: UInt64(shown.totalMs * 1_000_000))
            guard !Task.isCancelled else { return }
            self.isBusy = false
            self.onEnd(interaction)
        }
        return true
    }
}

private struct PlayerKey: EnvironmentKey { static let defaultValue: InteractionPlayer? = nil }

extension EnvironmentValues {
    var interactions: InteractionPlayer? {
        get { self[PlayerKey.self] }
        set { self[PlayerKey.self] = newValue }
    }
}

extension View {
    /// Lets an interaction move this. `target` is `block:title`, `sticker:sun`, `layer:sun` or `cta`.
    func moved(by target: String) -> some View { modifier(Moved(target: target)) }
}

private struct Moved: ViewModifier {
    let target: String
    @Environment(\.interactions) private var player

    func body(content: Content) -> some View {
        if let player, player.targets.contains(target) { Follower(player: player, target: target, content: content) } else { content }
    }

    private struct Follower<Inner: View>: View {
        @ObservedObject var player: InteractionPlayer
        let target: String
        let content: Inner

        var body: some View { content.modifier(PoseMotion(ms: player.ms, playing: player.playing, target: target, size: player.size)) }
    }
}

private struct PoseMotion: ViewModifier, Animatable {
    var ms: Double
    let playing: InteractionPlayer.Playing
    let target: String
    let size: CGSize

    var animatableData: Double {
        get { ms }
        set { ms = newValue }
    }

    func body(content: Content) -> some View {
        let pose = playing.pose(of: target, at: ms)
        content
            .compositingGroup()
            .opacity(pose.opacity / 100)
            .rotationEffect(.degrees(pose.rotate))
            // Zero has no inverse, which SwiftUI complains about.
            .scaleEffect(max(0.0001, pose.scale))
            .offset(x: pose.x / 100 * size.width, y: pose.y / 100 * size.height)
    }
}

/// Makes an element that has an interaction a button.
struct Tappable: ViewModifier {
    let action: (() -> Void)?
    let hold: (() -> Void)?

    func body(content: Content) -> some View {
        if let action {
            content.contentShape(Rectangle()).onTapGesture(perform: action)
                .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityAction(.default, action)
                .modifier(Holdable(action: hold))
        } else {
            content.modifier(Holdable(action: hold))
        }
    }
}

/// A long press. It wins from a tap on the same place, and screen readers list it as an action.
struct Holdable: ViewModifier {
    let action: (() -> Void)?

    func body(content: Content) -> some View {
        if let action {
            content.contentShape(Rectangle())
                .highPriorityGesture(LongPressGesture(minimumDuration: Interaction.holdSeconds).onEnded { _ in action() })
                .accessibilityAction(named: "Press and hold", action)
        } else {
            content
        }
    }
}

/// Stickers lie behind the content, so a touch on one lands on an area of its size above everything.
struct StickerTaps: View {
    let decor: KopeesValue?
    let player: InteractionPlayer
    let tapped: (Interaction) -> Void

    var body: some View {
        let taps = (decor?.list("items") ?? []).compactMap { item in
            let id = item.text("id") ?? ""
            let (tap, hold) = (player.forTap(on: id), player.forHold(on: id))
            return (tap ?? hold).map { (item, $0, hold) }
        }
        GeometryReader { place in
            ForEach(taps, id: \.1.id) { item, interaction, hold in
                let side = max(44, item.num("size") ?? 60)
                Button { if interaction.on == "tap" { tapped(interaction) } } label: { Color.clear.frame(width: side, height: side).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .modifier(Holdable(action: hold.map { hold in { tapped(hold) } }))
                    .accessibilityLabel(interaction.label ?? (interaction.end == "none" ? "Play" : "Continue"))
                    .position(x: (item.num("x") ?? 0) / 100 * place.size.width, y: (item.num("y") ?? 0) / 100 * place.size.height)
            }
        }
    }
}

/// A background in parts, from back to front. If one can't load, `whole` is shown instead.
struct BackgroundLayers<Whole: View>: View {
    let layers: [KopeesValue]
    @ViewBuilder let whole: Whole
    @State private var failed = false
    @Environment(\.interactions) private var player

    var body: some View {
        ZStack {
            if failed {
                whole
            } else {
                ForEach(Array(layers.enumerated()), id: \.offset) { _, layer in
                    RemoteImage(url: layer.text("url") ?? "", fills: true)
                        .tilted(by: layer.num("tilt"), width: player?.size.width ?? 0, covers: true).moved(by: "layer:\(layer.text("id") ?? "")")
                }
            }
        }
        .task(id: layers) {
            failed = false
            for layer in layers where await ImageStore.shared.load(layer.text("url") ?? "") == nil && !Task.isCancelled { failed = true }
        }
    }
}
#endif
