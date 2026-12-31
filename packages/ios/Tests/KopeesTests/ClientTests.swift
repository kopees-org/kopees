import XCTest
@testable import Kopees

/// Answers requests instead of a server.
final class FakeServer: URLProtocol {
    struct Answer {
        var status = 200
        var body = Data()
        var headers: [String: String] = [:]
        var delay = 0.0
        /// No answer at all.
        var offline = false
    }

    struct Seen {
        let request: URLRequest
        let events: [KopeesValue]
        var isFlow: Bool { request.url!.path.hasPrefix("/v1/flows") }
    }

    private static let lock = NSLock()
    private static var _answer: (URLRequest) -> Answer = { _ in Answer() }
    private static var _seen: [Seen] = []

    static func start(_ answer: @escaping (URLRequest) -> Answer) {
        lock.withLock { (_answer, _seen) = (answer, []) }
    }
    static var seen: [Seen] { lock.withLock { _seen } }
    static var events: [KopeesValue] { seen.flatMap(\.events) }

    static var session: URLSession {
        let settings = URLSessionConfiguration.ephemeral
        settings.protocolClasses = [FakeServer.self]
        return URLSession(configuration: settings)
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        var data = Data()
        if let stream = request.httpBodyStream {
            stream.open()
            var buffer = [UInt8](repeating: 0, count: 65536)
            while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 { data.append(contentsOf: buffer[..<count]) }
        }
        let events = (try? KopeesValue(json: data))?.list("events") ?? []
        let answer = Self.lock.withLock { () -> Answer in
            Self._seen.append(Seen(request: request, events: events))
            return Self._answer(request)
        }
        if answer.offline {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        DispatchQueue.global().asyncAfter(deadline: .now() + answer.delay) { [self] in
            let response = HTTPURLResponse(url: request.url!, statusCode: answer.status, httpVersion: nil, headerFields: answer.headers)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: answer.body)
            client?.urlProtocolDidFinishLoading(self)
        }
    }
}

final class MemoryStorage: KopeesStorage, @unchecked Sendable {
    private let lock = NSLock()
    private var data: [String: Data] = [:]
    var readDelay = 0.0, writeDelay = 0.0

    func read(_ key: String) -> Data? {
        if readDelay > 0 { Thread.sleep(forTimeInterval: readDelay) }
        return lock.withLock { data[key] }
    }
    func write(_ new: Data, for key: String) {
        if writeDelay > 0 { Thread.sleep(forTimeInterval: writeDelay) }
        lock.withLock { data[key] = new }
    }
    var isEmpty: Bool { lock.withLock { data.isEmpty } }
}

final class ClientTests: XCTestCase {
    private var fallback: KopeesFlow!
    private var storage = MemoryStorage()

    override func setUpWithError() throws {
        fallback = try flow(version: 1, variant: "bundled")
        storage = MemoryStorage()
    }

    private func flow(version: Double, variant: String = "a") throws -> KopeesFlow {
        var json = try ParityTests.flows()["demo"]!.object!
        json["version"] = .number(version)
        json["variantId"] = .string(variant)
        json["placement"] = "main"
        return try KopeesFlow(.object(json))
    }

    private func client(timeout: Double = 2, key: String? = "kp_pub_test") -> KopeesClient {
        KopeesClient(
            userId: "user 1/ä",
            configuration: KopeesConfiguration(apiURL: "https://kopees.test//", publishableKey: key, timeout: timeout, appVersion: "2.3.1", storage: storage),
            session: FakeServer.session
        )
    }

    private func served(_ flow: KopeesFlow, campaign: KopeesValue? = nil, etag: String = "\"1\"") -> FakeServer.Answer {
        var body: [String: KopeesValue] = ["flow": flow.json]
        body["campaignId"] = campaign
        return .init(body: Data(KopeesValue.object(body).json.utf8), headers: ["ETag": etag])
    }

    private func wait(for what: String, _ done: () -> Bool) async throws {
        for _ in 0..<300 where !done() { try await Task.sleep(nanoseconds: 10_000_000) }
        XCTAssertTrue(done(), what)
    }

