import XCTest
@testable import Kopees

/// Compares this SDK with the answers `@kopees/core` gave. `npm run native-data` writes them.
final class ParityTests: XCTestCase {
    static func fixture(_ name: String) throws -> KopeesValue {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/\(name)", withExtension: "json"))
        return try KopeesValue(json: Data(contentsOf: url))
    }

    static func flows() throws -> [String: KopeesValue] {
        Dictionary(uniqueKeysWithValues: try fixture("flows").array!.map { ($0.text("key")!, $0["flow"]!) })
    }

    /// FNV-1a, like `print` in scripts/native-sdk-cases.mjs.
    private func fingerprint(_ value: KopeesValue) -> String {
        String(value.json.utf16.reduce(UInt32(0x811c9dc5)) { ($0 ^ UInt32($1)) &* 0x01000193 }, radix: 16)
    }

    private func change(_ value: KopeesValue, _ path: ArraySlice<KopeesValue>, to new: KopeesValue?) -> KopeesValue {
        guard let key = path.first else { return new ?? .null }
        let last = path.count == 1
        if var items = value.array {
            let index = Int(key.number!)
            if last, new == nil { items.remove(at: index) } else { items[index] = change(items[index], path.dropFirst(), to: new) }
            return .array(items)
        }
        var fields = value.object!
        let name = key.string!
        if last { fields[name] = new } else { fields[name] = change(fields[name]!, path.dropFirst(), to: new) }
        return .object(fields)
    }

    func testReadsASavedAnswerOfTheAPI() throws {
        let flow = try XCTUnwrap(Self.flows()["demo"])
        let answer = KopeesValue.object(["flow": flow, "campaignId": .null])
        XCTAssertEqual(try KopeesFlow(json: Data(answer.json.utf8)), try KopeesFlow(json: Data(flow.json.utf8)))
        XCTAssertThrowsError(try KopeesFlow(json: Data("{\"error\":\"Not found\"}".utf8)))
    }

    /// Whole flows, and thousands of flows with one thing changed: valid or not, and with the same defaults.
    func testFlowFormat() throws {
        let flows = try Self.flows()
        var count = 0
        for test in try Self.fixture("flow-cases").array! {
            let key = test.text("key")!
            let source = test["flow"] ?? flows[key]!
            let flow = try KopeesFlow(source)
            XCTAssertEqual(fingerprint(flow.json), test.text("result"), key)

            for mode in KopeesColorMode.allCases {
                var whole = flow.json.object!
                whole["theme"] = ColorModes.theme(of: flow.json, mode)
                whole["screens"] = .array(flow.screens.map { ColorModes.resolve(screen: $0, mode) })
                XCTAssertEqual(fingerprint(.object(whole)), test["modes"]?.text(mode.rawValue), "\(key) \(mode)")
                var plain = flow.json.object!
                plain["themes"] = nil
                XCTAssertEqual(fingerprint(ColorModes.theme(of: .object(plain), mode)), test["derived"]?.text(mode.rawValue), "\(key) \(mode)")
            }
            for (screen, images) in zip(flow.screens, test.list("images")) {
                let found = FlowImages.upcoming(flow, after: screen.text("id")!, .dark, base: "https://app.example.com/")
                XCTAssertEqual(found, Set(images.strings!), key)
            }
            for broken in test.list("broken") {
                let changed = change(source, broken["path"]!.array![...], to: broken["value"])
                let result = (try? KopeesFlow(changed)).map { fingerprint($0.json) }
                XCTAssertEqual(result, broken.text("result"), "\(key) \(broken["path"]!.json) = \(broken["value"]?.json ?? "nothing")")
                count += 1
            }
        }
        XCTAssertGreaterThan(count, 2000)
    }

