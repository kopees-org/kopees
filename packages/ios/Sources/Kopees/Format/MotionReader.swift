import Foundation

/// Finds shakes and tilts in what the phone's sensor says. The same numbers as `packages/core/src/motion.ts`.
struct MotionReader {
    struct Tilt: Equatable {
        /// 1 when the right side is down.
        var x = 0.0
        /// 1 when the top leans back.
        var y = 0.0
    }

    private var jolts: [Double] = []
    private var quietUntil = -Double.infinity
    private var last: Double?
    private var now = Tilt()
    private var middle = Tilt()

    /// How the phone is pulled, in g, with Android's signs: upright and still is y 1.
    mutating func read(x: Double, y: Double, z: Double, atMs: Double) -> (shaken: Bool, tilt: Tilt) {
        var shaken = false
        if abs((x * x + y * y + z * z).squareRoot() - 1) > 1.2, atMs >= quietUntil, atMs - (jolts.last ?? -.infinity) >= 80 {
            jolts = jolts.filter { atMs - $0 < 1000 } + [atMs]
            if jolts.count >= 3 {
                shaken = true
                jolts = []
                quietUntil = atMs + 1000
            }
        }
        let angle = Tilt(x: -asin(Self.clamp(x)), y: atan2(z, max(0, y)))
        let passed = last.map { max(0, atMs - $0) } ?? .infinity
        last = atMs
        for axis in [\Tilt.x, \Tilt.y] {
            now[keyPath: axis] += (angle[keyPath: axis] - now[keyPath: axis]) * (1 - exp(-passed / 100))
            middle[keyPath: axis] += (now[keyPath: axis] - middle[keyPath: axis]) * (1 - exp(-passed / 4000))
        }
        let full = 20 * Double.pi / 180
        return (shaken, Tilt(x: Self.clamp((now.x - middle.x) / full), y: Self.clamp((now.y - middle.y) / full)))
    }

    private static func clamp(_ value: Double) -> Double { min(1, max(-1, value)) }

    /// Whether something on the screen moves when the phone is tilted.
    static func followsTilt(_ screen: KopeesValue) -> Bool {
        ((screen["backgroundMedia"]?.list("layers") ?? []) + (screen["decor"]?.list("items") ?? [])).contains { ($0.num("tilt") ?? 0) != 0 }
    }
}
