import Foundation

enum FlowImages {
    /// Background images are asked for at this width, whatever the phone.
    static let backgroundWidth = 1080.0

    /// The address to load, through your own Next.js image service when a flow asks for that.
    static func address(_ url: String, resized: Bool, by base: String?, width: Double) -> String {
        guard resized, var origin = base, !origin.isEmpty else { return url }
        while origin.hasSuffix("/") { origin.removeLast() }
        return "\(origin)/_next/image?url=\(url.urlComponent)&w=\(width.jsText)&q=80"
    }

    /// The images on the screens that can come right after this one, so they are there when the screen is.
    static func upcoming(_ flow: KopeesFlow, after screenId: String, _ mode: KopeesColorMode, base: String?) -> Set<String> {
        guard let screen = flow.screen(screenId) else { return [] }
        var found = Set<String>()
        func collect(_ value: KopeesValue, background: Bool) {
            if let items = value.array { return items.forEach { collect($0, background: background) } }
            guard let fields = value.object else { return }
            if value.text("kind") == "image_url", let url = value.text("url") {
                let width = background ? backgroundWidth : (value.num("width") ?? 0) * 2
                found.insert(address(url, resized: value.flag("cacheWithNextImage"), by: base, width: width))
                return
            }
            // A background in parts is drawn from its parts.
            if background, let layers = value["layers"]?.array, !layers.isEmpty { return layers.forEach { layer in layer.text("url").map { _ = found.insert($0) } } }
            for own in ["photo", "stillUrl", "iconUrl"] { if let picture = value.text(own) { found.insert(picture) } }
            for (key, child) in fields where key != "modes" { collect(child, background: background || key == "backgroundMedia") }
        }
        for target in FlowEngine.targets(flow, from: screen) {
            if let next = flow.screen(target) { collect(ColorModes.resolve(screen: next, mode), background: false) }
        }
        return found
    }
}

extension String {
    /// `encodeURIComponent`.
    var urlComponent: String {
        var allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789")
        allowed.insert(charactersIn: "-_.!~*'()")
        return addingPercentEncoding(withAllowedCharacters: allowed) ?? self
    }
}
