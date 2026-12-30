#if canImport(UIKit)
import ImageIO
import SwiftUI

/// Loads pictures once, and keeps them for the screens that follow.
final class ImageStore: @unchecked Sendable {
    static let shared = ImageStore()

    private let ready = NSCache<NSString, UIImage>()
    private let session: URLSession
    private let lock = NSLock()
    private var loading: [String: Task<UIImage?, Never>] = [:]

    private init() {
        ready.totalCostLimit = 80_000_000
        let settings = URLSessionConfiguration.default
        settings.urlCache = URLCache(memoryCapacity: 4_000_000, diskCapacity: 100_000_000, directory: nil)
        session = URLSession(configuration: settings)
    }

    func now(_ address: String) -> UIImage? { ready.object(forKey: address as NSString) }

    @discardableResult
    func load(_ address: String) async -> UIImage? {
        if let image = now(address) { return image }
        let task = lock.withLock { () -> Task<UIImage?, Never> in
            if let running = loading[address] { return running }
            let task = Task.detached(priority: .userInitiated) { await self.fetch(address) }
            loading[address] = task
            return task
        }
        let image = await task.value
        lock.withLock { loading[address] = nil }
        return image
    }

    private func fetch(_ address: String) async -> UIImage? {
        guard let url = URL(string: address), let (data, response) = try? await session.data(from: url),
              (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true,
              let image = Self.decode(data) else { return nil }
        ready.setObject(image, forKey: address as NSString, cost: Int(image.size.width * image.size.height * 4))
        return image
    }

    /// Decoded here, off the main thread, and no bigger than a phone can show.
    private static func decode(_ data: Data) -> UIImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true, kCGImageSourceThumbnailMaxPixelSize: 2600,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary).map { UIImage(cgImage: $0) }
    }
}

/// A picture from the web. Empty until it's there, and when it can't be loaded.
struct RemoteImage: View {
    let url: String
    /// Cut off to fill its frame, or shown whole.
    var fills: Bool
    @State private var loaded: (url: String, image: UIImage)?

    var body: some View {
        PictureView(image: loaded?.url == url ? loaded?.image : ImageStore.shared.now(url), fills: fills)
            .task(id: url) {
                if let image = await ImageStore.shared.load(url), !Task.isCancelled { loaded = (url, image) }
            }
    }
}

/// An icon from a flow's `iconUrl`, in one color. `glyph` stands in for a picture that is late or can't be loaded.
struct IconView: View {
    let url: String?
    let glyph: String?
    let size: Double
    let color: RGBA
    @State private var loaded: (url: String, image: UIImage)?
    @State private var late: String?

    var body: some View {
        if let url {
            let image = loaded?.url == url ? loaded?.image : ImageStore.shared.now(url)
            ZStack {
                if let image {
                    Image(uiImage: image).renderingMode(.template).resizable().aspectRatio(contentMode: .fit).foregroundColor(color.color)
                } else if late == url, let glyph {
                    FlowText(glyph, size: size, color: color).fixedSize()
                }
            }
            .frame(width: size, height: size)
            .task(id: url) {
                if let image = await ImageStore.shared.load(url) {
                    if !Task.isCancelled { loaded = (url, image) }
                } else if !Task.isCancelled { late = url }
            }
            .task(id: url) {
                // Before that people see nothing, so the built-in icon doesn't flash.
                try? await Task.sleep(nanoseconds: 600_000_000)
                if !Task.isCancelled { late = url }
            }
        } else if let glyph {
            FlowText(glyph, size: size, color: color)
        }
    }
}

private struct PictureView: View {
    let image: UIImage?
    let fills: Bool

    /// Stands in until the picture is there. In a row that drifts, SwiftUI doesn't show views that are added later.
    private static let empty = UIGraphicsImageRenderer(size: CGSize(width: 1, height: 1)).image { _ in }

    var body: some View {
        Color.clear.overlay {
            Image(uiImage: image ?? Self.empty).resizable().aspectRatio(contentMode: fills ? .fill : .fit)
        }
        .clipped()
    }
}

/// A picture, drawing, emoji, icon or animation in a flow.
struct MediaView: View {
    let media: KopeesValue
    let context: FlowContext