    func testSessions() throws {
        let flows = try Self.flows()
        for (index, test) in try Self.fixture("logic-cases").list("sessions").enumerated() {
            let flow = try KopeesFlow(flows[test.text("key")!]!)
            var state = FlowSession(flow, attributes: ["plan": "pro"])
            for (number, step) in test.list("steps").enumerated() {
                let place = "session \(index), step \(number)"
                state.answers.merge(step["answers"]!.object!) { _, new in new }
                XCTAssertEqual(FlowEngine.isValid(flow.screen(state.screenId)!, state.answers), step.flag("valid"), place)
                state = step.flag("back") ? FlowEngine.back(state) : FlowEngine.advance(flow, state)
                XCTAssertEqual(state.screenId, step.text("at"), place)
                XCTAssertEqual(state.completed, step.flag("completed"), place)
                XCTAssertEqual(FlowEngine.progress(flow, state), step.num("progress")!, accuracy: 1e-9, place)
                XCTAssertEqual(fingerprint(.object(state.answers)), step.text("all"), place)
            }
        }
    }

    func testCalculations() throws {
        let cases = try XCTUnwrap(Self.fixture("logic-cases")["calculated"])
        let given = cases["given"]!.object!
        let json = cases["flow"]!
        for test in cases.list("formulas") {
            var fields = json.object!
            fields["calculations"] = .array([.object(["key": "x", "formula": test["formula"]!, "decimals": 4])])
            let found = Calculations.withResults(try KopeesFlow(.object(fields)), given)["calc.x"]
            XCTAssertEqual(found?.number, test.num("value"), test.text("formula")!)
        }
        let flow = try KopeesFlow(json)
        for test in cases.list("sets") {
            var state = FlowSession(flow)
            state.answers = test["answers"]!.object!
            XCTAssertEqual(Calculations.withResults(flow, state.answers, flow.screens[0]), test["shown"]!.object!)
            state = FlowEngine.advance(flow, state)
            XCTAssertEqual(state.screenId, test.text("at"))
            XCTAssertEqual(state.answers, test["all"]!.object!)
        }
        for test in cases.list("ranges") {
            let value = test["value"] ?? .null
            XCTAssertEqual(FlowEngine.matches(test["condition"]!, value == .null ? [:] : ["age": value], [:]), test.flag("result"), "\(test)")
        }
    }

    func testInteractions() throws {
        let cases = try Self.fixture("logic-cases")
        for (index, test) in cases.list("interactions").enumerated() {
            let interaction = Interaction(test["interaction"]!)
            XCTAssertEqual(interaction.end, test.text("end"))
            XCTAssertEqual(interaction.totalMs, test.num("totalMs"))
            XCTAssertEqual(interaction.sound?.url, test["sound"]?.text("url"))
            XCTAssertEqual(interaction.sound?.volume, test["sound"]?.num("volume"))
            XCTAssertEqual(interaction.sound?.delayMs, test["sound"]?.num("delayMs"))
            XCTAssertEqual(interaction.sound?.loops ?? false, test["sound"]?.flag("loop") ?? false)
            XCTAssertEqual(interaction.steps.map(\.target), test.list("times").map { $0.text("target")! })
            XCTAssertEqual(interaction.steps.map(\.startMs), test.list("times").map { $0.num("startMs")! })
            XCTAssertEqual(interaction.steps.map(\.endMs), test.list("times").map { $0.num("endMs")! })
            for pose in test.list("poses") {
                for (key, from) in [("rest", Pose.rest), ("from", Pose(x: 5, y: -5, scale: 0.5, rotate: 45, opacity: 80))] {
                    let found = interaction.pose(of: pose.text("target")!, at: pose.num("ms")!, from: from)
                    for (part, value) in [("x", found.x), ("y", found.y), ("scale", found.scale), ("rotate", found.rotate), ("opacity", found.opacity)] {
                        XCTAssertEqual(value, pose[key]!.num(part)!, accuracy: 1e-3, "interaction \(index), \(pose.text("target")!) at \(pose.num("ms")!): \(part)")
                    }
                }
            }
            let short = interaction.reduced(from: [:])
            XCTAssertLessThanOrEqual(short.totalMs, Interaction.reducedMs)
            for target in interaction.targets { XCTAssertEqual(short.pose(of: target, at: .infinity), interaction.pose(of: target, at: .infinity)) }
        }
        for test in cases.list("swipes") { XCTAssertEqual(Interaction.swipeDirection(test.num("dx")!, test.num("dy")!), test.text("direction")) }
        let screen = cases["answered"]!["screen"]!
        for (index, test) in cases["answered"]!.list("changes").enumerated() {
            let found = Interaction.forAnswer(in: Interaction.all(of: screen), on: screen, before: test["before"]!.object!, after: test["after"]!.object!)
            XCTAssertEqual(found?.id, test.text("id"), "change \(index)")
        }
        let flows = try Self.flows()
        for test in cases.list("opened") {
            let flow = try KopeesFlow(flows[test.text("key")!]!)
            let state = FlowEngine.open(flow, FlowSession(flow), test.text("screenId")!)
            XCTAssertEqual(state.screenId, test.text("at"))
            XCTAssertEqual(state.completed, test.flag("completed"))
            XCTAssertEqual(state.history, test["history"]!.strings)
        }
    }

