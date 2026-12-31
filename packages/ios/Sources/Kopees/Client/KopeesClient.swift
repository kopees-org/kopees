import Foundation

/// How to reach Kopees.
public struct KopeesConfiguration: Sendable {
    /// Your server's address. Kopees Cloud unless you host it yourself.
    public var apiURL: String
    /// Publishable key (`kp_pub_…`) from Studio → Connect app. Safe to ship: it can only read flows
    /// and send analytics. Leave it out for a self-hosted server with one workspace.
    public var publishableKey: String?
    /// The longest a person waits for the network, in seconds.
    public var timeout: TimeInterval
    /// Your app's version, shown in Studio and used to compare results. Read from Info.plist by default.
    public var appVersion: String?
    public var storage: any KopeesStorage
    /// Print every request and decision, starting with [Kopees].
    public var debug: Bool

    public init(
        apiURL: String = "https://api.kopees.com",
        publishableKey: String? = nil,
        timeout: TimeInterval = 0.7,
        appVersion: String? = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String,
        storage: any KopeesStorage = KopeesFileStorage(),
        debug: Bool = false
    ) {
        self.apiURL = apiURL
        self.publishableKey = publishableKey
        self.timeout = timeout
        self.appVersion = appVersion
        self.storage = storage
        self.debug = debug
    }
}

/// A flow, and where it came from.
public struct KopeesLoadedFlow: Sendable {
    public enum Source: String, Sendable {
        case network, cache, fallback
    }

    public let flow: KopeesFlow
    public let source: Source
    /// The HTTP status, or nil when there was no answer.
    public let status: Int?
    public let latencyMs: Int
    /// Why the newest flow wasn't used, when it wasn't.
    public let problem: String?
}

/// The answer of ``KopeesClient/verify(placement:)``.
public struct KopeesSetupReport: Sendable {
    public let ok: Bool
    public let status: Int?
    public let latencyMs: Int
    public let message: String
}

/// Loads flows and sends analytics. Never throws and never waits longer than the time limit:
/// without the network it uses the saved flow, and then the one in your app.
public final class KopeesClient: @unchecked Sendable {
    public static let sdkVersion = "0.3.1"

    private static let batchSize = 50
    private static let maxUnsent = 200
    static let maxResponseBytes = 5_000_000

    let configuration: KopeesConfiguration
    private let baseURL: String
    private let userId: String
    private let session: URLSession
    private let headers: [String: String]

    private let lock = NSLock()
    // All below only inside `lock`.
    private var queue: [KopeesValue] = []
    private var isSending = false
    /// Someone asked to send while a batch was on its way.
    private var sendAgain = false
    /// Which campaign each placement's flow came from, so events can say it. Missing when the server didn't say.
    private var campaigns: [String: (variantId: String, campaignId: String?)] = [:]
    /// Loads in progress, so asking twice at once sends one request.
    private var loading: [String: Task<Loaded, Never>] = [:]

    public convenience init(userId: String, configuration: KopeesConfiguration = KopeesConfiguration()) {
        let settings = URLSessionConfiguration.default
        // The SDK keeps the flow itself. A second cache could hold on to a broken answer.
        settings.urlCache = nil
        settings.requestCachePolicy = .reloadIgnoringLocalCacheData
        settings.httpShouldSetCookies = false
        self.init(userId: userId, configuration: configuration, session: URLSession(configuration: settings))
    }

    init(userId: String, configuration: KopeesConfiguration, session: URLSession) {
        self.userId = userId
        self.configuration = configuration
        self.session = session
        var baseURL = configuration.apiURL
        while baseURL.hasSuffix("/") { baseURL.removeLast() }
        self.baseURL = baseURL
        let os = ProcessInfo.processInfo.operatingSystemVersion
        // No personal data: the versions of the SDK, the system and the app.
        var headers = ["X-Kopees-SDK": "ios/\(Self.sdkVersion)", "X-Kopees-Platform": "ios \(os.majorVersion).\(os.minorVersion)"]
        headers["X-Kopees-App-Version"] = configuration.appVersion
        headers["X-API-Key"] = configuration.publishableKey
        self.headers = headers
    }

    // MARK: - Loading

    private struct SavedFlow: Sendable {
        let flow: KopeesFlow
        let etag: String?
        let campaign: Campaign
    }

