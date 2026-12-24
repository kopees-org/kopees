import Kopees
import SwiftUI

@main
struct KopeesDemoApp: App {
    @StateObject private var demo = Demo()

    var body: some Scene {
        WindowGroup {
            ZStack {
                if let showing = demo.showing {
                    OnboardingScreen(showing: showing, demo: demo).id(showing.id)
                } else {
                    PanelView(demo: demo)
                }
            }
            .onAppear { demo.openFromLaunchArguments() }
        }
    }
}

/// The part to copy into your own app.
struct OnboardingScreen: View {
    let showing: Demo.Showing
    @ObservedObject var demo: Demo

    var body: some View {
        KopeesOnboarding(
            placement: showing.placement, userId: demo.userId, fallback: showing.fallback,
            configuration: KopeesConfiguration(apiURL: showing.apiURL, timeout: showing.timeout, debug: true),
            options: options
        ) { result in
            demo.finished(result)
        }
        .overlay(alignment: .leading) {
            // Half-way down the edge, so it never covers the flow's own buttons.
            Button { demo.close("Closed the flow") } label: {
                Image(systemName: "xmark").font(.caption.bold()).foregroundStyle(.white).frame(width: 26, height: 44)
                    .background(.black.opacity(0.35), in: UnevenCorners())
            }
            .accessibilityLabel("Close the demo flow")
            .opacity(demo.isPlain ? 0 : 1)
        }
    }

    private var options: KopeesOptions {
        var options = KopeesOptions()
        options.colorMode = demo.appearance.mode
        options.attributes = ["platform": "ios"]
        options.requestPermission = { [demo] in await Permissions.ask($0, demo) }
        options.customScreens = ["NativePromo": { AnyView(NativePromo(screen: $0)) }]
        options.onColorModeChange = { [demo] in demo.log("Color mode: \($0.rawValue)") }
        options.onScreenTiming = { [demo] in demo.log("Screen \($0.screenId) ready in \($0.readyMs) ms\($0.first ? " (\($0.source.rawValue))" : "")") }
        return options
    }
}

private struct UnevenCorners: Shape {
    func path(in rect: CGRect) -> Path {
        Path(UIBezierPath(roundedRect: rect, byRoundingCorners: [.topRight, .bottomRight], cornerRadii: CGSize(width: 12, height: 12)).cgPath)
    }
}

/// A screen of the app's own, inside a flow. Add a Custom element named "NativePromo" in Studio to see it.
struct NativePromo: View {
    let screen: KopeesCustomScreen

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("YOUR OWN SWIFTUI VIEW").font(.caption2.bold()).foregroundStyle(.blue)
            Text(screen.props["title"]?.string ?? "Drawn by the app").font(.title2.bold())
            Text("The flow only knows this view by its name.").foregroundStyle(.secondary)
            Button("Continue") {
                screen.setAnswer("native_promo_seen", true)
                screen.next()
            }
            .buttonStyle(.borderedProminent)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 20))
    }
}
