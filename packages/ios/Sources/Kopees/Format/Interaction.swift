import Foundation

/// How far something is from its own place, size, angle and opacity.
struct Pose: Equatable {
    /// Percent of the screen's width and height.
    var x = 0.0, y = 0.0
    var scale = 1.0
    var rotate = 0.0
    /// Percent.
    var opacity = 100.0

    static let rest = Pose()
}

/// Movements after a tap or when a screen opens. The same times and places as `packages/core/src/interactions.ts`.
struct Interaction: Equatable {
    struct Step: Equatable {
        /// `block:title`, `sticker:sun`, `layer:sun` or `cta`.
        let target: String
        var x, y, scale, rotate, opacity: Double?
        let easing: String
        let startMs, endMs: Double
    }

    struct Sound: Equatable {
        let url: String
        /// From 0 to 1.
        let volume: Double
        let delayMs: Double
        /// Goes on until people leave the screen.
        let loops: Bool

        /// Nil when there is none, or its source is neither a name nor an https address.
        init?(_ json: KopeesValue?) {
            guard let json, let source = json.text("source"), let url = Sound.url(source) else { return nil }
            (self.url, volume, delayMs, loops) = (url, min(100, max(0, json.num("volume") ?? 100)) / 100, json.num("delayMs") ?? 0, json.flag("loop"))
        }

        private static func url(_ source: String) -> String? {
            if source.hasPrefix("https://") { return source }
            guard source.range(of: "^[a-z][a-z0-9_]*$", options: .regularExpression) != nil else { return nil }
            return "https://cdn.jsdelivr.net/gh/kopees-org/kopees@main/packages/core/sounds/\(source).m4a"
        }
    }

    /// Cut off here, so nobody waits longer for the next screen.
    static let longestMs = 20_000.0
    /// How long it takes with "Reduce Motion" on.
    static let reducedMs = 220.0

    let id: String
    let on: String
    let tapId: String?
    let label: String?
    let direction, value: String?
    let screenId: String?
    let sound: Sound?
    /// What happens after the last step.
    let end: String
    private(set) var steps: [Step] = []
    private(set) var totalMs = 0.0

    init(_ json: KopeesValue) {
        id = json.text("id") ?? ""
        on = json.text("on") ?? "tap"
        (tapId, label, screenId) = (json.text("tapId"), json.text("label"), json.text("screenId"))
        (direction, value) = (json.text("direction"), json.text("value"))
        sound = Sound(json["sound"])
        let then = json.text("then") ?? "none"
        // The main button always goes on, so nobody gets stuck.
        end = on == "cta" && then == "none" ? "next" : then
        var groupStart = 0.0
        for step in json.list("steps") {
            if !step.flag("withPrevious") { groupStart = totalMs }
            let start = min(Interaction.longestMs, groupStart + (step.num("delayMs") ?? 0))
            let stop = min(Interaction.longestMs, start + (step.num("durationMs") ?? 400))
            totalMs = max(totalMs, stop)
            let kind = step.text("kind") ?? ""
            steps.append(Step(
                target: kind == "cta" ? "cta" : "\(kind):\(step.text("id") ?? "")", x: step.num("x"), y: step.num("y"), scale: step.num("scale"),
                rotate: step.num("rotate"), opacity: step.num("opacity"), easing: step.text("easing") ?? "ease_in_out", startMs: start, endMs: stop
            ))
        }
    }

    static func all(of screen: KopeesValue) -> [Interaction] { screen.list("interactions").map(Interaction.init) }

    /// How long a finger stays down before it counts as a long press.
    static let holdSeconds = 0.5

    /// Which way a finger went, or nil when it was too short or too slanted to be a swipe. In points.
    static func swipeDirection(_ dx: Double, _ dy: Double) -> String? {
        let far = max(abs(dx), abs(dy)), near = min(abs(dx), abs(dy))
        if far < 48 || far < near * 1.5 { return nil }
        if far == abs(dx) { return dx > 0 ? "right" : "left" }
        return dy > 0 ? "down" : "up"
    }

