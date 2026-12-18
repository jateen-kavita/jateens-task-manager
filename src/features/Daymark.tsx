import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ActivityIndicator, Alert, AppState, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useColorScheme } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { randomUUID } from 'expo-crypto'
import { localScope } from '../data/local'
import { useWorkspace } from './useWorkspace'
import { CloudSettings } from './CloudSettings'
import { addDays, dayStart, emptyPlan, finishSession, localDate, localTime, readLocalDateTime, recommendations, remainingMinutes, remainingSeconds, type Note, type Plan, type Task } from '../domain/planner'
import { areaColors, Button, dark, light, type Palette } from './controls'
import { TaskEditor } from './TaskEditor'
import { LockSettings, useAppLock } from './LockGate'
import { readPermission, reconcileReminders, requestPermission, watchReminderActions } from '../platform/reminders'

const tabs = ['Now','Plan','Notes','Calendar'] as const
type Tab = typeof tabs[number]
type Sheet = 'window' | 'settings' | 'block' | 'reminders' | null
const clock = (value: number) => new Intl.DateTimeFormat(undefined,{hour:'numeric',minute:'2-digit'}).format(value)
const displayDate = (value: number) => new Intl.DateTimeFormat(undefined,{weekday:'long',month:'long',day:'numeric'}).format(value)
const inputTime = (value: number) => localDate(value) + ' ' + localTime(value)

