import Foundation

/// An onboarding flow that was checked, so it can be shown safely.
public struct KopeesFlow: Hashable, Sendable {
    /// Why a flow can't be used.
    public struct InvalidFlow: LocalizedError {
        public let errorDescription: String?
    }

    public let id: String
    public let name: String
    public let placement: String
    public let version: Int
    public let variantId: String

    let json: KopeesValue
    let screens: [KopeesValue]
    let entryScreenId: String
    let calculations: [KopeesValue]

    /// Reads a flow, or an answer of the API with a flow in it.
    public init(json data: Data) throws {
        guard let value = try? KopeesValue(json: data) else { throw InvalidFlow(errorDescription: "This isn't JSON.") }
        let isAnswer = value["screens"] == nil
        try self.init(isAnswer ? value["flow"] ?? value : value)
    }

    /// Reads a flow from a `.json` file in your app: the one to show while the phone is offline.
    public init(named name: String, in bundle: Bundle = .main) throws {
        guard let url = bundle.url(forResource: name, withExtension: "json"), let data = try? Data(contentsOf: url) else {
            throw InvalidFlow(errorDescription: "There is no \(name).json in the app.")
        }
        try self.init(json: data)
    }

    init(_ value: KopeesValue) throws {
        guard let format = FlowFormat.shared else { throw InvalidFlow(errorDescription: "The SDK can't read its own format.") }
        do {
            json = try format.check(value)
        } catch let problem as FlowFormat.Problem {
            throw InvalidFlow(errorDescription: "\(problem.path.isEmpty ? "The flow" : problem.path) \(problem.message).")
        }
        id = json.text("id") ?? ""
        name = json.text("name") ?? ""
        placement = json.text("placement") ?? ""
        version = Int(json.num("version") ?? 0)
        variantId = json.text("variantId") ?? ""
        screens = json.list("screens")
        calculations = json.list("calculations")
        entryScreenId = json.text("entryScreenId") ?? ""
    }

    func screen(_ id: String) -> KopeesValue? { screens.first { $0.text("id") == id } }
}