    func testLoadsAndIdentifiesItself() async throws {
        let answer = served(try flow(version: 7))
        FakeServer.start { _ in answer }
        let loaded = await client().loadFlow(placement: "main page", fallback: fallback)
        XCTAssertEqual(loaded.source, .network)
        XCTAssertEqual(loaded.flow.version, 7)
        XCTAssertNil(loaded.problem)
        let request = try XCTUnwrap(FakeServer.seen.first?.request)
        XCTAssertEqual(request.url?.absoluteString, "https://kopees.test/v1/flows/main%20page?userId=user%201%2F%C3%A4&schemaVersion=1")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-Kopees-SDK"), "ios/\(KopeesClient.sdkVersion)")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-Kopees-App-Version"), "2.3.1")
        XCTAssertEqual(request.value(forHTTPHeaderField: "X-API-Key"), "kp_pub_test")
        XCTAssertTrue(request.value(forHTTPHeaderField: "X-Kopees-Platform")!.hasPrefix("ios "))
    }

    func testUsesTheSavedFlowWhenNothingChangedOrOffline() async throws {
        let answer = served(try flow(version: 7), etag: "\"seven\"")
        FakeServer.start { _ in answer }
        _ = await client().loadFlow(placement: "main", fallback: fallback)
        try await wait(for: "the flow to be saved") { !storage.isEmpty }

        FakeServer.start { _ in .init(status: 304) }
        let same = await client().loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(FakeServer.seen.first?.request.value(forHTTPHeaderField: "If-None-Match"), "\"seven\"")
        XCTAssertEqual(same.source, .cache)
        XCTAssertEqual(same.flow.version, 7)
        XCTAssertNil(same.problem)

        for broken in [FakeServer.Answer(offline: true), .init(status: 500), .init(body: Data("{\"flow\":{}}".utf8)), .init(body: Data("<html>".utf8))] {
            FakeServer.start { _ in broken }
            let saved = await client().loadFlow(placement: "main", fallback: fallback)
            XCTAssertEqual(saved.source, .cache)
            XCTAssertEqual(saved.flow.version, 7)
            XCTAssertNotNil(saved.problem)
        }
        // Another workspace's key must not show this one's flow.
        FakeServer.start { _ in .init(offline: true) }
        let other = await client(key: "kp_pub_other").loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(other.source, .fallback)
    }

    func testFallsBackAndSaysWhy() async throws {
        for (status, words) in [(401, "key was refused"), (403, "may not read"), (404, "isn't published"), (426, "newer SDK"), (500, "HTTP 500")] {
            FakeServer.start { _ in .init(status: status) }
            let loaded = await client().loadFlow(placement: "main", fallback: fallback)
            XCTAssertEqual(loaded.source, .fallback)
            XCTAssertEqual(loaded.flow, fallback)
            XCTAssertEqual(loaded.status, status)
            XCTAssertTrue(loaded.problem!.contains(words), loaded.problem!)
        }
    }

    func testNeverWaitsLongerThanTheTimeLimit() async throws {
        FakeServer.start { _ in .init(delay: 5) }
        var started = Date()
        let slow = await client(timeout: 0.3).loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(slow.source, .fallback)
        XCTAssertLessThan(Date().timeIntervalSince(started), 1)

        // Storage that hangs: the request still goes out, and saving isn't waited for either.
        let answer = served(try flow(version: 3))
        FakeServer.start { _ in answer }
        (storage.readDelay, storage.writeDelay) = (3, 3)
        started = Date()
        let loaded = await client(timeout: 0.6).loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(loaded.source, .network)
        XCTAssertLessThan(Date().timeIntervalSince(started), 1)
    }

    func testUsesASavedCopyThatArrivesLate() async throws {
        let answer = served(try flow(version: 9))
        FakeServer.start { _ in answer }
        _ = await client().loadFlow(placement: "main", fallback: fallback)
        try await wait(for: "the flow to be saved") { !storage.isEmpty }
        storage.readDelay = 0.8
        FakeServer.start { _ in .init(offline: true) }
        let loaded = await client(timeout: 1.2).loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(loaded.source, .cache)
        XCTAssertEqual(loaded.flow.version, 9)
    }

    func testOneRequestWhenAskedTwiceAtOnce() async throws {
        var answer = served(try flow(version: 2))
        answer.delay = 0.1
        FakeServer.start { [answer] _ in answer }
        let client = client(), fallback = fallback!
        async let one = client.loadFlow(placement: "main", fallback: fallback)
        async let two = client.loadFlow(placement: "main", fallback: fallback)
        let versions = await [one.flow.version, two.flow.version]
        XCTAssertEqual(versions, [2, 2])
        XCTAssertEqual(FakeServer.seen.count, 1)
        _ = await client.loadFlow(placement: "main", fallback: fallback)
        XCTAssertEqual(FakeServer.seen.count, 2)
    }

    func testBadAddressDoesNotCrash() async throws {
        for address in ["", "not a url", "https://", "ht tp://x"] {
            let client = KopeesClient(userId: "u", configuration: .init(apiURL: address, storage: storage), session: FakeServer.session)
            let loaded = await client.loadFlow(placement: "main", fallback: fallback)
            XCTAssertEqual(loaded.source, .fallback, address)
        }
    }

    func testVerify() async throws {
        let answer = served(try flow(version: 4))
        FakeServer.start { _ in answer }
        let good = await client().verify(placement: "main")
        XCTAssertTrue(good.ok)
        XCTAssertTrue(good.message.contains("v4 (variant a)"))
        FakeServer.start { _ in .init(status: 401) }
        let bad = await client().verify(placement: "main")
        XCTAssertFalse(bad.ok)
        XCTAssertEqual(bad.status, 401)
    }

    // MARK: Analytics

    func testEventsSayWhichCampaignTheFlowCameFrom() async throws {
        for (campaign, expected) in [(KopeesValue.string("camp_1"), KopeesValue.string("camp_1")), (.null, .null), (nil, nil)] as [(KopeesValue?, KopeesValue?)] {
            let answer = served(try flow(version: 1), campaign: campaign)
            FakeServer.start { $0.httpMethod == "POST" ? .init() : answer }
            let client = client()
            let loaded = await client.loadFlow(placement: "main", fallback: fallback)
            client.track("screen_viewed", flow: loaded.flow)
            await client.sendWaiting()
            XCTAssertEqual(FakeServer.events.first?["campaignId"], expected)
        }
        FakeServer.start { $0.httpMethod == "POST" ? .init() : .init(offline: true) }
        storage = MemoryStorage()
        let client = client()
        let bundled = await client.loadFlow(placement: "main", fallback: fallback)
        client.track("screen_viewed", flow: bundled.flow)
        await client.sendWaiting()
        XCTAssertEqual(FakeServer.events.first?["campaignId"], .null)
    }

    func testAStartGoesOutAtOnceWithTheVersionOfTheFlow() async throws {
        FakeServer.start { _ in .init() }
        client().track("flow_started", flow: try flow(version: 7))
        try await wait(for: "the start") { !FakeServer.events.isEmpty }
        XCTAssertEqual(FakeServer.events.map { $0.text("event") }, ["flow_started"])
        XCTAssertEqual(FakeServer.events.first?["flowVersion"], 7)
    }

    func testKeepsTheNewestEventsWhileOffline() async throws {
        FakeServer.start { _ in .init(offline: true) }
        let client = client()
        for index in 0..<230 { client.track("screen_viewed", flow: fallback, screenId: "s\(index)") }
        try await Task.sleep(nanoseconds: 200_000_000)
        FakeServer.start { _ in .init() }
        client.flush()
        try await wait(for: "all events") { FakeServer.events.count >= 200 }
        XCTAssertEqual(FakeServer.events.compactMap { $0.text("screenId") }, (30..<230).map { "s\($0)" })
        XCTAssertTrue(FakeServer.seen.allSatisfy { $0.events.count <= 50 })
    }

    func testDropsEventsTheServerRefuses() async throws {
        FakeServer.start { _ in .init(status: 400) }
        let client = client()
        client.track("screen_viewed", flow: fallback)
        await client.sendWaiting()
        FakeServer.start { _ in .init() }
        await client.sendWaiting()
        XCTAssertEqual(FakeServer.seen.count, 0)
    }

    func testAnEventDuringSendingIsNotLeftBehind() async throws {
        FakeServer.start { _ in .init(delay: 0.1) }
        let client = client()
        for _ in 0..<5 { client.track("screen_viewed", flow: fallback) }
        try await wait(for: "the first batch") { !FakeServer.seen.isEmpty }
        client.track("flow_completed", flow: fallback)
        try await wait(for: "the last event") { FakeServer.events.contains { $0.text("event") == "flow_completed" } }
    }

    // MARK: Fonts

    @MainActor
    func testFontsLoadOnceAndNeverHoldUpTheFlow() async throws {
        let font = try Data(contentsOf: URL(fileURLWithPath: "/System/Library/Fonts/Supplemental/Arial.ttf"))
        FakeServer.start { request in
            switch request.url!.lastPathComponent {
            case "good.ttf": return .init(body: font)
            case "slow.ttf": return .init(body: font, delay: 0.4)
            case "bad.ttf": return .init(body: Data("<html>".utf8))
            default: return .init(offline: true)
            }
        }
        var json = fallback.json.object!
        json["fonts"] = .array(["good", "slow", "bad"].map { ["family": .string($0), "weight": 700, "url": .string("https://example.com/\($0).ttf")] })
        let flow = try KopeesFlow(.object(json))
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }

        let quick = KopeesClient(userId: "u", configuration: KopeesConfiguration(timeout: 0.2), session: FakeServer.session)
        let run = FlowRun(client: quick, fontStore: FontStore(session: FakeServer.session, folder: folder))
        let started = Date()
        await run.load(placement: "main", fallback: flow, attributes: [:])
        XCTAssertLessThan(Date().timeIntervalSince(started), 0.38)
        XCTAssertNotNil(run.flow)
        XCTAssertEqual(run.fonts.map(\.file.family), ["good"])
        try await wait(for: "the slow font") { run.fonts.map(\.file.family) == ["good", "slow"] }

        // Later runs of the app take it from the phone.
        FakeServer.start { _ in .init(offline: true) }
        let again = FlowRun(client: quick, fontStore: FontStore(session: FakeServer.session, folder: folder))
        await again.load(placement: "main", fallback: flow, attributes: [:])
        XCTAssertEqual(Set(again.fonts.map(\.file.family)), ["good", "slow"])
    }

    // MARK: A run through a flow

    @MainActor
    func testARun() async throws {
        FakeServer.start { $0.httpMethod == "POST" ? .init() : .init(offline: true) }
        let run = FlowRun(client: client())
        var results: [KopeesResult] = []
        run.onComplete = { results.append($0) }
        await run.load(placement: "main", fallback: fallback, attributes: ["plan": "pro"])
        let first = run.session!.screenId
        run.screenAppeared()
        run.screenAppeared()
        run.back(from: first)
        run.next(from: first)
        // The second tap of a double tap.
        run.next(from: first)
        XCTAssertEqual(run.session?.history.count, 2)
        run.screenAppeared()
        let second = run.session!.screenId
        run.answer("age", 30, .moving)
        run.answer("age", 31)
        run.answer("name", "S", .typed)
        run.answer("name", "Sam", .typed)
        run.back(from: second)
        run.screenAppeared()
        run.next(from: first, skipping: true)
        while !run.session!.completed {
            run.screenAppeared()
            run.next(from: run.session!.screenId)
        }
        run.completeNow()
        XCTAssertEqual(results.count, 1)
        XCTAssertEqual(results[0].answers["age"], 31)
        XCTAssertEqual(results[0].answers["name"], "Sam")

        try await wait(for: "the last event") { FakeServer.events.last?.text("event") == "flow_completed" }
        let events = FakeServer.events
        XCTAssertEqual(events.first?["properties"], ["shown": "bundled"])
        XCTAssertEqual(events.filter { $0.text("event") == "flow_completed" }.count, 1)
        let answers = events.filter { $0.text("event") == "answer_selected" }.map { $0["properties"]! }
        XCTAssertEqual(answers, [["key": "age", "value": 31], ["key": "name", "typed": true]])
        let views = events.filter { $0.text("event") == "screen_viewed" }
        XCTAssertEqual(views[0]["properties"]?["first"], true)
        XCTAssertEqual(views[1]["properties"]?["via"], nil)
        XCTAssertEqual(views[2]["properties"]?["via"], "back")
        XCTAssertEqual(views[2]["properties"]?["from"], .string(second))
        XCTAssertEqual(views[3]["properties"]?["via"], "skip")
        XCTAssertFalse(events.contains { $0.json.contains("Sam") })
    }
}
