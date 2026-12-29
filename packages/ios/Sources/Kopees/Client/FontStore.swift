import CoreText
import CryptoKit
import Foundation

/// A font file that is ready to draw with.
struct LoadedFont: Equatable, @unchecked Sendable {
    let file: FontFile
    let descriptor: CTFontDescriptor
}

/// Downloads font files once and keeps them on the phone. The fonts stay out of the app's own list, so
/// they can't get in the way of its fonts.
final class FontStore: @unchecked Sendable {
    static let shared = FontStore()
    private static let maxBytes = 10_000_000

    private let session: URLSession
    private let folder: URL?
    private let lock = NSLock()
    private var loading: [String: Task<CTFontDescriptor?, Never>] = [:]

    init(session: URLSession = .shared, folder: URL? = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?.appendingPathComponent("KopeesFonts", isDirectory: true)) {
        (self.session, self.folder) = (session, folder)
    }

    func load(_ file: FontFile) async -> LoadedFont? {
        let task = lock.withLock { () -> Task<CTFontDescriptor?, Never> in
            if let running = loading[file.url] { return running }
            let task = Task.detached(priority: .userInitiated) { await self.fetch(file.url) }
            loading[file.url] = task
            return task
        }
        guard let descriptor = await task.value else {
            // Another try the next time a flow needs it.
            lock.withLock { loading[file.url] = nil }
            return nil
        }
        return LoadedFont(file: file, descriptor: descriptor)
    }

    private func fetch(_ address: String) async -> CTFontDescriptor? {
        let name = SHA256.hash(data: Data(address.utf8)).map { String(format: "%02x", $0) }.joined()
        let saved = folder?.appendingPathComponent(name)
        if let saved, let data = try? Data(contentsOf: saved), let font = Self.read(data) { return font }
        guard let url = URL(string: address), let (data, response) = try? await session.data(from: url),
              (response as? HTTPURLResponse).map({ (200..<300).contains($0.statusCode) }) ?? true,
              data.count <= Self.maxBytes, let font = Self.read(data) else { return nil }
        if let folder, let saved {
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try? data.write(to: saved, options: .atomic)
        }
        return font
    }

    private static func read(_ data: Data) -> CTFontDescriptor? {
        (CTFontManagerCreateFontDescriptorsFromData(data as CFData) as? [CTFontDescriptor])?.first
    }
}
