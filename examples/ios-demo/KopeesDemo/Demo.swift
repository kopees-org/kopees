import Kopees
import SwiftUI

/// What the demo app remembers and shows.
@MainActor
final class Demo: ObservableObject {
    enum Server: String, CaseIterable, Identifiable {
        case hosted = "Kopees Cloud", local = "This Mac", custom = "Other", offline = "Offline"
        var id: String { rawValue }
    }

    enum Appearance: String, CaseIterable, Identifiable {
        case phone = "Phone", light = "Light", dark = "Dark"
        var id: String { rawValue }
        var mode: KopeesColorMode? { self == .phone ? nil : self == .light ? .light : .dark }
    }

    struct Template: Identifiable {
        let id: String
        let name: String
        let flow: KopeesFlow
    }

    struct Showing: Identifiable {
        let id = UUID()
        let placement: String
        let apiURL: String
        let timeout: Double
        let fallback: KopeesFlow
    }

    struct Entry: Identifiable {
        let id = UUID()
        let at = Date()
        let text: String
    }

    @AppStorage("server") var server = Server.hosted
    @AppStorage("address") var address = ""
    @AppStorage("placement") var placement = "main_onboarding"
    @AppStorage("userId") var userId = "ios-\(UUID().uuidString.prefix(8).lowercased())"
    @AppStorage("appearance") var appearance = Appearance.phone
    @Published var showing: Showing?
    @Published var entries: [Entry] = []
    @Published var answers: [(key: String, value: String)] = []
    /// Without the demo's own close button, for screenshots.
    private(set) var isPlain = false

    let templates: [Template]
    /// Nowhere: addresses that start with 192.0.2 never lead anywhere, so the flow in the app is shown.
    private static let nowhere = "http://192.0.2.1:9"

    init() {
        templates = Demo.readFlows(startingAt: nil)
        // Saved, so it stays the same person after a restart.
        userId = userId
    }

    var apiURL: String {
        switch server {
        case .hosted: return "https://api.kopees.com"
        case .local: return "http://localhost:8787"
        case .custom: return address.isEmpty ? "https://api.kopees.com" : address
        case .offline: return Demo.nowhere
        }
    }

    func log(_ text: String) {
        entries.insert(Entry(text: text), at: 0)
        entries = Array(entries.prefix(100))
    }

    func newPerson() {
        userId = "ios-\(UUID().uuidString.prefix(8).lowercased())"
        log("New user ID: \(userId)")
    }

    func launch() {
        guard let demo = templates.first(where: { $0.id == "demo" }) else { return }
        log("Open \(placement) from \(apiURL)")
        showing = Showing(placement: placement, apiURL: apiURL, timeout: 1.5, fallback: demo.flow)
    }

    /// A template runs as the flow in the app, with nothing to load, so it never shows up in analytics.
    func open(_ template: Template) {
        log("Try \(template.name)")
        showing = Showing(placement: "template_\(template.id)", apiURL: Demo.nowhere, timeout: 0.001, fallback: template.flow)
    }

    func finished(_ result: KopeesResult) {
        answers = result.answers.sorted { $0.key < $1.key }.map { ($0.key, Demo.words($0.value)) }
        close("Finished \(result.flowId) with \(result.answers.count) answer(s)")
    }

    func close(_ why: String) {
        log(why)
        showing = nil
    }

    func check() async {
        let client = KopeesClient(userId: userId, configuration: KopeesConfiguration(apiURL: apiURL))
        let report = await client.verify(placement: placement)
        log("\(report.ok ? "✓" : "✗") \(report.message)")
    }

    private static func words(_ value: KopeesValue) -> String {
        value.string ?? value.strings?.joined(separator: ", ") ?? value.number.map { $0.formatted() } ?? value.bool.map { $0 ? "yes" : "no" } ?? ""
    }

    // MARK: Flows in the app

    /// `flows.json` has the templates of Studio, written by `npm run native-data`.
    private static func readFlows(startingAt screen: String?) -> [Template] {
        guard let url = Bundle.main.url(forResource: "flows", withExtension: "json"), let data = try? Data(contentsOf: url),
              let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else { return [] }
        return list.compactMap { entry in
            guard let key = entry["key"] as? String, let name = entry["name"] as? String, var flow = entry["flow"] as? [String: Any] else { return nil }
            if let screen { flow["entryScreenId"] = screen }
            guard let json = try? JSONSerialization.data(withJSONObject: flow), let checked = try? KopeesFlow(json: json) else { return nil }
            return Template(id: key, name: name, flow: checked)
        }
    }

    /// For checks from a script: `simctl launch <device> <app> -template nutrition -screen height -mode dark`.
    func openFromLaunchArguments() {
        let given = UserDefaults.standard.volatileDomain(forName: UserDefaults.argumentDomain)
        guard let key = given["template"] as? String else { return }
        isPlain = true
        if let mode = given["mode"] as? String { appearance = mode == "dark" ? .dark : .light }
        if let template = Demo.readFlows(startingAt: given["screen"] as? String).first(where: { $0.id == key }) { open(template) }
    }
}