    /// `unsaid` when the server is older than campaigns.
    private enum Campaign: Sendable {
        case unsaid
        case none
        case id(String)

        init(_ value: KopeesValue?) {
            switch value {
            case .string(let id)?: self = .id(id)
            case .null?: self = .none
            default: self = .unsaid
            }
        }

        var json: KopeesValue? {
            switch self {
            case .unsaid: return nil
            case .none: return .null
            case .id(let id): return .string(id)
            }
        }
    }

    private struct Loaded: Sendable {
        var saved: SavedFlow?
        var source = KopeesLoadedFlow.Source.fallback
        var status: Int?
        var latencyMs = 0
        var problem: String?
    }

    /// The flow of a placement, or `fallback`.
    public func loadFlow(placement: String, fallback: KopeesFlow) async -> KopeesLoadedFlow {
        let task = lock.withLock { () -> Task<Loaded, Never> in
            if let running = loading[placement] { return running }
            let task = Task { await self.fetchOrRead(placement) }
            loading[placement] = task
            return task
        }
        let loaded = await task.value
        lock.withLock { if loading[placement] == task { loading[placement] = nil } }

        let result = KopeesLoadedFlow(
            flow: loaded.saved?.flow ?? fallback, source: loaded.source, status: loaded.status, latencyMs: loaded.latencyMs, problem: loaded.problem
        )
        // No campaign chose the flow in the app.
        remember(placement, result.flow, loaded.saved?.campaign ?? .none)
        switch loaded.source {
        case .network: log("Loaded \"\(placement)\" v\(result.flow.version) (variant \(result.flow.variantId)) from \(baseURL) in \(loaded.latencyMs) ms.")
        case .cache where loaded.problem == nil: log("\"\(placement)\" is up to date (\(loaded.latencyMs) ms): showing saved v\(result.flow.version).")
        case .cache: warn("\(loaded.problem ?? "") Showing the saved flow.")
        case .fallback: warn("\(loaded.problem ?? "") Showing the flow in the app.")
        }
        return result
    }

    private func remember(_ placement: String, _ flow: KopeesFlow, _ campaign: Campaign) {
        lock.withLock {
            switch campaign {
            case .unsaid: campaigns[placement] = nil
            case .none: campaigns[placement] = (flow.variantId, nil)
            case .id(let id): campaigns[placement] = (flow.variantId, id)
            }
        }
    }

    private func fetchOrRead(_ placement: String) async -> Loaded {
        let started = Date()
        let deadline = started.addingTimeInterval(configuration.timeout)
        let reading = Task.detached(priority: .userInitiated) { self.readSaved(placement) }
        // Slow storage gets half the time. The request then goes out without it, and a copy that
        // arrives later can still replace a failed request.
        let early = await Self.value(of: reading, before: started.addingTimeInterval(configuration.timeout / 2)) ?? nil
        let asking = Task { await self.fetch(placement, saved: early) }
        var loaded = await Self.value(of: asking, before: deadline) ?? {
            asking.cancel()
            return Loaded(problem: "No answer from \(baseURL) within \(Int(configuration.timeout * 1000)) ms. On a phone, apiURL must be reachable from the device (not localhost).")
        }()
        loaded.latencyMs = started.msAgo
        if loaded.saved == nil, let saved = await Self.value(of: reading, before: deadline) ?? nil {
            loaded.saved = saved
            loaded.source = .cache
        }
        return loaded
    }

    /// Nil when the time is up first. The task itself goes on.
    static func value<T: Sendable>(of task: Task<T, Never>, before deadline: Date) async -> T? {
        let once = Once<T?>()
        return await withCheckedContinuation { continuation in
            once.set(continuation)
            Task { once.resume(await task.value) }
            // Even when the time is up, a finished task gets a moment to say so.
            let wait = max(0.005, deadline.timeIntervalSinceNow)
            DispatchQueue.global(qos: .userInitiated).asyncAfter(deadline: .now() + wait) { once.resume(nil) }
        }
    }

