import XCTest
final class DeviceCheck: XCTestCase {
  let app = XCUIApplication(bundleIdentifier: "com.kopees.expodemo")
  override func setUp() { continueAfterFailure = true; app.launch() }
  func note(_ s: String) { print("NOTE \(s)") }
  func mode(_ m: String) { let e = expectation(description: m); URLSession.shared.dataTask(with: URL(string: "http://localhost:8796/__mode/\(m)")!) { _, _, _ in e.fulfill() }.resume(); wait(for: [e], timeout: 5) }
  func el(_ s: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@", s)).firstMatch }
  func has(_ s: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@", s)).firstMatch }
  func tap(_ s: String, _ t: TimeInterval = 6) { let e = el(s); XCTAssert(e.waitForExistence(timeout: t), "no \(s)"); if e.exists { e.tap() } }
  func shot(_ n: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "OUTDIR/\(n).png")) }
  func logLines() -> [String] { app.staticTexts.allElementsBoundByIndex.map(\.label).filter { $0.contains("probe:") || $0.contains("screen ") || $0.contains("permission") || $0.contains("completed") || $0.contains("health") } }
  func probe() -> String { let before = logLines().filter { $0.contains("probe:") }.count; tap("Probe flow"); let end = Date().addingTimeInterval(12); while Date() < end { let l = logLines().filter { $0.contains("probe:") }; if l.count > before { return l[0] }; usleep(200_000) }; return "NO PROBE RESULT" }
  func useLocal() {
    tap("Custom"); let f = app.textFields["Custom URL"]; XCTAssert(f.waitForExistence(timeout: 5))
    if (f.value as? String) != "http://localhost:8796" { f.tap(); f.typeText("http://localhost:8796\n") }
    note("url field: \(f.value ?? "")")
  }
  /** Goes through the flow, and says what VoiceOver would get. */
  func walk(_ tag: String, answer: Int) {
    tap("Launch onboarding"); XCTAssert(el("Get Started").waitForExistence(timeout: 10), "flow didn't start"); sleep(1); shot("\(tag)-1-welcome")
    let cta = el("Get Started"); note("CTA type=\(cta.elementType.rawValue) (9=button) enabled=\(cta.isEnabled)"); cta.tap()
    let options = ["Ship deep work faster", "Ace exams & retain more", "Reduce screen overwhelm"]
    let o = has(options[answer]); XCTAssert(o.waitForExistence(timeout: 5)); sleep(1)
    let c = el("Continue"); note("Continue before answering: exists=\(c.exists) enabled=\(c.isEnabled)"); if c.exists { c.tap(); sleep(1); note("blocked without an answer: \(o.exists)") }
    o.tap(); note("option type=\(o.elementType.rawValue) selected=\(o.isSelected)"); shot("\(tag)-2-quiz"); if c.exists { c.tap() }
    sleep(1); shot("\(tag)-3")
    if el("Build My Calm Plan").exists { el("Build My Calm Plan").tap(); sleep(1); note("calm_proof seen") }
    let m = has("Slack, email"); if m.waitForExistence(timeout: 4) { m.tap(); has("Too many open tabs").tap(); shot("\(tag)-4-multi"); el("Continue").tap() }
    sleep(1); shot("\(tag)-5-loader")
    if el("See My Plan").waitForExistence(timeout: 6) { el("See My Plan").tap() }
    let p = el("Enable Reminders"); if p.waitForExistence(timeout: 6) { sleep(1); shot("\(tag)-6-permission"); p.tap()
      let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow"]; if allow.waitForExistence(timeout: 3) { note("OS prompt shown"); allow.tap() } }
    sleep(1); if !el("Start my first session").exists && el("Continue").exists { el("Continue").tap() }
    let s = el("Start my first session"); XCTAssert(s.waitForExistence(timeout: 6), "no last screen"); sleep(1); shot("\(tag)-7-plan"); if s.exists { s.tap() }
    XCTAssert(el("Launch onboarding").waitForExistence(timeout: 5)); logLines().forEach { note($0) }
  }
  func test1Flow() {
    mode("ok"); useLocal(); tap("Health check"); sleep(1); note("health green: \(has("200 {").exists)")
    tap("Clear cache"); note("1 fresh: \(probe())"); note("2 again: \(probe())")
    walk("dark", answer: 0)
  }
  func test2Light() { mode("ok"); useLocal(); tap("light"); tap("Clear"); walk("light", answer: 1); tap("system") }
  func test3Network() {
    useLocal(); tap("700ms"); mode("ok"); _ = probe()
    for m in ["slow", "drip", "error", "garbage", "down"] {
      mode(m); note("\(m) with cache: \(probe())"); tap("Clear cache"); note("\(m) no cache: \(probe())"); mode("ok"); note("\(m) recovered: \(probe())")
    }
    mode("down"); app.terminate(); app.launch(); XCTAssert(el("Probe flow").waitForExistence(timeout: 10)); note("cold start offline: \(probe())")
    tap("Clear cache"); let t = Date(); tap("Launch onboarding"); XCTAssert(el("Get Started").waitForExistence(timeout: 5)); note("offline launch visible after \(Date().timeIntervalSince(t))s"); tap("Exit demo flow")
    mode("ok"); tap("Offline"); tap("Launch onboarding"); XCTAssert(el("Get Started").waitForExistence(timeout: 5)); note("Offline target launches"); tap("Exit demo flow")
  }
  func test4Launch() { measure(metrics: [XCTApplicationLaunchMetric()]) { XCUIApplication(bundleIdentifier: "com.kopees.expodemo").launch() } }
}
