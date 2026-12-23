import * as Notifications from 'expo-notifications'
import { alertDay, fitAlerts, wantedAlerts } from '../domain/alerts'
import { reminderOffsets, type Plan } from '../domain/planner'

const prefix='daymark:'
let queue: Promise<void> = Promise.resolve()
Notifications.setNotificationHandler({
  handleNotification:async ()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false}),
})
export const readPermission=async ()=>(await Notifications.getPermissionsAsync()).granted
export const requestPermission=async ()=>(await Notifications.requestPermissionsAsync()).granted
/** Asks once, the first time it matters; never nags after the person has answered. */
export async function askIfUndecided() {
  const current=await Notifications.getPermissionsAsync()
  if (current.status!=='undetermined') return current.granted
  return (await Notifications.requestPermissionsAsync()).granted
}
export function reconcileReminders(plan:Plan,scope:string) {
  const pending=queue.then(async ()=>{
    const stamp=Date.now()
    // First task with a reminder: ask for permission now, so its alerts can actually show.
    if (plan.session?.deadline || plan.tasks.some((task)=>!task.doneAt && task.workAt!==null && task.workAt>stamp && reminderOffsets(task).length)) await askIfUndecided()
    const scopedPrefix=prefix+scope+':'
    const granted=await readPermission()
    const retained=new Map(granted ? fitAlerts(wantedAlerts(plan,stamp),stamp).map((alert)=>[scopedPrefix+alert.key,alert] as const) : [])
    const scheduled=await Notifications.getAllScheduledNotificationsAsync()
    for (const notification of scheduled) {
      if (!notification.identifier.startsWith(prefix)) continue
      const expected=retained.get(notification.identifier)
      if (expected && expected.title===notification.content.title && expected.body===notification.content.body) retained.delete(notification.identifier)
      else await Notifications.cancelScheduledNotificationAsync(notification.identifier)
    }
    if (!retained.size) return
    await Notifications.setNotificationCategoryAsync('daymark-task',[
      {identifier:'open',buttonTitle:'Open Task',options:{opensAppToForeground:true}},
      {identifier:'done',buttonTitle:'Mark Done',options:{opensAppToForeground:true,isAuthenticationRequired:true}},
      {identifier:'snooze',buttonTitle:'Snooze',options:{opensAppToForeground:true}},
    ])
    for (const [identifier,item] of retained) {
      if (item.at<=Date.now()) continue
      await Notifications.scheduleNotificationAsync({identifier,
        content:item.taskId ? {title:item.title,body:item.body,categoryIdentifier:'daymark-task',
          data:{scope,taskId:item.taskId},sound:'default'} : {title:item.title,body:item.body,data:item.focus ? {scope,focus:true} : {scope},sound:'default'},
        trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(item.at)},
      })
    }
  })
  queue=pending.catch(()=>undefined)
  return pending
}

/** `at` is the day of a repeating task that the alert was about, when it was about one. */
export function watchReminderActions(handler:(action:string,taskId:string,scope:string,at:number|null)=>void) {
  let alive=true
  const seen=new Set<string>()
  const dispatch=(response:Notifications.NotificationResponse | null) => {
    if (!alive || !response) return
    const request=response.notification.request
    const {scope,taskId,focus}=request.content.data ?? {}
    const target=focus===true ? '' : taskId
    const eventKey=request.identifier+':'+response.actionIdentifier
    if (!request.identifier.startsWith(prefix) || typeof scope!=='string' || typeof target!=='string' || seen.has(eventKey)) return
    seen.add(eventKey)
    handler(focus===true ? 'focus' : response.actionIdentifier,target,scope==='daymark-local' ? 'local' : scope,alertDay(request.identifier))
    void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined)
  }
  const subscription=Notifications.addNotificationResponseReceivedListener(dispatch)
  void Notifications.getLastNotificationResponseAsync().then(dispatch).catch(()=>undefined)
  return ()=>{alive=false;subscription.remove()}
}
