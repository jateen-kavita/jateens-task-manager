import XCTest
final class U: XCTestCase { func testIsland() {
  let app = XCUIApplication(bundleIdentifier: "com.jateenpatil.daymark"); app.launch(); sleep(4); XCUIDevice.shared.press(.home); sleep(5)
  let sb = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  func shot(_ n: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: "/tmp/shots/\(n).png")) }
  func at(_ x: Double, _ y: Double) -> XCUICoordinate { sb.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y)) }
  shot("1-closed"); at(201, 31).press(forDuration: 1.6); sleep(3); shot("2-open")
  at(115, 146).tap(); sleep(3); shot("3-paused"); at(115, 146).tap(); sleep(3); shot("4-resumed")
  XCUIDevice.shared.press(.home); sleep(40); shot("5-break-closed"); at(201, 31).press(forDuration: 1.6); sleep(3); shot("6-break-open")
  XCUIDevice.shared.press(.home); sleep(2)
  XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(3); shot("7-dim"); XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")); sleep(1); shot("8-lock-a"); sleep(4); shot("9-lock-b")
} }
