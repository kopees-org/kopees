import Foundation

/// Where the last flow is kept, for the next time the phone is offline. Called off the main thread.
public protocol KopeesStorage: Sendable {
    func read(_ key: String) -> Data?
    func write(_ data: Data, for key: String)
}

/// Keeps flows in the app's Caches folder. The system may clear it when the phone is full.
public struct KopeesFileStorage: KopeesStorage {
    private let folder: URL?

    public init() {
        folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?.appendingPathComponent("Kopees", isDirectory: true)
    }

    private func file(_ key: String) -> URL? { folder?.appendingPathComponent(key.urlComponent + ".json") }

    public func read(_ key: String) -> Data? { file(key).flatMap { try? Data(contentsOf: $0) } }

    public func write(_ data: Data, for key: String) {
        guard let folder, let file = file(key) else { return }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? data.write(to: file, options: .atomic)
    }
}