export default function Daymark() {
  const cloud=useWorkspace()
  const {view,loadError,load,mutate}=cloud
  const plan=view?.workspace.plan ?? null
  const scope=view?.session?.scope ?? localScope
  const [tab,setTab] = useState<Tab>('Now')
  const [date,setDate] = useState(() => dayStart(Date.now()))
  const [now,setNow] = useState(Date.now)
  const [sheet,setSheet] = useState<Sheet>(null)
  const [editor,setEditor] = useState<Task | 'new' | null>(null)
  const [note,setNote] = useState<Note | null>(null)
  const noteOriginal=useRef<Note|null>(null)
  const [windowInput,setWindowInput] = useState('30')
  const [block,setBlock] = useState({title:'',start:'',end:'',id:''})
  const [notice,setNotice] = useState('')
  const [result,setResult] = useState<{title:string; seconds:number; completed:number; total:number} | null>(null)
  const [disposition,setDisposition] = useState(false)
  const [replanTime,setReplanTime] = useState('')
  const [undo,setUndo] = useState<{taskId:string; oldWork:number | null; newWork:number} | null>(null)
  const [notificationPermission,setNotificationPermission] = useState<boolean | null>(null)
  const [pendingAction,setPendingAction] = useState<{action:string;taskId:string;scope:string} | null>(null)
  const [snooze,setSnooze] = useState<Task | null>(null)
  const protection=useAppLock()?.protectedView
  const system = useColorScheme()
  const colors = plan?.theme === 'dark' || (plan?.theme !== 'light' && system === 'dark') ? dark : light
  const run = useCallback((change: (latest: Plan) => Plan, after?:()=>void) => {
    void mutate(change).then(after).catch(() => setNotice('Could not save. Please try again.'))
  },[mutate])
  useEffect(()=>{
    if (!plan) return
    void reconcileReminders(plan,scope).catch(()=>undefined)
  },[plan,scope])
  useEffect(()=>watchReminderActions((action,taskId,scope)=>setPendingAction({action,taskId,scope})),[])
  useEffect(()=>{
    if (!plan || protection || !pendingAction) return
    setPendingAction(null)
    if (pendingAction.scope!==scope) return
    const task=plan.tasks.find((item)=>item.id===pendingAction.taskId && !item.doneAt)
    if (!task) return
    if (pendingAction.action==='done') run((latest)=>{
      const ended=latest.session?.taskId===task.id ? finishSession(latest,Date.now(),true) : latest
      return {...ended,tasks:ended.tasks.map((item)=>item.id===task.id && !item.doneAt ? {...item,doneAt:Date.now()} : item)}
    })
    else if (pendingAction.action==='snooze') {setSheet('reminders');setSnooze(task)}
    else setEditor(task)
  },[pendingAction,plan,protection,run,scope])
  useEffect(()=>{
    if (sheet==='reminders') void readPermission().then(setNotificationPermission).catch(()=>setNotificationPermission(null))
  },[sheet])
  const focusActive = Boolean(plan?.session)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), focusActive ? 250 : 15_000)
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(Date.now())
        if (plan) void reconcileReminders(plan,scope).catch(()=>undefined)
      }
    })
    return () => { clearInterval(timer); listener.remove() }
  },[focusActive,plan,scope])
  useEffect(()=>{
    setEditor(null)
    setNote(null)
    noteOriginal.current=null
    setSnooze(null)
    setResult(null)
    setUndo(null)
    setDisposition(false)
    setNotice('')
    setSheet((value)=>value==='settings' ? value : null)
  },[scope])
  if (!plan) return <SafeAreaView style={[styles.center,{backgroundColor:colors.canvas}]}>
    {loadError ? <Button colors={colors} label="Retry opening Daymark" onPress={load}/> : <ActivityIndicator color={colors.accent}/>}
  </SafeAreaView>
  const session = plan.session
  const focusTask = session ? plan.tasks.find((task) => task.id === session.taskId) : undefined
  const suggestions = recommendations(plan,now)
  const best = suggestions.ranked[0]
  const dayTasks = plan.tasks.filter((task) => task.workAt !== null && dayStart(task.workAt)===date)
    .sort((a,b) => (a.workAt ?? 0)-(b.workAt ?? 0))
  const unscheduled = plan.tasks.filter((task) => task.workAt === null && task.doneAt === null)
  const deadlines = plan.tasks.filter((task) => task.dueAt !== null && dayStart(task.dueAt)===date)
  const displayedBlocks = plan.blocks.filter((item) => item.start < addDays(date,1) && item.end > date)
  const start = (task: Task) => {
    const startedAt = Date.now()
    const plannedSeconds = remainingMinutes(task)*60
    setNow(startedAt)
    setDisposition(false)
    setNotice('')
    run((latest) => latest.session || !latest.tasks.some((item) => item.id===task.id && !item.doneAt) ? latest
      : {...latest,session:{taskId:task.id,plannedSeconds,startedAt,deadline:startedAt+plannedSeconds*1000,pausedSeconds:plannedSeconds}})
  }
  const saveTask = (task: Task) => mutate((latest) => {
    const saved = latest.tasks.find((item) => item.id===task.id)
    if (editor && editor!=='new' && JSON.stringify(saved)!==JSON.stringify(editor)) {
      throw new Error('This task changed while you were editing. Your draft is still open.')
    }
    const existing = !!saved
    const ended = task.doneAt && latest.session?.taskId===task.id ? finishSession(latest,Date.now(),true) : latest
    const snoozes={...ended.snoozes}
    const previous=ended.tasks.find((item)=>item.id===task.id)
    if (task.doneAt || previous?.workAt!==task.workAt || previous?.remindBefore!==task.remindBefore) delete snoozes[task.id]
    return { ...ended,snoozes,tasks:existing ? ended.tasks.map((item) => item.id===task.id
      ? {...task,focusedSeconds:item.focusedSeconds} : item) : [...ended.tasks,task] }
  })
  function open(destination: Tab) {
    setTab(destination)
    if (!plan?.welcomed) run((latest) => ({...latest,welcomed:true}))
  }
  const label = (value:string) => <Text style={[styles.label,{color:colors.muted}]}>{value}</Text>
  const heading = (value:string) => <Text accessibilityRole="header" style={[styles.section,{color:colors.ink}]}>{value}</Text>
  const paragraph = (value:string) => <Text style={[styles.paragraph,{color:colors.muted}]}>{value}</Text>
  const card = (children:ReactNode, featured = false) => <View style={[styles.card,{backgroundColor:featured ? colors.tint : colors.surface,borderColor:colors.line}]}>{children}</View>
  function taskRow(task:Task) {
    const steps = task.steps.filter((step) => step.done).length
    return <Pressable key={task.id} accessibilityRole="button" onPress={() => setEditor(task)}
      style={[styles.taskRow,{borderColor:colors.line,backgroundColor:colors.surface}]}>
      <View style={[styles.dot,{backgroundColor:areaColors[task.area]}]}/>
      <View style={{flex:1,gap:5}}>
        <Text style={[styles.rowTitle,{color:colors.ink}]}>{task.title}</Text>
        <Text style={{color:colors.muted}}>{[task.workAt!==null && clock(task.workAt),task.area,
          remainingMinutes(task)+' min',task.steps.length > 0 && steps+'/'+task.steps.length+' checked',
          task.doneAt ? 'Complete' : task.dueAt && task.dueAt<now ? 'Overdue' : null].filter(Boolean).join(' · ')}</Text>
      </View>
      <Text style={{color:colors.accent}}>›</Text>
    </Pressable>
  }
  function openNote(saved?:Note) {
    noteOriginal.current=saved ?? null
    setNote(saved ?? {id:randomUUID(),title:'',body:'',updatedAt:Date.now()})
  }
  function checkNote(latest:Plan,id:string) {
    const saved=latest.notes.find((item)=>item.id===id) ?? null
    if (JSON.stringify(saved)!==JSON.stringify(noteOriginal.current)) {
      throw new Error('This note changed while you were editing. Your draft is still open.')
    }
  }
  function upsertNote(draft: Note) {
    if (!draft.title.trim() && !draft.body.trim()) return
    void mutate((latest)=>{
      checkNote(latest,draft.id)
      return {...latest,notes:[{...draft,title:draft.title.trim(),updatedAt:Date.now()},
        ...latest.notes.filter((item)=>item.id!==draft.id)]}
    }).then(()=>{setNote(null);setNotice('Note saved on this device')}).catch((error:unknown)=>{
      setNotice(error instanceof Error && error.message.startsWith('This note changed') ? error.message : 'Could not save the note. Your draft is still open.')
    })
  }
  function completeFocus() {
    if (!session || !focusTask) return
    const stamp = Date.now()
    const completed = focusTask.steps.filter((step)=>step.done).length
    const finish = () => run((latest)=>finishSession(latest,stamp,true),()=> {
      setDisposition(false)
      setResult({title:focusTask.title,seconds:session.plannedSeconds-remainingSeconds(session,stamp),
        completed,total:focusTask.steps.length})
    })
    if (completed < focusTask.steps.length) Alert.alert('Complete with unchecked items?', focusTask.title,[
      {text:'Cancel',style:'cancel'}, {text:'Complete',onPress:finish},
    ])
    else finish()
  }
  function moveRemaining() {
    if (!focusTask) return
    const next = readLocalDateTime(replanTime.trim())
    if (next === null || next < Date.now()) return setNotice('Enter a future work block as YYYY-MM-DD HH:mm.')
    const apply = () => run((latest) => {
      const ended = finishSession(latest,Date.now(),false)
      return {...ended,tasks:ended.tasks.map((item) => item.id===focusTask.id ? {...item,workAt:next} : item)}
    },()=> {
      setUndo({taskId:focusTask.id,oldWork:focusTask.workAt,newWork:next})
      setDisposition(false)
      setNotice('Remaining work rescheduled')
      setDate(dayStart(next))
      open('Plan')
    })
    if (focusTask.dueAt && next+remainingMinutes(focusTask)*60_000>focusTask.dueAt)
      Alert.alert('This work block crosses the deadline','The deadline stays where it is.',[
        {text:'Cancel',style:'cancel'},{text:'Apply',onPress:apply},
      ])
    else apply()
  }
  const field = {backgroundColor:colors.surface,color:colors.ink,borderColor:colors.line}
  return <SafeAreaView style={[styles.safe,{backgroundColor:focusTask ? colors.focus : colors.canvas}]} edges={['top','bottom']}>
    {session && focusTask ? <ScrollView style={{backgroundColor:colors.focus}} contentContainerStyle={styles.focusBody}>
      <Text style={[styles.label,{color:'#B7B5C9'}]}>FOCUS SESSION</Text>
      <Text accessibilityRole="header" style={[styles.hero,{color:'#F5F2FE'}]}>{focusTask.title}</Text>
      <Text accessibilityLabel="Time remaining" style={styles.timer}>{String(Math.floor(remainingSeconds(session,now)/60)).padStart(2,'0')}:{String(remainingSeconds(session,now)%60).padStart(2,'0')}</Text>
      <Text style={{color:'#B7B5C9'}}>{Math.round(100*(1-remainingSeconds(session,now)/session.plannedSeconds))}% of session elapsed</Text>
      {focusTask.steps.map((step)=><Pressable key={step.id} accessibilityRole="checkbox" accessibilityState={{checked:step.done}}
        style={[styles.taskRow,{backgroundColor:'#171924',borderColor:'#34364A'}]}
        onPress={()=>run((latest)=>({...latest,tasks:latest.tasks.map((item)=>item.id===focusTask.id
          ? {...item,steps:item.steps.map((entry)=>entry.id===step.id ? {...entry,done:!entry.done} : entry)} : item)}))}>
        <Text style={{color:'#F5F2FE'}}>{step.done ? '✓' : '○'}  {step.title}</Text>
      </Pressable>)}
      {!disposition && remainingSeconds(session,now)>0 && <View style={styles.wrap}>
        <Button colors={dark} label={session.deadline === null ? 'Resume' : 'Pause'} active onPress={()=>{
          const stamp=Date.now()
          run((latest)=>!latest.session ? latest : {...latest,session:latest.session.deadline === null
            ? {...latest.session,deadline:stamp+latest.session.pausedSeconds*1000}
            : {...latest.session,deadline:null,pausedSeconds:remainingSeconds(latest.session,stamp)}})
        }}/>
        <Button colors={dark} label="End session" onPress={()=>{
          const stamp=Date.now()
          run((latest)=>!latest.session ? latest : {...latest,session:{...latest.session,deadline:null,pausedSeconds:remainingSeconds(latest.session,stamp)}},()=>{
            setReplanTime(inputTime(new Date(addDays(stamp,1)).setHours(18,0,0,0)))
            setDisposition(true)
          })
        }}/>
      </View>}
      {(disposition || remainingSeconds(session,now)===0) && <>
        <Button colors={dark} label="Complete task" active onPress={completeFocus}/>
        <TextInput accessibilityLabel="Reschedule date and time" value={replanTime} onChangeText={setReplanTime}
          placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={dark.muted}
          style={[styles.input,{backgroundColor:dark.surface,color:dark.ink,borderColor:dark.line}]}/>
        <Button colors={dark} label="Reschedule remaining work" onPress={moveRemaining}/>
        <Button colors={dark} label="Leave task open" onPress={()=>run((latest)=>finishSession(latest,Date.now(),false),()=>setDisposition(false))}/>
      </>}
      {!!notice && <Text style={{color:dark.muted}}>{notice}</Text>}
    </ScrollView> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <View style={styles.top}><Text style={[styles.wordmark,{color:colors.ink}]}>Daymark</Text><Button colors={colors} label="Settings" onPress={()=>setSheet('settings')}/></View>
      {!plan.welcomed ? <>
        {label(displayDate(now))}
        <Text accessibilityRole="header" style={[styles.hero,{color:colors.ink}]}>{new Date(now).getHours()<12 ? 'Good morning.' : new Date(now).getHours()<17 ? 'Good afternoon.' : 'Good evening.'}</Text>
        {card(<>{heading('Your next task')}{best ? taskRow(best) : paragraph('Make a plan for what matters today.')}<Button colors={colors} label="Open Now" active onPress={()=>open('Now')}/></>,true)}
        {card(<>{heading('Quick notes')}{paragraph('Capture a thought before it slips away.')}<Button colors={colors} label="Quick note" onPress={()=>{open('Notes');openNote()}}/></>)}
        <Button colors={colors} label="View Calendar" onPress={()=>open('Calendar')}/>
      </> : <>
        {label(displayDate(now))}
        <Text accessibilityRole="header" style={[styles.hero,{color:colors.ink}]}>{tab}</Text>
        {tab === 'Now' && <>
          {card(<><View style={styles.top}>
            <View style={{flex:1}}>{label(clock(now))}<Text style={[styles.metric,{color:colors.ink}]}>{suggestions.minutes} min</Text>
              {paragraph(suggestions.activeBlock ? 'Busy until '+clock(suggestions.activeBlock.end)
                : suggestions.nextBlock && suggestions.minutes<plan.window ? 'Until '+suggestions.nextBlock.title : 'Available to focus')}</View>
            <Button colors={colors} label="Change" onPress={()=>{setWindowInput(String(plan.window));setSheet('window')}}/>
          </View></>,true)}
          {best ? <>
            {heading('Best fit')}
            {card(<>{taskRow(best)}{paragraph(remainingMinutes(best)+' minutes of work fit your '+suggestions.minutes+'-minute window.')}
              <Button colors={colors} label="Start focus" active onPress={()=>start(best)}/></>)}
            {suggestions.ranked.length>1 && heading('Alternatives')}
            {suggestions.ranked.slice(1,3).map(taskRow)}
          </> : card(<>{heading('No task fits this window')}{paragraph('Add a task or look ahead in your plan.')}
            <Button colors={colors} label="View Plan" onPress={()=>open('Plan')}/></>)}
        </>}
        {(tab==='Plan' || tab==='Calendar') && <>
          <View style={styles.top}>{heading(displayDate(date))}<Button colors={colors} label="Today" onPress={()=>setDate(dayStart(now))}/></View>
          <View style={styles.wrap}>
            <Button colors={colors} label="‹" onPress={()=>setDate(addDays(date,-1))}/>
            {[-2,-1,0,1,2].map((offset)=>{
              const item=addDays(date,offset)
              return <Button key={item} colors={colors} active={!offset} label={String(new Date(item).getDate())} onPress={()=>setDate(item)}/>
            })}
            <Button colors={colors} label="›" onPress={()=>setDate(addDays(date,1))}/>
          </View>
          {tab==='Calendar' && <>
            <Button colors={colors} label="Add busy block" onPress={()=>{
              setBlock({title:'',id:'',start:inputTime(new Date(date).setHours(9)),end:inputTime(new Date(date).setHours(10))})
              setSheet('block')
            }}/>
            {displayedBlocks.map((item)=><Pressable key={item.id} style={[styles.taskRow,{backgroundColor:colors.tint,borderColor:colors.line}]}
              accessibilityRole="button" onPress={()=>{setBlock({...item,start:inputTime(item.start),end:inputTime(item.end)});setSheet('block')}}>
              <Text style={{color:colors.ink}}>{clock(item.start)}–{clock(item.end)} · {item.title} · Busy</Text>
            </Pressable>)}
          </>}
          {heading('Work blocks')}
          {dayTasks.length ? dayTasks.map(taskRow) : paragraph('No work blocks scheduled for this day.')}
          {!!deadlines.length && <>{heading('Due')}{deadlines.map(taskRow)}</>}
          {tab==='Plan' && <>{heading('Unscheduled')}{unscheduled.length ? unscheduled.map(taskRow) : paragraph('All open tasks have a work block.')}</>}
        </>}
        {tab==='Notes' && <>
          {card(<>{heading('Instant note')}{paragraph('Ideas, lists and things to remember.')}
            <Button colors={colors} label="New note" active onPress={()=>openNote()}/></>,true)}
          {heading('Recent notes')}
          {plan.notes.length ? plan.notes.map((item)=><Pressable key={item.id} accessibilityRole="button" onPress={()=>openNote(item)}
            style={[styles.taskRow,{backgroundColor:colors.surface,borderColor:colors.line}]}>
            <View style={{gap:6,flex:1}}><Text style={[styles.rowTitle,{color:colors.ink}]}>{item.title || 'Untitled note'}</Text>
              <Text numberOfLines={2} style={{color:colors.muted}}>{item.body}</Text>{label(displayDate(item.updatedAt))}</View>
          </Pressable>) : paragraph('Saved notes will appear here.')}
        </>}
      </>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{notice}</Text>}
      {!!undo && <Button colors={colors} label="Undo reschedule" onPress={()=>{
        run((latest)=>({...latest,tasks:latest.tasks.map((item)=>item.id===undo.taskId && item.workAt===undo.newWork
          ? {...item,workAt:undo.oldWork} : item)}),()=>{setUndo(null);setNotice('Previous work block restored')})
      }}/>}
    </ScrollView>}
    {!focusTask && plan.welcomed && <View style={[styles.nav,{backgroundColor:colors.surface,borderColor:colors.line}]}>
      {tabs.map((item)=><Pressable key={item} accessibilityRole="tab" accessibilityState={{selected:tab===item}}
        onPress={()=>{setTab(item);setNotice('')}} style={[styles.tab,{backgroundColor:tab===item ? colors.tint : colors.surface}]}>
        <Text style={{color:tab===item ? colors.accent : colors.muted,fontWeight:'700',fontSize:13}}>{item}</Text>
      </Pressable>)}
      <Pressable accessibilityRole="button" accessibilityLabel="Add task" onPress={()=>setEditor('new')}
        style={[styles.plus,{backgroundColor:colors.accent}]}><Text style={{color:colors.onAccent,fontSize:28,lineHeight:32}}>+</Text></Pressable>
    </View>}
    {!!editor && !protection && <TaskEditor original={editor==='new' ? null : editor} colors={colors}
      close={()=>setEditor(null)} save={saveTask}
      remove={(task)=>mutate((latest)=>{
        if (JSON.stringify(latest.tasks.find((item)=>item.id===task.id))!==JSON.stringify(task)) throw new Error('This task changed while you were editing.')
        return {...latest,tasks:latest.tasks.filter((item)=>item.id!==task.id),session:latest.session?.taskId===task.id ? null : latest.session}
      })}/>}
    {!!note && !protection && <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setNote(null)}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:colors.canvas}} contentContainerStyle={styles.sheet}>
        {heading('Instant note')}
        <TextInput accessibilityLabel="Note title" autoFocus value={note.title} onChangeText={(title)=>setNote({...note,title})}
          style={[styles.input,field]} placeholder="Title" placeholderTextColor={colors.muted} maxLength={160}/>
        <TextInput accessibilityLabel="Note text" multiline value={note.body} onChangeText={(body)=>setNote({...note,body})}
          style={[styles.input,field,{minHeight:160,textAlignVertical:'top'}]} placeholder="Write something…" placeholderTextColor={colors.muted} maxLength={12000}/>
        <Button colors={colors} label="Save note" active onPress={()=>upsertNote(note)}/>
        <Button colors={colors} label="Cancel" onPress={()=>Alert.alert('Discard this draft?','Your saved note stays as it was.',[
          {text:'Keep editing',style:'cancel'},{text:'Discard',style:'destructive',onPress:()=>setNote(null)},
        ])}/>
        {!!plan.notes.find((item)=>item.id===note.id) && <Button colors={colors} label="Delete note" onPress={()=>Alert.alert('Delete note?',note.title,[
          {text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>run((latest)=>{checkNote(latest,note.id);return {...latest,notes:latest.notes.filter((item)=>item.id!==note.id)}},()=>setNote(null))},
        ])}/>}
        {!!notice && paragraph(notice)}
      </ScrollView>
    </Modal>}
    {!!sheet && !protection && <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setSheet(null)}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{backgroundColor:colors.canvas}} contentContainerStyle={styles.sheet}>
        {heading(sheet==='window' ? 'Available time' : sheet==='settings' ? 'Settings' : sheet==='reminders' ? 'Notifications' : 'Busy block')}
        {sheet==='window' && <>
          <View style={styles.wrap}>{[15,25,30,45,60,90].map((value)=><Button key={value} colors={colors}
            label={value+' min'} active={windowInput===String(value)} onPress={()=>setWindowInput(String(value))}/>)}</View>
          <TextInput accessibilityLabel="Custom minutes" value={windowInput} onChangeText={setWindowInput} inputMode="numeric" maxLength={3} style={[styles.input,field]}/>
          <Button colors={colors} label="Apply" active onPress={()=>{
            const value=Number(windowInput)
            if (!Number.isInteger(value) || value<1 || value>480) return setNotice('Enter 1 to 480 minutes.')
            run((latest)=>({...latest,window:value}),()=>{setNotice('');setSheet(null)})
          }}/>
        </>}
        {sheet==='settings' && <>
          {heading('Appearance')}
          <View style={styles.wrap}>{(['system','light','dark'] as const).map((mode)=><Button key={mode} colors={colors}
            active={mode===plan.theme} label={mode[0].toUpperCase()+mode.slice(1)} onPress={()=>run((latest)=>({...latest,theme:mode}))}/>)}</View>
          {heading('Cloud sync')}<CloudSettings cloud={cloud} colors={colors}/>
          <Button colors={colors} label="Notifications" onPress={()=>setSheet('reminders')}/>
          {heading('Privacy & security')}<LockSettings colors={colors} close={()=>setSheet(null)}/>
          <Button colors={colors} label="Back to Home" onPress={()=>run((latest)=>({...latest,welcomed:false}),()=>setSheet(null))}/>
        </>}
        {sheet==='reminders' && <>
          {paragraph(notificationPermission ? 'Local notifications are enabled.' : 'Local notifications are disabled.')}
          {!notificationPermission && <Button colors={colors} label="Allow notifications" active onPress={()=>{
            void requestPermission().then((granted)=>{
              setNotificationPermission(granted)
              if (granted) void reconcileReminders(plan,scope).catch(()=>setNotice('Reminders could not be scheduled.'))
            }).catch(()=>setNotice('Notification permissions are unavailable.'))
          }}/>}
          {!notificationPermission && <Button colors={colors} label="Open iPhone settings" onPress={()=>void Linking.openSettings()}/>}
          <Button colors={colors} label={plan.hideTitles===false ? 'Hide titles in alerts' : 'Show titles in alerts'}
            onPress={()=>run((latest)=>({...latest,hideTitles:latest.hideTitles===false}))}/>
          {snooze && card(<>{heading('Snooze '+snooze.title)}
            <View style={styles.wrap}>{[10,30,60].map((minutes)=><Button key={minutes} colors={colors} label={minutes+' min'}
              onPress={()=>run((latest)=>({...latest,snoozes:{...latest.snoozes,[snooze.id]:Date.now()+minutes*60_000}}),()=>setSnooze(null))}/>)}</View></>)}
          {heading('Upcoming reminders')}
          {plan.tasks.filter((task)=>!task.doneAt && task.workAt!==null && task.remindBefore!=null && task.workAt-task.remindBefore*60_000>now)
            .map((task)=><View key={task.id} style={styles.wrap}>{taskRow(task)}<Button colors={colors} label="Snooze" onPress={()=>setSnooze(task)}/></View>)}
        </>}
        {sheet==='block' && <>
          <TextInput accessibilityLabel="Block title" value={block.title} onChangeText={(title)=>setBlock({...block,title})}
            style={[styles.input,field]} placeholder="Title" placeholderTextColor={colors.muted} maxLength={160}/>
          {(['start','end'] as const).map((key)=><TextInput key={key} accessibilityLabel={key+' date and time'} value={block[key]}
            onChangeText={(value)=>setBlock({...block,[key]:value})} style={[styles.input,field]} placeholder="YYYY-MM-DD HH:mm" placeholderTextColor={colors.muted}/>)}
          <Button colors={colors} label="Save block" active onPress={()=>{
            const start=readLocalDateTime(block.start.trim()),end=readLocalDateTime(block.end.trim())
            if (!block.title.trim() || start===null || end===null || end<=start) return setNotice('Enter a title and valid start and end times.')
            run((latest)=>({...latest,blocks:[...latest.blocks.filter((item)=>item.id!==block.id),
              {id:block.id || randomUUID(),title:block.title.trim(),start,end}]}),()=>{setNotice('');setSheet(null)})
          }}/>
          {!!block.id && <Button colors={colors} label="Delete block" onPress={()=>Alert.alert('Delete this block?',block.title,[
            {text:'Cancel',style:'cancel'},{text:'Delete',style:'destructive',onPress:()=>run((latest)=>({...latest,blocks:latest.blocks.filter((item)=>item.id!==block.id)}),()=>setSheet(null))},
          ])}/>}
        </>}
        {!!notice && paragraph(notice)}
        <Button colors={colors} label="Close" onPress={()=>{setNotice('');setSheet(null)}}/>
      </ScrollView>
    </Modal>}
    {!!result && !protection && <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={()=>setResult(null)}>
      <ScrollView style={{backgroundColor:colors.canvas}} contentContainerStyle={styles.sheet}>
        {label('COMPLETED')}{heading(result.title)}
        {paragraph(Math.floor(result.seconds/60)+' min '+result.seconds%60+' sec focused')}
        {paragraph(result.completed+' of '+result.total+' checklist items complete')}
        <Button colors={colors} label="View Plan" active onPress={()=>{setResult(null);open('Plan')}}/>
        {!!best && <Button colors={colors} label="Start next task" onPress={()=>{setResult(null);start(best)}}/>}
        <Button colors={colors} label="Back to Home" onPress={()=>run((latest)=>({...latest,welcomed:false}),()=>setResult(null))}/>
      </ScrollView>
    </Modal>}
  </SafeAreaView>
}
const styles=StyleSheet.create({
  safe:{flex:1},center:{flex:1,alignItems:'center',justifyContent:'center'},
  content:{paddingHorizontal:16,paddingTop:8,paddingBottom:122,gap:15},
  top:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:10},
  wordmark:{fontSize:19,fontWeight:'800',letterSpacing:-.6},
  hero:{fontSize:42,fontWeight:'800',letterSpacing:-1.7},
  section:{fontSize:21,fontWeight:'700',letterSpacing:-.5},paragraph:{fontSize:15,lineHeight:21},
  label:{fontSize:12,fontWeight:'700',letterSpacing:.6},metric:{fontSize:38,fontWeight:'800',fontVariant:['tabular-nums']},
  card:{borderWidth:1,borderRadius:24,padding:16,gap:12},
  taskRow:{flexDirection:'row',alignItems:'center',borderWidth:1,borderRadius:16,minHeight:60,padding:12,gap:12},
  rowTitle:{fontSize:16,fontWeight:'700'},dot:{width:8,height:8,borderRadius:4},
  nav:{position:'absolute',left:16,right:16,bottom:30,flexDirection:'row',borderWidth:1,borderRadius:26,
    padding:6,gap:3,alignItems:'center',shadowColor:'#000',shadowOpacity:.14,shadowRadius:12,shadowOffset:{width:0,height:4}},
  tab:{minHeight:44,borderRadius:20,flex:1,alignItems:'center',justifyContent:'center'},
  plus:{width:46,height:46,borderRadius:23,alignItems:'center',justifyContent:'center'},
  wrap:{flexDirection:'row',flexWrap:'wrap',gap:6},
  input:{borderWidth:1,padding:14,borderRadius:14,fontSize:16,minHeight:48},
  sheet:{padding:16,paddingTop:26,paddingBottom:48,gap:14},
  focusBody:{padding:20,paddingBottom:50,gap:22},timer:{color:'#E8E5FF',fontSize:72,fontWeight:'800',fontVariant:['tabular-nums']},
})
