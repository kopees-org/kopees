// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "Kopees",
    // macOS only so the logic can be tested without a simulator: `swift test`.
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "Kopees", targets: ["Kopees"])],
    targets: [
        .target(name: "Kopees"),
        .testTarget(name: "KopeesTests", dependencies: ["Kopees"], resources: [.copy("Fixtures")]),
    ]
)
