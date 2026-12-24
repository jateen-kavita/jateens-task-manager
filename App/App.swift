import SwiftUI
import ActivityKit
@main struct IslApp: App { var body: some Scene { WindowGroup { Text("Isl").task {
  for a in Activity<Att>.activities { await a.end(nil, dismissalPolicy: .immediate) }
  let s = Date(), e = s.addingTimeInterval(1500)
  let bg = UIApplication.shared.beginBackgroundTask()
  do {
    let act = try Activity.request(attributes: Att(), content: .init(state: .init(start: s, end: e, n: 1000), staleDate: nil))
    // The control: the app itself changes a number every 2 s, also in the background for as long as iOS allows.
    for i in 1...40 { try? await Task.sleep(nanoseconds: 2_000_000_000); await act.update(.init(state: .init(start: s, end: e, n: 1000 - i), staleDate: nil)) }
  } catch { print("ERR", error) }
  UIApplication.shared.endBackgroundTask(bg)
} } } }