    /// The interaction that a changed answer starts. With a `value`, only when that option was just picked.
    static func forAnswer(in all: [Interaction], on screen: KopeesValue, before: [String: KopeesValue], after: [String: KopeesValue]) -> Interaction? {
        all.first { each in
            // Typed text and numbers change with every key, so they start nothing.
            guard each.on == "answer", let block = screen.list("blocks").first(where: { $0.text("id") == each.tapId }), block.text("type") != "text_input",
                  let key = block.text("answerKey"), let answer = after[key] else { return false }
            guard let value = each.value else { return answer != before[key] }
            return picks(answer, value) && !(before[key].map { picks($0, value) } ?? false)
        }
    }

    private static func picks(_ answer: KopeesValue, _ value: String) -> Bool {
        if let bool = answer.bool { return String(bool) == value }
        return answer.string == value || answer.strings?.contains(value) == true
    }

    var targets: Set<String> { Set(steps.map(\.target)) }

    /// For "Reduce Motion": things don't travel, they fade to how they end.
    func reduced(from poses: [String: Pose]) -> Interaction {
        var short = self
        short.totalMs = min(Interaction.reducedMs, totalMs)
        short.steps = targets.flatMap { target -> [Step] in
            let end = pose(of: target, at: .infinity, from: poses[target] ?? .rest)
            return [
                Step(target: target, x: end.x, y: end.y, scale: end.scale, rotate: end.rotate, easing: "linear", startMs: 0, endMs: 0),
                Step(target: target, opacity: end.opacity, easing: "linear", startMs: 0, endMs: short.totalMs),
            ]
        }
        return short
    }

    /// Where a target is at a moment. `from` is where it was when the interaction started.
    func pose(of target: String, at ms: Double, from: Pose = .rest) -> Pose {
        let own = steps.enumerated().filter { $0.element.target == target && $0.element.startMs <= ms }
            .sorted { ($0.element.startMs, $0.offset) < ($1.element.startMs, $1.offset) }.map(\.element)
        func place(_ key: KeyPath<Step, Double?>, _ start: Double) -> Double {
            let moves = own.filter { $0[keyPath: key] != nil }
            var value = start
            for (index, step) in moves.enumerated() {
                // A later step takes over from wherever this one got to.
                let until = index + 1 < moves.count ? min(ms, moves[index + 1].startMs) : ms
                let part = step.endMs > step.startMs ? (until - step.startMs) / (step.endMs - step.startMs) : 1
                value += (step[keyPath: key]! - value) * Interaction.progress(step.easing, part)
            }
            return value
        }
        return Pose(
            x: place(\.x, from.x), y: place(\.y, from.y), scale: max(0, place(\.scale, from.scale)), rotate: place(\.rotate, from.rotate),
            // A spring may go past its end, but nothing is less than invisible.
            opacity: min(100, max(0, place(\.opacity, from.opacity)))
        )
    }

    /// How far a step has moved when this part of its time is over.
    static func progress(_ easing: String, _ part: Double) -> Double {
        if part <= 0 { return 0 }
        if part >= 1 { return 1 }
        let (x1, y1, x2, y2): (Double, Double, Double, Double)
        switch easing {
        case "ease_out": (x1, y1, x2, y2) = (0.16, 1, 0.3, 1)
        case "spring": (x1, y1, x2, y2) = (0.34, 1.56, 0.64, 1)
        case "linear": return part
        default: (x1, y1, x2, y2) = (0.45, 0, 0.55, 1)
        }
        func at(_ a: Double, _ b: Double, _ t: Double) -> Double { 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t }
        var low = 0.0, high = 1.0
        for _ in 0..<24 {
            let middle = (low + high) / 2
            if at(x1, x2, middle) < part { low = middle } else { high = middle }
        }
        return at(y1, y2, (low + high) / 2)
    }
}
