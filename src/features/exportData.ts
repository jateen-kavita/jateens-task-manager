import { Share } from 'react-native'
import { Directory, File, Paths } from 'expo-file-system'
import * as Print from 'expo-print'
import { dayText, planHtml, tasksCsv } from '../domain/export'
import type { Plan } from '../domain/planner'
import { fileFor } from './attachments'

/** Photos beyond this are left out of the PDF: the page is put together in memory. */
const photoBytes = 25_000_000

/** Makes the file and opens the iOS share sheet. Returns whether it was shared and how many photos could not be included. */
export async function exportData(plan: Plan, kind: 'pdf' | 'csv') {
  const now = Date.now()
  let left = 0
  const folder = new Directory(Paths.cache, 'export')
  // Clears a copy left behind if the app was closed while sharing.
  if (folder.exists) folder.delete()
  folder.create({ intermediates: true })
  try {
    const file = new File(folder, 'Daymark ' + dayText(now) + '.' + kind)
    if (kind === 'csv') {
      file.create()
      await file.write(tasksCsv(plan.tasks))
    } else {
      const photos: Record<string, string> = {}
      let room = photoBytes
      for (const item of plan.notes.flatMap((note) => note.attachments ?? [])) {
        if (item.kind !== 'image') continue
        const photo = fileFor(item)
        if (!photo.exists || item.size > room) { left++; continue }
        photos[item.id] = 'data:' + item.mime + ';base64,' + await photo.base64()
        room -= item.size
      }
      // A4, in points.
      const { uri } = await Print.printToFileAsync({ html: planHtml(plan, photos, now), width: 595, height: 842, margins: { top: 40, bottom: 40, left: 40, right: 40 } })
      await new File(uri).move(file)
    }
    const result = await Share.share({ url: new File(folder, file.name).uri })
    return { shared: result.action === Share.sharedAction, left }
  } finally {
    // The exported copy is not locked, so it does not stay in the app.
    if (folder.exists) folder.delete()
  }
}