    var body: some View {
        let width = media.num("width") ?? 0, height = media.num("height") ?? 0
        let corners = RoundedRectangle(cornerRadius: context.theme.radius, style: .circular)
        switch media.text("kind") {
        case "emoji":
            FlowText(media.text("value") ?? "", size: 48, color: context.theme.textPrimary)
        case "icon3d":
            Icon3D(name: media.text("name") ?? "", size: media.num("size") ?? 88)
        case "illustration":
            IllustrationView(name: media.text("name") ?? "", height: media.num("height") ?? 160, context: context)
        case "image_url":
            let address = FlowImages.address(media.text("url") ?? "", resized: media.flag("cacheWithNextImage"), by: context.options.nextImageBaseURL, width: width * 2)
            let fills = media.text("fit") != "contain"
            ZStack {
                RemoteImage(url: address, fills: fills)
                if let video = media["video"] { VideoLayer(video: video, picture: address, fills: fills) }
            }
            .frame(width: width, height: height)
            .clipShape(corners)
            .described(media.text("alt"))
        case "device_asset":
            if let image = context.options.image(media.text("assetKey") ?? "") {
                PictureView(image: image, fills: false).frame(width: width, height: height).clipShape(corners).described(media.text("alt"))
            }
        case "lottie_url", "lottie_asset":
            AnimationView(media: media, height: height, player: context.options.lottie)
        default: EmptyView()
        }
    }
}

private extension View {
    /// VoiceOver reads the description, or skips a picture without one.
    @ViewBuilder func described(_ text: String?) -> some View {
        if let text, !text.isEmpty {
            accessibilityElement(children: .ignore).accessibilityLabel(text).accessibilityAddTraits(.isImage)
        } else {
            accessibilityHidden(true)
        }
    }
}

private struct Icon3D: View {
    let name: String
    let size: Double

    private static let emoji = [
        "rocket": "🚀", "shield": "🛡️", "sparkle": "✨", "trophy": "🏆", "bell": "🔔", "brain": "🧠",
        "flame": "🔥", "heart": "🤍", "compass": "🧭", "crown": "👑", "chart": "📈", "lock": "🔒",
    ]

    var body: some View {
        let colors = Drawings.icons3d[name]
        let color = { (key: String) in RGBA(hex: colors?.text(key) ?? "#888888") }
        let shape = RoundedRectangle(cornerRadius: (size * 0.28).rounded(), style: .circular)
        Text(Self.emoji[name] ?? "✨")
            .font(.system(size: (size * 0.5).rounded()))
            .frame(width: size, height: size)
            .background(shape.fill(LinearGradient(colors: [color("from").color, color("to").color], startPoint: .topLeading, endPoint: .bottomTrailing)))
            .overlay(shape.strokeBorder(color("edge").opacity(0.45).color, lineWidth: 1.5))
            .accessibilityHidden(true)
    }
}

/// A full-screen picture behind a screen, with a shade so text on it can be read.
struct BackgroundMedia: View {
    let background: KopeesValue
    let options: KopeesOptions

    var body: some View {
        let media = background["media"]
        let blur = background.num("blurPx") ?? 0
        let shade = background.num("overlayOpacity") ?? 0
        ZStack {
            Group {
                if background.list("layers").isEmpty { whole(media, blur) } else { BackgroundLayers(layers: background.list("layers")) { whole(media, blur) } }
            }
            .blur(radius: blur, opaque: true)
            if shade > 0 {
                // Light at the top, so the picture shows, and full strength at the bottom, behind the text.
                LinearGradient(colors: [.black.opacity(max(0.12, shade / 100 * 0.55)), .black.opacity(shade / 100)], startPoint: .top, endPoint: .bottom)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// The picture in one piece.
    @ViewBuilder private func whole(_ media: KopeesValue?, _ blur: Double) -> some View {
        if media?.text("kind") == "image_url" {
            let address = FlowImages.address(media?.text("url") ?? "", resized: media?.flag("cacheWithNextImage") ?? false, by: options.nextImageBaseURL, width: FlowImages.backgroundWidth)
            RemoteImage(url: address, fills: true)
            // Like the other SDKs, a blurred background keeps still.
            if blur <= 0, let video = media?["video"] { VideoLayer(video: video, picture: address) }
        } else if media?.text("kind") == "device_asset", let image = options.image(media?.text("assetKey") ?? "") {
            PictureView(image: image, fills: true)
        }
    }
}
#endif