    private func fetch(_ placement: String, saved: SavedFlow?) async -> Loaded {
        var request: URLRequest
        do { request = try flowRequest(placement) } catch { return Loaded(problem: error.localizedDescription) }
        if let etag = saved?.etag { request.setValue(etag, forHTTPHeaderField: "If-None-Match") }
        do {
            let (data, response) = try await session.data(for: request)
            let http = response as? HTTPURLResponse
            let status = http?.statusCode ?? 0
            if status == 304, let saved { return Loaded(saved: saved, source: .cache, status: status) }
            guard (200..<300).contains(status) else { return Loaded(status: status, problem: explain(status, placement)) }
            guard data.count <= Self.maxResponseBytes, let body = try? KopeesValue(json: data), let flow = body["flow"].flatMap({ try? KopeesFlow($0) }) else {
                return Loaded(status: status, problem: "The server sent a flow that isn't valid.")
            }
            let fresh = SavedFlow(flow: flow, etag: http?.value(forHTTPHeaderField: "ETag"), campaign: Campaign(body["campaignId"]))
            // Not awaited: the person shouldn't wait for the phone to save it.
            Task.detached(priority: .utility) { self.save(fresh, placement) }
            return Loaded(saved: fresh, source: .network, status: status)
        } catch {
            return Loaded(problem: "Couldn't reach \(baseURL): \(error.localizedDescription)")
        }
    }

    private struct BadAddress: LocalizedError {
        let address: String
        var errorDescription: String? { "\"\(address)\" isn't a web address." }
    }

    private func request(_ path: String) throws -> URLRequest {
        guard let url = URL(string: baseURL + path), url.host != nil else { throw BadAddress(address: baseURL) }
        var request = URLRequest(url: url)
        for (name, value) in headers { request.setValue(value, forHTTPHeaderField: name) }
        return request
    }

    private func flowRequest(_ placement: String) throws -> URLRequest {
        try request("/v1/flows/\(placement.urlComponent)?userId=\(userId.urlComponent)&schemaVersion=\(FlowFormat.shared?.version ?? 1)")
    }

    /// Explains an HTTP error in one sentence.
    private func explain(_ status: Int, _ placement: String) -> String {
        switch status {
        case 401: return "The publishable key was refused (401). Copy it again from Studio → Connect app."
        case 403: return "This key may not read flows (403). Use a publishable key (kp_pub_…)."
        case 404: return "Placement \"\(placement)\" isn't published at \(baseURL). Publish it in Studio, or check the placement's name."
        case 426: return "The published flow needs a newer SDK (426). Update the Kopees package."
        default: return "The flow request failed with HTTP \(status)."
        }
    }

    // MARK: Saved copy

    /// The server and the key are part of the name, so an app that changes them doesn't show the old one's flow.
    private func storageKey(_ placement: String) -> String {
        let source = "\(baseURL)|\(configuration.publishableKey ?? "")"
        let hash = source.utf8.reduce(UInt64(0xcbf29ce484222325)) { ($0 ^ UInt64($1)) &* 0x100000001b3 }
        return "flow-\(placement)-\(String(hash, radix: 16))"
    }

    private func readSaved(_ placement: String) -> SavedFlow? {
        guard let data = configuration.storage.read(storageKey(placement)), let entry = try? KopeesValue(json: data),
              let flow = entry["flow"].flatMap({ try? KopeesFlow($0) }) else { return nil }
        return SavedFlow(flow: flow, etag: entry.text("etag"), campaign: Campaign(entry["campaignId"]))
    }

    private func save(_ flow: SavedFlow, _ placement: String) {
        var entry: [String: KopeesValue] = ["flow": flow.flow.json]
        entry["etag"] = flow.etag.map(KopeesValue.string)
        entry["campaignId"] = flow.campaign.json
        configuration.storage.write(Data(KopeesValue.object(entry).json.utf8), for: storageKey(placement))
    }

    // MARK: - Analytics

    func track(_ event: String, flow: KopeesFlow, screenId: String? = nil, properties: [String: KopeesValue] = [:]) {
        var fields: [String: KopeesValue] = [
            "event": .string(event), "flowId": .string(flow.id), "variantId": .string(flow.variantId), "flowVersion": .number(Double(flow.version)),
            "placement": .string(flow.placement), "userId": .string(userId), "timestamp": .number((Date().timeIntervalSince1970 * 1000).rounded()),
        ]
        fields["screenId"] = screenId.map(KopeesValue.string)
        if !properties.isEmpty { fields["properties"] = .object(properties) }
        let send = lock.withLock { () -> Bool in
            if let from = campaigns[flow.placement], from.variantId == flow.variantId {
                fields["campaignId"] = from.campaignId.map(KopeesValue.string) ?? .null
            }
            queue.append(.object(fields))
            if queue.count > Self.maxUnsent { queue.removeFirst(queue.count - Self.maxUnsent) }
            // A start goes out at once: people who leave early may close the app before anything else is sent.
            return queue.count >= 5 || event == "flow_started" || event == "flow_completed"
        }
        if send { flush() }
    }

