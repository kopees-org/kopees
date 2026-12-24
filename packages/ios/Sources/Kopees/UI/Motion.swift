#if canImport(UIKit)
import SwiftUI

enum Motion {
    /// The same curves as Studio's preview.
    static func animation(_ easing: String?, _ seconds: Double) -> Animation {
        switch easing {
        case "spring": return .interpolatingSpring(stiffness: 180, damping: 18)
        case "ease_in_out": return .timingCurve(0.45, 0, 0.55, 1, duration: seconds)
        case "linear": return .linear(duration: seconds)
        default: return .timingCurve(0.16, 1, 0.3, 1, duration: seconds)
        }
    }
}

/// Brings something in: it fades, and moves or grows into place. With "Reduce Motion" on, it only fades.
struct Entrance: ViewModifier {
    var offset = CGSize.zero
    var scale = 1.0
    let fade: Animation
    let move: Animation
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var visible = false
    @State private var placed = false

    func body(content: Content) -> some View {
        content
            .scaleEffect(placed || reduceMotion ? 1 : scale)
            .offset(placed || reduceMotion ? .zero : offset)
            .compositingGroup()
            .opacity(visible ? 1 : 0)
            .onAppear {
                withAnimation(fade) { visible = true }
                withAnimation(move) { placed = true }
            }
    }
}

extension View {
    /// The way a whole screen comes in. Subtle: a few points and a fade.
    @ViewBuilder func screenEntrance(_ animation: KopeesValue?) -> some View {
        let transition = animation?.text("transition") ?? "slide_left"
        let seconds = (animation?.num("durationMs") ?? 260) / 1000
        let easing = animation?.text("easing") ?? "ease_out"
        if transition == "none" {
            self
        } else {
            modifier(Entrance(
                offset: CGSize(width: transition == "slide_left" ? 14 : 0, height: transition == "slide_up" ? 12 : 0),
                scale: transition == "scale" ? 0.97 : 1,
                fade: Motion.animation(easing == "spring" ? "ease_out" : easing, seconds),
                move: Motion.animation(easing, seconds)
            ))
        }
    }

    /// An element's own way in, and what it keeps doing after.
    func elementMotion(_ animation: KopeesValue?) -> some View {
        elementLoop(animation?.text("loop") ?? "none").elementEntrance(animation)
    }

    @ViewBuilder private func elementEntrance(_ animation: KopeesValue?) -> some View {
        let entrance = animation?.text("entrance") ?? "none"
        let seconds = (animation?.num("durationMs") ?? 380) / 1000
        let delay = (animation?.num("delayMs") ?? 0) / 1000
        let easing = animation?.text("easing") ?? "ease_out"
        if entrance == "none" {
            self
        } else {
            modifier(Entrance(
                offset: CGSize(
                    width: entrance == "slide_left" ? 28 : entrance == "slide_right" ? -28 : 0,
                    height: entrance == "slide_up" ? 22 : entrance == "slide_down" ? -22 : 0
                ),
                scale: entrance == "pop" ? 0.72 : ["scale_in", "blur_in"].contains(entrance) ? 0.9 : 1,
                fade: Motion.animation(easing == "spring" ? "ease_out" : easing, min(seconds, 0.36)).delay(delay),
                move: Motion.animation(entrance == "pop" ? "spring" : easing, seconds).delay(delay)
            ))
        }
    }

    @ViewBuilder private func elementLoop(_ loop: String) -> some View {
        if loop == "none" { self } else { modifier(ElementLoop(loop: loop)) }
    }
}

private struct ElementLoop: ViewModifier {
    let loop: String
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var far = false

    func body(content: Content) -> some View {
        let on = far && !reduceMotion
        content
            .scaleEffect(loop == "pulse" && on ? 1.04 : 1)
            .rotationEffect(.degrees(loop == "wiggle" && !reduceMotion ? (far ? 3 : -3) : 0))
            .offset(y: loop == "float" && on ? -7 : 0)
            .opacity(loop == "shimmer" && on ? 0.65 : 1)
            .onAppear {
                guard !reduceMotion else { return }
                let seconds = ["float": 1.6, "pulse": 1.1, "wiggle": 0.45, "shimmer": 0.7][loop] ?? 1.4
                // In its own update, so nothing else on the screen joins the loop.
                DispatchQueue.main.async {
                    withAnimation(.easeInOut(duration: seconds).repeatForever(autoreverses: true)) { far = true }
                }
            }
    }
}

/// Goes from 0 to 1 again and again, for things that keep moving. It stays 0 while `still`.
struct Rounds<Content: View>: View {
    let seconds: Double
    var still = false
    @ViewBuilder let content: (Double) -> Content
    @State private var round = 0.0

    var body: some View {
        content(round).onAppear {
            guard !still else { return }
            DispatchQueue.main.async {
                withAnimation(.linear(duration: max(0.1, seconds)).repeatForever(autoreverses: false)) { round = 1 }
            }
        }
    }
}
#endif