    func testMotion() throws {
        for (index, run) in try Self.fixture("logic-cases").list("motion").enumerated() {
            var reader = MotionReader()
            for step in run.array! {
                let found = reader.read(x: step.num("x")!, y: step.num("y")!, z: step.num("z")!, atMs: step.num("atMs")!)
                XCTAssertEqual(found.shaken, step.flag("shaken"), "run \(index) at \(step.num("atMs")!)")
                XCTAssertEqual(found.tilt.x, step.num("tiltX")!, accuracy: 1e-5)
                XCTAssertEqual(found.tilt.y, step.num("tiltY")!, accuracy: 1e-5)
            }
        }
    }

    func testCopyAndConditions() throws {
        let cases = try Self.fixture("logic-cases")
        let given = cases["copy"]!
        let answers = given["answers"]!.object!, attributes = given["attributes"]!.object!
        let copy = FlowCopy(answers: answers, attributes: attributes, labels: given["labels"]!.object!.mapValues { $0.object!.mapValues { $0.string! } })
        for test in given.list("cases") {
            XCTAssertEqual(copy.fill(test.text("text")!), test.text("result"), test.text("text")!)
        }
        for test in cases.list("conditions") {
            XCTAssertEqual(FlowEngine.matches(test["condition"]!, answers, attributes), test.flag("result"), test["condition"]!.json)
        }
        for test in cases.list("numbers") {
            XCTAssertEqual(test.num("n")!.jsText, test.text("result"))
        }
    }

    func testNumberPickers() throws {
        for test in try Self.fixture("logic-cases").list("pickers") {
            let picker = NumberPicker(test["picker"]!)
            XCTAssertEqual(Double(picker.steps), test.num("steps"))
            for value in test.list("values") {
                let place = "\(test["picker"]!.json) \(value.json)"
                let number = picker.value(for: value["answer"])
                XCTAssertEqual(number, value.num("value")!, accuracy: 1e-9, place)
                XCTAssertEqual(Double(picker.step(of: number)), value.num("step"), place)
                for (alt, key) in [(false, "text"), (true, "alt")] {
                    let text = picker.text(number, alt: alt)
                    XCTAssertEqual(text.number, value[key]?.text("number"), place)
                    XCTAssertEqual(text.unit, value[key]?.text("unit"), place)
                }
                XCTAssertEqual(picker.sticker(at: number), value.text("sticker"), place)
            }
        }
    }

