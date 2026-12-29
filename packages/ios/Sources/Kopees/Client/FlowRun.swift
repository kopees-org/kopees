import Combine
import Foundation

/// What a person's onboarding ended with.
public struct KopeesResult: Sendable {
    public let answers: [String: KopeesValue]
    public let flowId: String
    public let variantId: String
}

/// How long a screen took to be ready.
public struct KopeesScreenTiming: Sendable {
    public let screenId: String
    /// True for the first screen: counted from when onboarding opened. Others count from the tap.
    public let first: Bool
    public let readyMs: Int
    public let source: KopeesLoadedFlow.Source
}

/// One person going through a flow: what's on screen, their answers, and what analytics hears.
@MainActor
final class FlowRun: ObservableObject {
    enum Input {
        case choice
        /// Still being dragged, so a final value follows.
        case moving
        /// Text from a text field. It can be private, so analytics only learns that it was filled in.
        case typed
    }

    @Published private(set) var flow: KopeesFlow?
    @Published private(set) var session: FlowSession?
    /// The flow's fonts that are there. Later ones join when they arrive.
    @Published private(set) var fonts: [LoadedFont] = []

    let client: KopeesClient
    private(set) var labels: [String: [String: String]] = [:]
    private var source = KopeesLoadedFlow.Source.fallback
    private var startedAt = Date()
    private var typedKeys = Set<String>()
    private var waitingSince: (at: Date, first: Bool)?
    private var viewedScreen: Int?
    private var leftBy: [String: KopeesValue] = [:]

    var onComplete: (KopeesResult) -> Void = { _ in }
    var onTiming: (KopeesScreenTiming) -> Void = { _ in }

    private let fontStore: FontStore

    init(client: KopeesClient, fontStore: FontStore = .shared) {
        (self.client, self.fontStore) = (client, fontStore)
    }

    func load(placement: String, fallback: KopeesFlow, attributes: [String: KopeesValue]) async {
        guard flow == nil else { return }
        let opened = Date()
        waitingSince = (opened, true)
        let loaded = await client.loadFlow(placement: placement, fallback: fallback)
        guard flow == nil, !Task.isCancelled else { return }
        // Fonts get what's left of the time.
        await loadFonts(of: loaded.flow, before: opened.addingTimeInterval(client.configuration.timeout))
        guard flow == nil, !Task.isCancelled else { return }
        source = loaded.source
        startedAt = Date()
        labels = FlowCopy.labels(of: loaded.flow)
        session = FlowSession(loaded.flow, attributes: attributes)
        flow = loaded.flow
        // A saved flow is the latest when the server said nothing changed.
        let shown = loaded.source == .fallback ? "bundled" : loaded.problem != nil ? "saved" : "latest"
        client.track("flow_started", flow: loaded.flow, properties: ["shown": .string(shown)])
    }

    private func loadFonts(of flow: KopeesFlow, before deadline: Date) async {
        let files = flow.json.list("fonts").map(FontFile.init)
        guard !files.isEmpty else { return }
        let all = Task { [fontStore] in
            await withTaskGroup(of: LoadedFont?.self) { group in
                for file in files { group.addTask { await fontStore.load(file) } }
                for await font in group { if let font { self.fonts.append(font) } }
            }
        }
        _ = await KopeesClient.value(of: all, before: deadline)
    }

    /// Call when a screen is on the phone. Going back to one counts as a new view.
    func screenAppeared() {
        guard let flow, let session, !session.completed, viewedScreen != visit else { return }
        viewedScreen = visit
        var properties: [String: KopeesValue] = [:]
        var timing: KopeesScreenTiming?
        if let since = waitingSince {
            let ready = KopeesScreenTiming(
                screenId: session.screenId, first: since.first, readyMs: max(0, Int(Date().timeIntervalSince(since.at) * 1000)), source: source
            )
            properties = ["first": .bool(ready.first), "readyMs": .number(Double(ready.readyMs)), "source": .string(source.rawValue)]
            properties.merge(leftBy) { _, new in new }
            timing = ready
        }
        waitingSince = nil
        leftBy = [:]
        client.track("screen_viewed", flow: flow, screenId: session.screenId, properties: properties)
        if let timing { onTiming(timing) }
    }

    /// Goes up with every screen shown, so the same screen can come back.
    private(set) var visit = 0

    func answer(_ key: String, _ value: KopeesValue, _ input: Input = .choice) {
        guard let flow, var session, !session.completed else { return }
        session.answers[key] = value
        self.session = session
        let properties: [String: KopeesValue]
        switch input {
        case .moving: return
        case .choice: properties = ["key": .string(key), "value": value]
        case .typed:
            guard value != "", typedKeys.insert(key).inserted else { return }
            properties = ["key": .string(key), "typed": true]
        }
        client.track("answer_selected", flow: flow, screenId: session.screenId, properties: properties)
    }

    /// `shown` is the screen the tap was on: a second tap before the next one is drawn must not skip it.
    func next(from shown: String, skipping: Bool = false) {
        guard let flow, let session, session.screenId == shown, !session.completed else { return }
        waitingSince = (Date(), false)
        leftBy = skipping ? ["from": .string(shown), "via": "skip"] : [:]
        let state = FlowEngine.advance(flow, session)
        visit += 1
        self.session = state
        if state.completed { finish(state.answers) }
    }

    func back(from shown: String) {
        guard let session, session.screenId == shown, !session.completed, session.history.count > 1 else { return }
        waitingSince = (Date(), false)
        leftBy = ["from": .string(shown), "via": "back"]
        visit += 1
        self.session = FlowEngine.back(session)
    }

    /// Opens a screen by its id, as an interaction can.
    func open(_ target: String, from shown: String) {
        guard let flow, let session, session.screenId == shown, !session.completed else { return }
        let state = FlowEngine.open(flow, session, target)
        guard state != session else { return }
        waitingSince = (Date(), false)
        leftBy = [:]
        visit += 1
        self.session = state
        if state.completed { finish(state.answers) }
    }

    /// Ends the flow here, whatever screens are left.
    func completeNow() {
        guard var session, !session.completed else { return }
        session.completed = true
        self.session = session
        finish(session.answers)
    }

    private func finish(_ answers: [String: KopeesValue]) {
        guard let flow else { return }
        var properties: [String: KopeesValue] = ["durationMs": .number(max(0, (Date().timeIntervalSince(startedAt) * 1000).rounded()))]
        properties.merge(leftBy) { _, new in new }
        client.track("flow_completed", flow: flow, properties: properties)
        let shown = session.flatMap { flow.screen($0.screenId) }
        onComplete(KopeesResult(answers: Calculations.withResults(flow, answers, shown), flowId: flow.id, variantId: flow.variantId))
    }

    func permissionAnswered(_ type: String, granted: Bool, from shown: String) {
        guard let flow else { return }
        client.track("permission_responded", flow: flow, screenId: shown, properties: ["type": .string(type), "result": granted ? "granted" : "denied"])
        next(from: shown)
    }

    func dismissed() {
        guard let flow, let session else { return }
        client.track("flow_dismissed", flow: flow, screenId: session.screenId)
        client.flush()
    }
}
