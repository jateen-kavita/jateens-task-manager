import XCTest
final class U: XCTestCase { func testIsland() {
  let app = XCUIApplication(); app.launch(); sleep(3); XCUIDevice.shared.press(.home); sleep(4)
  let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  sb.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.035)).press(forDuration: 1.6); sleep(12)
  let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.lifetime = .keepAlways; add(a)
  XCUIDevice.shared.press(.home); sleep(2)
  XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(3); XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(9)
} }
