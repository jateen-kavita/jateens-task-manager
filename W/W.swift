import SwiftUI
import WidgetKit
import ActivityKit
extension View { func any() -> AnyView { AnyView(self) } }
struct T: View {
  let k: String, s: Date, e: Date, z: CGFloat; var n = 0
  var range: ClosedRange<Date> { s...e }
  // Exactly what expo-widgets makes of the app's modifiers, in the same order, each wrapped in AnyView.
  func ours(_ t: Text, _ down: Bool) -> some View {
    t.font(.system(size: z, weight: .bold, design: .monospaced)).any().monospacedDigit().any().foregroundStyle(.white).any()
      .multilineTextAlignment(.center).any().lineLimit(1).any().minimumScaleFactor(0.6).any()
      .contentTransition(.numericText(countsDown: down)).any().animation(.smooth(duration: 0.4), value: e.timeIntervalSince1970).any()
      .frame(width: ceil(5 * z * 0.63) + 2, alignment: .center).any()
  }
  func plain<V: View>(_ v: V) -> some View { v.font(.system(size: z, weight: .bold, design: .monospaced)).monospacedDigit().multilineTextAlignment(.center).frame(width: ceil(5 * z * 0.63) + 2) }
  var body: some View {
    switch k {
    case "ours-date": ours(Text(e, style: .timer), true)
    case "ours-interval": ours(Text(timerInterval: range, countsDown: true), true)
    case "date+numeric": plain(Text(e, style: .timer).contentTransition(.numericText(countsDown: true)))
    case "interval+numeric": plain(Text(timerInterval: range, countsDown: true).contentTransition(.numericText(countsDown: true)))
    case "CONTROL": plain(Text("\(n)").contentTransition(.numericText(countsDown: true)).animation(.smooth(duration: 0.4), value: n))
    case "format18": if #available(iOS 18.0, *) { plain(Text(.currentDate, format: .timer(countingDownIn: s..<e)).contentTransition(.numericText(countsDown: true))) }
    case "format18+anim": if #available(iOS 18.0, *) { plain(Text(.currentDate, format: .timer(countingDownIn: s..<e)).contentTransition(.numericText(countsDown: true)).animation(.smooth(duration: 0.4))) }
    case "interval+anim": plain(Text(timerInterval: range, countsDown: true).contentTransition(.numericText(countsDown: true)).animation(.smooth(duration: 0.4)))
    case "date+anim": plain(Text(e, style: .timer).contentTransition(.numericText(countsDown: true)).animation(.smooth(duration: 0.4)))
    case "interval+trans": plain(Text(timerInterval: range, countsDown: true).contentTransition(.numericText(countsDown: true)).transaction { $0.animation = .smooth(duration: 0.4) })
    case "date": plain(Text(e, style: .timer))
    case "interval": plain(Text(timerInterval: range, countsDown: true))
    default: plain(TimelineView(.periodic(from: s, by: 1)) { c in let n = Int(e.timeIntervalSince(c.date).rounded()); Text(String(format: "%d:%02d", n / 60, n % 60)).contentTransition(.numericText(countsDown: true)).animation(.smooth(duration: 0.4), value: n) })
    }
  }
}
struct Grid2: View {
  let s: Date, e: Date
  var n = 0
  let rows = [["CONTROL", "format18"], ["format18+anim", "interval+anim"], ["date+anim", "interval+trans"], ["ours-date", "ours-interval"]]
  var body: some View { VStack(spacing: 3) { ForEach(rows, id: \.self) { r in HStack { ForEach(r, id: \.self) { k in Text(k).font(.system(size: 9)); T(k: k, s: s, e: e, z: 20, n: n) } } } }.foregroundStyle(.white) }
}
@main struct B: WidgetBundle { var body: some Widget { L() } }
struct L: Widget { var body: some WidgetConfiguration {
  ActivityConfiguration(for: Att.self) { c in Grid2(s: c.state.start, e: c.state.end, n: c.state.n).padding(8).activityBackgroundTint(.black) } dynamicIsland: { c in
    DynamicIsland { DynamicIslandExpandedRegion(.bottom) { Grid2(s: c.state.start, e: c.state.end, n: c.state.n) } }
      compactLeading: { T(k: "interval+numeric", s: c.state.start, e: c.state.end, z: 14) } compactTrailing: { T(k: "ours-date", s: c.state.start, e: c.state.end, z: 14) } minimal: { Text("m") } } } }