    /// Sends the events that are waiting. This happens by itself: when a flow starts and ends, and after a few events in between.
    public func flush() {
        Task { await self.sendWaiting() }
    }

    func sendWaiting() async {
        while true {
            // One at a time, so events that have to wait stay in order.
            let batch = lock.withLock { () -> [KopeesValue] in
                guard !isSending else {
                    sendAgain = true
                    return []
                }
                guard !queue.isEmpty else { return [] }
                isSending = true
                let batch = Array(queue.prefix(Self.batchSize))
                queue.removeFirst(batch.count)
                return batch
            }
            if batch.isEmpty { return }
            let keep = await send(batch)
            let more = lock.withLock { () -> Bool in
                isSending = false
                let asked = sendAgain
                sendAgain = false
                // Offline, or the server has a problem: keep the newest ones, for the next time.
                if keep { queue = Array((batch + queue).suffix(Self.maxUnsent)) }
                return !keep && (batch.count == Self.batchSize || asked)
            }
            if !more { return }
        }
    }

    /// Whether the events should be sent again later.
    private func send(_ batch: [KopeesValue]) async -> Bool {
        guard var request = try? request("/v1/events") else { return false }
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = Data(KopeesValue.object(["events": .array(batch)]).json.utf8)
        guard let (_, response) = try? await session.data(for: request), let status = (response as? HTTPURLResponse)?.statusCode else {
            log("Couldn't send \(batch.count) analytics event(s); trying again later.")
            return true
        }
        if status == 429 || status >= 500 {
            log("Couldn't send \(batch.count) analytics event(s) (HTTP \(status)); trying again later.")
            return true
        }
        if (200..<300).contains(status) { log("Sent \(batch.count) analytics event(s).") } else { warn("Analytics were refused with HTTP \(status).") }
        return false
    }

    // MARK: - Checking the setup

    /// Asks the server for a placement and prints one line about it. Studio → Connect app shows it too.
    @discardableResult
    public func verify(placement: String) async -> KopeesSetupReport {
        let started = Date()
        func report(_ ok: Bool, _ status: Int?, _ message: String) -> KopeesSetupReport {
            print("[Kopees] \(ok ? "✓" : "✗") \(message)")
            return KopeesSetupReport(ok: ok, status: status, latencyMs: started.msAgo, message: message)
        }
        do {
            var request = try flowRequest(placement)
            request.timeoutInterval = max(configuration.timeout, 5)
            let (data, response) = try await session.data(for: request)
            let status = (response as? HTTPURLResponse)?.statusCode ?? 0
            guard (200..<300).contains(status) else { return report(false, status, explain(status, placement)) }
            guard let flow = (try? KopeesValue(json: data))?["flow"].flatMap({ try? KopeesFlow($0) }) else {
                return report(false, status, "The server sent a flow that isn't valid.")
            }
            return report(true, status, "Kopees is set up: \"\(placement)\" v\(flow.version) (variant \(flow.variantId)) from \(baseURL) in \(started.msAgo) ms.")
        } catch {
            return report(false, nil, "Couldn't reach \(baseURL): \(error.localizedDescription)")
        }
    }

    private func log(_ message: String) {
        if configuration.debug { print("[Kopees] \(message)") }
    }

    /// Problems with the setup: also shown in debug builds of the SDK.
    private func warn(_ message: String) {
        #if DEBUG
        print("[Kopees] ⚠️ \(message)")
        #else
        log(message)
        #endif
    }
}

private extension Date {
    var msAgo: Int { max(0, Int(Date().timeIntervalSince(self) * 1000)) }
}

/// Resumes a continuation the first time only.
private final class Once<T: Sendable>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<T, Never>?

    func set(_ continuation: CheckedContinuation<T, Never>) { lock.withLock { self.continuation = continuation } }

    func resume(_ value: T) {
        let waiting = lock.withLock { () -> CheckedContinuation<T, Never>? in
            defer { continuation = nil }
            return continuation
        }
        waiting?.resume(returning: value)
    }
}
