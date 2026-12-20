import * as BackgroundTask from 'expo-background-task'
import * as TaskManager from 'expo-task-manager'
import Constants from 'expo-constants'
import { CloudSession } from '../data/cloud'
import { readWorkspace, writeWorkspace } from '../data/local'
import { acceptChanges } from '../domain/workspace'
import { reconcileReminders } from './reminders'
import { syncNextUpWidget } from './widget'

const refreshTask = 'daymark-background-refresh'
/** Expo Go has no background tasks on iOS; the installed app does. */
const supported = Constants.executionEnvironment !== 'storeClient'

/**
 * While Daymark is closed, iOS wakes it now and then (roughly every 15+ minutes, at the
 * system's discretion). Each wake downloads changes made on other devices into the cache and
 * reschedules reminders, so a task added elsewhere still reminds you. Uploads stay with the open app.
 */
if (supported) TaskManager.defineTask(refreshTask, async () => {
  try {
    const session = await CloudSession.restore()
    if (!session) return BackgroundTask.BackgroundTaskResult.Success
    let workspace = await readWorkspace(session.scope)
    if (!workspace.sync.bootstrapped) return BackgroundTask.BackgroundTaskResult.Success
    for (let i = 0; i < 10; i++) {
      const page = await session.changes(workspace.sync.cursor)
      const next = acceptChanges(workspace, page.changes)
      workspace = { ...next, sync: { ...next.sync, cursor: page.cursor } }
      if (!page.more) break
    }
    // The open app may have saved meanwhile; only write if the cache didn't move under us.
    const latest = await readWorkspace(session.scope)
    if (latest.sync.cursor <= workspace.sync.cursor && JSON.stringify(latest.sync.pending) === JSON.stringify(workspace.sync.pending)) {
      await writeWorkspace(session.scope, workspace)
    }
    await reconcileReminders(workspace.plan, session.scope)
    syncNextUpWidget(workspace.plan)
    session.close()
    return BackgroundTask.BackgroundTaskResult.Success
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed
  }
})

export async function registerBackgroundRefresh() {
  if (!supported) return
  try {
    if (await BackgroundTask.getStatusAsync() !== BackgroundTask.BackgroundTaskStatus.Available) return
    if (!await TaskManager.isTaskRegisteredAsync(refreshTask)) {
      await BackgroundTask.registerTaskAsync(refreshTask, { minimumInterval: 15 })
    }
  } catch { /* background refresh is a bonus; the app works without it */ }
}
