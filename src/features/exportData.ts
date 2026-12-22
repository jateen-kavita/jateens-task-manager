import { Share } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import { backupJson, dayText, tasksCsv } from '../domain/export'
import type { Plan } from '../domain/planner'
import { fileFor } from './attachments'

/** Photos and recordings beyond this are left out: the backup is put together in memory. */
const attachmentBytes = 60_000_000

/** Makes the file and opens the iOS share sheet. Returns whether it was shared and how many attachments could not be included. */
export async function exportData(plan: Plan, kind: 'backup' | 'tasks') {
  const now = Date.now()
  let left = 0
  let text: string
  if (kind === 'tasks') text = tasksCsv(plan.tasks)
  else {
    const files: Record<string, string> = {}
    let room = attachmentBytes
    for (const item of plan.notes.flatMap((note) => note.attachments ?? [])) {
      const file = fileFor(item)
      if (!file.exists || item.size > room) { left++; continue }
      files[item.id] = await file.base64()
      room -= item.size
    }
    text = backupJson(plan, files, now)
  }
  const folder = new Directory(Paths.cache, 'export')
  // Clears a copy left behind if the app was closed while sharing.
  if (folder.exists) folder.delete()
  folder.create({ intermediates: true })
  try {
    const file = new File(folder, 'Daymark ' + (kind === 'tasks' ? 'tasks ' : 'backup ') + dayText(now) + (kind === 'tasks' ? '.csv' : '.json'))
    file.create()
    await file.write(text)
    const result = await Share.share({ url: file.uri })
    return { shared: result.action === Share.sharedAction, left }
  } finally {
    // The exported copy is not locked, so it does not stay in the app.
    if (folder.exists) folder.delete()
  }
}
