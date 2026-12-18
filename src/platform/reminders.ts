import * as Notifications from 'expo-notifications'
import type { Plan } from '../domain/planner'

const prefix='daymark:'
let queue: Promise<void> = Promise.resolve()
Notifications.setNotificationHandler({
  handleNotification:async ()=>({shouldShowBanner:true,shouldShowList:true,shouldPlaySound:true,shouldSetBadge:false}),
})
export const readPermission=async ()=>(await Notifications.getPermissionsAsync()).granted
export const requestPermission=async ()=>(await Notifications.requestPermissionsAsync()).granted
export function reconcileReminders(plan:Plan,scope:string) {
  const pending=queue.then(async ()=>{
    const stamp=Date.now()
    const scopedPrefix=prefix+scope+':'
    const granted=await readPermission()
    const wanted=new Map<string,{title:string;at:number;taskId:string}>()
    if (granted) {
      for (const task of plan.tasks) {
        if (task.doneAt) continue
        const add=(type:string,at:number) => {
          if (at<=stamp || at>stamp+31*24*60*60_000) return
          const title=plan.hideTitles===false ? task.title : 'Daymark reminder'
          wanted.set(scopedPrefix+task.id+':'+type+':'+at+':'+Number(plan.hideTitles!==false),{title,at,taskId:task.id})
        }
        if (task.workAt!==null && task.remindBefore!=null) add('work',task.workAt-task.remindBefore*60_000)
        if (plan.snoozes?.[task.id]) add('snooze',plan.snoozes[task.id])
      }
    }
    const retained=new Map([...wanted].sort((a,b)=>a[1].at-b[1].at).slice(0,48))
    const scheduled=await Notifications.getAllScheduledNotificationsAsync()
    for (const notification of scheduled) {
      if (!notification.identifier.startsWith(prefix)) continue
      const expected=retained.get(notification.identifier)
      if (expected && expected.title===notification.content.title) retained.delete(notification.identifier)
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
        content:{title:item.title,body:'You have a task reminder.',categoryIdentifier:'daymark-task',
          data:{scope,taskId:item.taskId},sound:'default'},
        trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(item.at)},
      })
    }
  })
  queue=pending.catch(()=>undefined)
  return pending
}

export function watchReminderActions(handler:(action:string,taskId:string,scope:string)=>void) {
  let alive=true
  const seen=new Set<string>()
  const dispatch=(response:Notifications.NotificationResponse | null) => {
    if (!alive || !response) return
    const request=response.notification.request
    const {scope,taskId}=request.content.data ?? {}
    const eventKey=request.identifier+':'+response.actionIdentifier
    if (!request.identifier.startsWith(prefix) || typeof scope!=='string' || typeof taskId!=='string' || seen.has(eventKey)) return
    seen.add(eventKey)
    handler(response.actionIdentifier,taskId,scope==='daymark-local' ? 'local' : scope)
    void Notifications.clearLastNotificationResponseAsync().catch(()=>undefined)
  }
  const subscription=Notifications.addNotificationResponseReceivedListener(dispatch)
  void Notifications.getLastNotificationResponseAsync().then(dispatch).catch(()=>undefined)
  return ()=>{alive=false;subscription.remove()}
}
