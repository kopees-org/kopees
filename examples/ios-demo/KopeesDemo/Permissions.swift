import AppTrackingTransparency
import CoreLocation
import Kopees
import UserNotifications

/// Shows the system's own questions. Only include the ones your app needs.
enum Permissions {
    @MainActor
    static func ask(_ permission: KopeesPermission, _ demo: Demo) async -> Bool {
        let granted: Bool
        switch permission {
        case .push:
            granted = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .badge, .sound])) ?? false
        case .att:
            granted = await ATTrackingManager.requestTrackingAuthorization() == .authorized
        case .location:
            granted = await LocationQuestion().ask()
        }
        demo.log("Permission \(permission.rawValue): \(granted ? "yes" : "no")")
        return granted
    }
}

@MainActor
private final class LocationQuestion: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var answer: CheckedContinuation<Bool, Never>?

    func ask() async -> Bool {
        guard manager.authorizationStatus == .notDetermined else { return Self.isYes(manager.authorizationStatus) }
        return await withCheckedContinuation { continuation in
            answer = continuation
            manager.delegate = self
            manager.requestWhenInUseAuthorization()
        }
    }

    private static func isYes(_ status: CLAuthorizationStatus) -> Bool { status == .authorizedWhenInUse || status == .authorizedAlways }

    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        guard status != .notDetermined else { return }
        Task { @MainActor in
            answer?.resume(returning: Self.isYes(status))
            answer = nil
        }
    }
}
