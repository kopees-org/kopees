#if canImport(UIKit)
import AVFoundation
import UIKit

/// Plays the sounds of a flow. Silent mode silences them, and they never stop the music someone listens to.
@MainActor
final class SoundPlayer {
    private var loops: [String: AVAudioPlayer] = [:]
    private var waitingLoops: [Task<Void, Never>] = []
    private var waiting: [Task<Void, Never>] = []
    private var observer: NSObjectProtocol?

    init() {
        // iOS pauses them when the app goes to the background.
        observer = NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.loops.values.forEach { $0.play() } }
        }
    }

    deinit {
        if let observer { NotificationCenter.default.removeObserver(observer) }
        for task in waitingLoops + waiting { task.cancel() }
    }

    private static func file(_ address: String) async -> URL? {
        let type = URL(string: address)?.pathExtension.lowercased() ?? ""
        return await MediaFiles.file(address, in: "kopees-sounds", type: type.isEmpty ? "m4a" : type)
    }

    /// Loads sounds, so they start at once when they're needed.
    func load(_ sounds: [Interaction.Sound]) {
        for sound in sounds { Task { _ = await Self.file(sound.url) } }
    }

    func play(_ sound: Interaction.Sound) {
        guard !sound.loops || loops[sound.url] == nil else { return }
        let asked = Date()
        let task = Task { [weak self] in
            guard let file = await Self.file(sound.url) else { return }
            let early = sound.delayMs / 1000 + asked.timeIntervalSinceNow
            if early > 0 { try? await Task.sleep(nanoseconds: UInt64(early * 1_000_000_000)) }
            // The sound of a tap is no use long after the tap.
            guard !Task.isCancelled, sound.loops || early > -1.5, let player = try? AVAudioPlayer(contentsOf: file) else { return }
            // What an app has when it chose nothing. It would stop other apps' music.
            let session = AVAudioSession.sharedInstance()
            if session.category == .soloAmbient { try? session.setCategory(.ambient) }
            player.volume = Float(sound.volume)
            player.numberOfLoops = sound.loops ? -1 : 0
            guard player.play() else { return }
            if sound.loops {
                self?.loops[sound.url] = player
            } else {
                // Kept until its end, also when the next screen is there.
                Task {
                    try? await Task.sleep(nanoseconds: UInt64((player.duration + 0.2) * 1_000_000_000))
                    player.stop()
                }
            }
        }
        if sound.loops { waitingLoops.append(task) } else { waiting.append(task) }
    }

    /// People leave the screen: what goes on by itself ends.
    func leaveScreen() {
        waitingLoops.forEach { $0.cancel() }
        waitingLoops = []
        loops.values.forEach { $0.stop() }
        loops = [:]
    }

    /// The flow is gone: nothing more starts.
    func close() {
        leaveScreen()
        waiting.forEach { $0.cancel() }
        waiting = []
    }
}
#endif
