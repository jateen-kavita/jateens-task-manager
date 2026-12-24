import SwiftUI
import ActivityKit
@main struct IslApp: App { var body: some Scene { WindowGroup { Text("Isl").task {
  for a in Activity<Att>.activities { await a.end(nil, dismissalPolicy: .immediate) }
  let s = Date()
  do { _ = try Activity.request(attributes: Att(), content: .init(state: .init(start: s, end: s.addingTimeInterval(1500)), staleDate: nil)); print("started") } catch { print("ERR", error) }
} } } }