    func testDrawings() throws {
        let cases = try Self.fixture("logic-cases")
        for test in cases.list("patterns") {
            let shapes = Drawings.pattern(test.text("pattern")!, width: 393, height: 852, color: "#ABCDEF")
            XCTAssertEqual(Double(shapes.count), test.num("count"))
            assertClose(shapes.first, test["first"].flatMap(DrawnShape.init))
            assertClose(shapes.last, test["last"].flatMap(DrawnShape.init))
        }
        for test in cases.list("shapes") {
            let pieces = Shapes.pieces(of: test["shape"]!)
            let expected = test.list("result").compactMap(DrawnShape.init)
            XCTAssertEqual(pieces.count, expected.count)
            for (piece, other) in zip(pieces, expected) { assertClose(piece, other) }
            var shape = test["shape"]!.object!
            shape["gradient"] = .object(["kind": "solid", "color": "#FFFFFF"])
            XCTAssertEqual(Shapes.hasGradient(.object(shape)), test.flag("gradient"))
        }
        for test in cases.list("layers") {
            XCTAssertEqual(Shapes.layer(of: test["block"]!), test.num("result"))
        }
        for test in cases.list("paths") {
            let path = StickerPath(y: test["item"]!.num("y")!, size: test["item"]!.num("size")!, index: Int(test.num("index")!), motion: test.text("motion")!, speed: test.num("speed")!)
            let expected = test["result"]!
            XCTAssertEqual(path.duration * 1000, expected.num("duration")!, accuracy: 1e-5)
            XCTAssertEqual(path.phase, expected.num("phase")!, accuracy: 1e-5)
            XCTAssertEqual(path.sway, expected.num("sway")!, accuracy: 1e-5)
            XCTAssertEqual(path.turn, expected.num("turn")!, accuracy: 1e-5)
        }
        let files = cases["fonts"]!.list("files").map(FontFile.init)
        for test in cases["fonts"]!.list("cases") {
            XCTAssertEqual(Fonts.pick(files, test.text("family")!, test.num("weight")!, italic: test.flag("italic"))?.url, test.text("result"))
        }
        for test in cases.list("cased") {
            XCTAssertEqual(Fonts.inCase(test.text("text")!, test.text("case")), test.text("result"))
        }
        for test in cases.list("readable") {
            XCTAssertEqual(RGBA(hex: test.text("color")!).readableText, test.text("result"))
        }
        for test in cases.list("kinds") {
            XCTAssertEqual(Drawings.kind(of: test.text("sticker")!).rawValue, test.text("result"), test.text("sticker")!)
            XCTAssertEqual(Drawings.isCutout(test.text("sticker")!), test.flag("cutout"), test.text("sticker")!)
        }
        for test in cases.list("drift") {
            let order = Drawings.driftOrder(Array(0..<Int(test.num("n")!)), lane: Int(test.num("lane")!), least: 4)
            XCTAssertEqual(order.map(Double.init), test.list("result").compactMap(\.number))
        }
        // The first twelve stickers, in core's order, which a dictionary doesn't keep.
        let edges = Drawings.stickers.values.map { shapes in shapes.filter { !$0.inner }.map { $0.grown(by: 4.5, color: "#FFFFFF") } }
        for test in cases.list("grown") {
            let expected = test.array!.compactMap(DrawnShape.init)
            XCTAssertTrue(edges.contains { edge in edge.count == expected.count && zip(edge, expected).allSatisfy { numbers($0, near: $1) } })
        }
    }

    private func numbers(of shape: DrawnShape) -> [Double] {
        let own: [Double]
        switch shape.kind {
        case .oval(let cx, let cy, let rx, let ry): own = [1, cx, cy, rx, ry]
        case .rect(let x, let y, let width, let height, let corners): own = [2, x, y, width, height] + corners
        case .triangle(let x, let y, let length, let base): own = [3, x, y, length, base]
        case .line(let points, let width): own = [4, width] + points.flatMap { [Double($0.x), Double($0.y)] }
        }
        return own + [shape.opacity, shape.rotate, shape.strokeWidth]
    }

    private func numbers(_ a: DrawnShape, near b: DrawnShape) -> Bool {
        let a1 = numbers(of: a), b1 = numbers(of: b)
        return a.fill == b.fill && a.stroke == b.stroke && a1.count == b1.count && zip(a1, b1).allSatisfy { abs($0 - $1) < 1e-4 }
    }

    private func assertClose(_ a: DrawnShape?, _ b: DrawnShape?, line: UInt = #line) {
        guard let a, let b else { return XCTAssertEqual(a == nil, b == nil, line: line) }
        XCTAssertTrue(numbers(a, near: b), "\(a) isn't \(b)", line: line)
    }
}
