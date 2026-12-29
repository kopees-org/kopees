#if canImport(UIKit)
import AVFoundation
import CryptoKit
import SwiftUI

/// Loads videos and sounds once. They play from a file, so a loop doesn't load them again.
enum MediaFiles {
    private static let largest = 20_000_000
    private static let fresh: TimeInterval = 7 * 24 * 60 * 60
    private static let kept = 10

    static func file(_ address: String, in place: String = "kopees-videos", type: String = "mp4") async -> URL? {
        guard let url = URL(string: address), let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return nil }
        let folder = caches.appendingPathComponent(place, isDirectory: true)
        let name = SHA256.hash(data: Data(address.utf8)).prefix(16).map { String(format: "%02x", $0) }.joined()
        let file = folder.appendingPathComponent(name + "." + type)
        if let age = modified(file).map({ -$0.timeIntervalSinceNow }), age < fresh { return file }
        if let (loaded, response) = try? await URLSession.shared.download(from: url),
           (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true,
           let size = try? loaded.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= largest {
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? FileManager.default.removeItem(at: file)
            try? FileManager.default.moveItem(at: loaded, to: file)
            try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: file.path)
            tidy(folder)
        }
        return FileManager.default.fileExists(atPath: file.path) ? file : nil
    }

    private static func modified(_ file: URL) -> Date? {
        (try? FileManager.default.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date
    }

    /// The oldest go when there are too many.
    private static func tidy(_ folder: URL) {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        for file in files.sorted(by: { (modified($0) ?? .distantPast) > (modified($1) ?? .distantPast) }).dropFirst(kept) {
            try? FileManager.default.removeItem(at: file)
        }
    }

    /// Only the video's pictures. With its sound, playing would stop the music someone is listening to.
    static func silent(_ file: URL) async -> AVPlayerItem? {
        let asset = AVURLAsset(url: file), pictures = AVMutableComposition()
        guard let from = try? await asset.loadTracks(withMediaType: .video).first,
              let (length, turn) = try? await from.load(.timeRange, .preferredTransform),
              let to = pictures.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid),
              (try? to.insertTimeRange(length, of: from, at: .zero)) != nil else { return nil }
        to.preferredTransform = turn
        return AVPlayerItem(asset: pictures)
    }
}

/// The video of a picture, over it. It starts to load once the picture is there, so it never takes
/// bandwidth from what people see first. Without it, or when nothing should move, the picture stays.
struct VideoLayer: View {
    let video: KopeesValue
    let picture: String
    var fills = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var loaded: (address: String, item: AVPlayerItem)?

    var body: some View {
        let address = video.text("url") ?? ""
        ZStack {
            Color.clear
            if !reduceMotion, let loaded, loaded.address == address {
                PlayerView(item: loaded.item, loops: video.flag("loop"), fills: fills).id(ObjectIdentifier(loaded.item))
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
        .task(id: reduceMotion ? "" : address) {
            guard !reduceMotion, loaded?.address != address else { return }
            await ImageStore.shared.load(picture)
            guard !Task.isCancelled, let file = await MediaFiles.file(address), let item = await MediaFiles.silent(file), !Task.isCancelled else { return }
            loaded = (address, item)
        }
    }
}

/// Shows nothing until the first frame is there, so the picture under it shows.
private struct PlayerView: UIViewRepresentable {
    let item: AVPlayerItem
    let loops: Bool
    let fills: Bool

    func makeUIView(context: Context) -> PlayerSurface { PlayerSurface(item: item, loops: loops, fills: fills) }
    func updateUIView(_ view: PlayerSurface, context: Context) {}
    static func dismantleUIView(_ view: PlayerSurface, coordinator: ()) { view.stop() }
}

private final class PlayerSurface: UIView {
    private let player = AVQueuePlayer()
    private var looper: AVPlayerLooper?

    override class var layerClass: AnyClass { AVPlayerLayer.self }

    init(item: AVPlayerItem, loops: Bool, fills: Bool) {
        super.init(frame: .zero)
        player.isMuted = true
        player.preventsDisplaySleepDuringVideoPlayback = false
        if loops {
            looper = AVPlayerLooper(player: player, templateItem: item)
        } else {
            // Stays on its last frame.
            player.actionAtItemEnd = .pause
            player.insert(item, after: nil)
        }
        if let layer = layer as? AVPlayerLayer {
            layer.player = player
            layer.videoGravity = fills ? .resizeAspectFill : .resizeAspect
        }
        // iOS pauses it when the app goes to the background.
        NotificationCenter.default.addObserver(self, selector: #selector(play), name: UIApplication.didBecomeActiveNotification, object: nil)
        play()
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { nil }

    @objc private func play() { player.play() }

    func stop() {
        looper?.disableLooping()
        player.pause()
        player.removeAllItems()
    }
}

/// An animation, with its still picture until the file can be loaded, and in its place when nothing should move.
struct AnimationView: View {
    let media: KopeesValue
    let height: Double
    let player: ((KopeesLottie) -> AnyView)?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var loaded: String?

    var body: some View {
        let address = media.text("url"), still = media.text("stillUrl")
        let waits = still != nil && address != nil && player != nil && !reduceMotion
        Group {
            if let still, reduceMotion || player == nil || (waits && loaded != address) {
                RemoteImage(url: still, fills: false).frame(maxWidth: .infinity).frame(height: height).accessibilityHidden(true)
            } else if let player {
                player(KopeesLottie(
                    url: address.flatMap(URL.init(string:)), asset: media.text("assetKey"),
                    loop: media.flag("loop") && !reduceMotion, speed: media.num("speed") ?? 1, height: height
                ))
            }
        }
        .task(id: waits ? address : nil) {
            // Players don't say when a file fails, so ask for it first.
            guard waits, loaded != address, let address, let url = URL(string: address),
                  let (_, response) = try? await URLSession.shared.data(from: url),
                  (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true, !Task.isCancelled else { return }
            loaded = address
        }
    }
}
#endif
