#if canImport(UIKit)
import CoreMotion
import SwiftUI

/// Listens to how the phone moves, only on screens that use it. iOS asks people nothing for this.
@MainActor
final class PhoneMotion: ObservableObject {
    @Published private(set) var tilt = MotionReader.Tilt()
    private let manager = CMMotionManager()
    private var reader = MotionReader()

    func listen(shake: (() -> Void)?, tilts: Bool) {
        stop()
        guard shake != nil || tilts, manager.isAccelerometerAvailable else { return }
        manager.accelerometerUpdateInterval = 1 / 50
        manager.startAccelerometerUpdates(to: .main) { [weak self] data, _ in
            guard let data else { return }
            MainActor.assumeIsolated {
                guard let self else { return }
                // The signs are the opposite of Android's.
                let found = self.reader.read(x: -data.acceleration.x, y: -data.acceleration.y, z: -data.acceleration.z, atMs: data.timestamp * 1000)
                if tilts { self.tilt = found.tilt }
                if found.shaken { shake?() }
            }
        }
    }

    func stop() {
        manager.stopAccelerometerUpdates()
        reader = MotionReader()
        if tilt != .init() { tilt = .init() }
    }
}

private struct PhoneMotionKey: EnvironmentKey { static let defaultValue: PhoneMotion? = nil }

extension EnvironmentValues {
    var phoneMotion: PhoneMotion? {
        get { self[PhoneMotionKey.self] }
        set { self[PhoneMotionKey.self] = newValue }
    }
}

extension View {
    /// Moves this when the phone is tilted, by `amount` percent of the screen's width. With `covers`, its edges stay out of sight.
    func tilted(by amount: Double?, width: CGFloat, covers: Bool = false) -> some View { modifier(Tilted(amount: amount ?? 0, width: width, covers: covers)) }
}

private struct Tilted: ViewModifier {
    let amount: Double
    let width: CGFloat
    let covers: Bool
    @Environment(\.phoneMotion) private var motion

    func body(content: Content) -> some View {
        if let motion, amount != 0 { Follower(motion: motion, reach: amount / 100 * width, scale: covers ? 1 + 2 * abs(amount) / 100 : 1, content: content) } else { content }
    }

    private struct Follower<Inner: View>: View {
        @ObservedObject var motion: PhoneMotion
        let reach: Double
        let scale: Double
        let content: Inner

        var body: some View { content.scaleEffect(scale).offset(x: motion.tilt.x * reach, y: motion.tilt.y * reach) }
    }
}
#endif
