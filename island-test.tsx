import { registerRootComponent } from 'expo'
import { useEffect } from 'react'
import { Text, View } from 'react-native'
import { emptyPlan, remainingSeconds, type Plan } from './src/domain/planner'
import { sessionAt } from './src/domain/rounds'
import { syncFocusActivity, watchActivityButtons } from './src/platform/liveActivity'
function Test() {
  useEffect(() => {
    const now = Date.now(), id = 'a'
    const step = (n: number, done: boolean) => ({ id: String(n), title: 's', done })
    let plan: Plan = { ...emptyPlan, hideTitles: false, tasks: [{ id, title: 'Polity revision', area: 'Personal', minutes: 60, priority: 1, workAt: now, dueAt: null, doneAt: null, focusedSeconds: 0, steps: [step(1, true), step(2, false)] }],
      session: { taskId: id, plannedSeconds: 660, startedAt: now, deadline: now + 45_000, pausedSeconds: 660, rounds: [{ kind: 'focus', seconds: 660 }, { kind: 'break', seconds: 300 }], round: 0, spent: 0, used: 0, total: 660 } }
    void syncFocusActivity(plan)
    return watchActivityButtons((target) => {
      const t = Date.now(), session = sessionAt(plan.session!, t)
      if (target === 'pause') plan = { ...plan, session: session.deadline === null ? { ...session, deadline: t + session.pausedSeconds * 1000 } : { ...session, pausedSeconds: remainingSeconds(session, t), deadline: null } }
      void syncFocusActivity(plan)
    })
  }, [])
  return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><Text>Island test</Text></View>
}
registerRootComponent(Test)
