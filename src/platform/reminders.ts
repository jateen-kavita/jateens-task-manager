import * as Notifications from 'expo-notifications'
import { addDays, dayStart, minutesUntilLabel, reminderOffsets, repeatsBetween, type Plan } from '../domain/planner'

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
    if (plan.tasks.some((task)=>!task.doneAt && task.workAt!==null && task.workAt>stamp && reminderOffsets(task).length)) await askIfUndecided()
    const scopedPrefix=prefix+scope+':'
    const granted=await readPermission()
    const wanted=new Map<string,{title:string;body:string;at:number;taskId?:string}>()
    if (granted) {
      for (const task of plan.tasks) {
        if (task.doneAt) continue
        const add=(type:string,at:number,body='You have a task reminder.') => {
          if (at<=stamp || at>stamp+31*24*60*60_000) return
          const title=plan.hideTitles===false ? task.title : 'Daymark reminder'
          wanted.set(scopedPrefix+task.id+':'+type+':'+at+':'+Number(plan.hideTitles!==false),{title,body,at,taskId:task.id})
        }
        // One alert per reminder: "Starts in 30 min", "Starts in 10 min", "Starting now".
        // Repeating tasks also get their next week of occurrences, so reminders keep coming without opening the app.
        if (task.workAt!==null) {
          const starts=[task.workAt,...repeatsBetween(task,stamp,stamp+7*24*60*60_000,plan.tasks)]
          for (const start of starts) for (const offset of reminderOffsets(task)) {
            add('work'+offset+'@'+start,start-offset*60_000,offset ? 'Starts in '+minutesUntilLabel(offset)+'.' : 'Starting now.')
          }
        }
        if (plan.snoozes?.[task.id]) add('snooze',plan.snoozes[task.id])
      }
    }
    if (granted) for (const [key,entry] of agenda(plan,stamp)) wanted.set(scopedPrefix+key,entry)
    const retained=new Map([...wanted].sort((a,b)=>a[1].at-b[1].at).slice(0,60))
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
          data:{scope,taskId:item.taskId},sound:'default'} : {title:item.title,body:item.body,data:{scope},sound:'default'},
        trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:new Date(item.at)},
      })
    }
  })
  queue=pending.catch(()=>undefined)
  return pending
}

/** Morning agenda and evening review alerts for the next week (counts only, never task titles). */
function agenda(plan:Plan,stamp:number) {
  const result:[string,{title:string;body:string;at:number}][]=[]
  const plural=(count:number,word:string)=>count+' '+word+(count===1 ? '' : 's')
  for (let offset=0;offset<7;offset++) {
    const day=dayStart(addDays(stamp,offset))
    const next=addDays(day,1)
    const planned=plan.tasks.filter((task)=>!task.busy && task.workAt!==null && task.workAt>=day && task.workAt<next)
    const open=planned.filter((task)=>!task.doneAt)
    if (plan.morningAt!=null) {
      const at=day+plan.morningAt*60_000
      const first=open.map((task)=>task.workAt!).sort((a,b)=>a-b)[0]
      const body=open.length ? plural(open.length,'task')+' planned'+(first ? ' · first at '+new Date(first).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}) : '')
        : 'Nothing planned yet. Pick what matters today.'
      if (at>stamp) result.push(['agenda:morning:'+at,{title:'Morning agenda',body,at}])
    }
    if (plan.eveningAt!=null) {
      const at=day+plan.eveningAt*60_000
      const done=plan.tasks.filter((task)=>task.doneAt!==null && task.doneAt>=day && task.doneAt<next).length
      const body=offset===0 ? plural(done,'task')+' done today'+(open.length ? ', '+open.length+' still open' : '')+'. Plan tomorrow?'
        : 'Review your day and plan tomorrow.'
      if (at>stamp) result.push(['agenda:evening:'+at,{title:'Evening review',body,at}])
    }
  }
  return result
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
