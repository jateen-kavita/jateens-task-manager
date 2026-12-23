import { randomUUID } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import type { CloudSession } from '../data/cloud'
import { play } from '../platform/sounds'
import { attachmentLimit, type Attachment, type Plan } from '../domain/planner'

const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'audio/mp4': 'm4a' }
const longestSide = 2048

function folder() {
  const directory = new Directory(Paths.document, 'attachments')
  if (!directory.exists) directory.create({ intermediates: true })
  return directory
}
export const fileFor = (item: Attachment) => new File(folder(), item.id + '.' + extensions[item.mime])
const marker = (id: string) => new File(folder(), id + '.uploaded')

// Screens re-render when a download lands.
const listeners = new Set<() => void>()
export function watchAttachments(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
const changed = () => listeners.forEach((listener) => listener())

/** Copies a captured file into app storage and describes it for the note. */
export async function importFile(uri: string, kind: Attachment['kind'], mime: string, seconds?: number): Promise<Attachment> {
  const id = randomUUID()
  const target = new File(folder(), id + '.' + extensions[mime])
  await new File(uri).copy(target)
  const size = target.size
  if (!size || size > attachmentLimit.bytes) {
    target.delete()
    throw new Error(kind === 'audio' ? 'That recording is too long to attach.' : 'That photo is too large to attach.')
  }
  const sha256 = (await target.digest('SHA-256')).toLowerCase()
  const item: Attachment = { id, kind, mime, size, sha256, createdAt: Date.now() }
  if (seconds !== undefined) item.seconds = Math.round(seconds)
  return item
}

async function shrink(asset: ImagePicker.ImagePickerAsset) {
  const context = ImageManipulator.manipulate(asset.uri)
  if (Math.max(asset.width, asset.height) > longestSide) {
    context.resize(asset.width >= asset.height ? { width: longestSide } : { height: longestSide })
  }
  const image = await context.renderAsync()
  const saved = await image.saveAsync({ compress: 0.72, format: SaveFormat.JPEG })
  return importFile(saved.uri, 'image', 'image/jpeg')
}

export async function pickPhotos(room: number) {
  if (room <= 0) throw new Error('A note can hold ' + attachmentLimit.count + ' attachments.')
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: room, quality: 1 })
  if (result.canceled) return []
  const items = await Promise.all(result.assets.slice(0, room).map(shrink))
  play('photo')
  return items
}

export async function takePhoto(room: number) {
  if (room <= 0) throw new Error('A note can hold ' + attachmentLimit.count + ' attachments.')
  const permission = await ImagePicker.requestCameraPermissionsAsync()
  if (!permission.granted) throw new Error('Allow camera access in Settings to take a photo.')
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
  if (result.canceled || !result.assets[0]) return []
  const item = await shrink(result.assets[0])
  play('photo')
  return [item]
}

/** Deletes local copies of attachments that were captured but not kept. */
export function discard(items: Attachment[]) {
  for (const item of items) {
    try {
      const file = fileFor(item)
      if (file.exists) file.delete()
      if (marker(item.id).exists) marker(item.id).delete()
    } catch { /* already gone */ }
  }
}

/** A note brought back from the trash uploads its files again: the server may have dropped them when it was deleted. */
export function uploadAgain(items: Attachment[]) {
  for (const item of items) {
    try { if (marker(item.id).exists) marker(item.id).delete() } catch { /* already gone */ }
  }
}

/** Removes every photo and recording from this phone, when the account leaves it. */
export function clearAttachments() {
  try { const directory = folder(); if (directory.exists) directory.delete() } catch { /* nothing stored */ }
}
/** Photos and recordings that have not reached the account yet. */
export const waitingUploads = (plan: Plan) => {
  try { return plan.notes.flatMap((note) => note.attachments ?? []).filter((item) => fileFor(item).exists && !marker(item.id).exists).length } catch { return 0 }
}

let transferring = false
/** Uploads new attachments and downloads missing ones after a sync. */
export async function transferAttachments(plan: Plan, session: CloudSession) {
  if (transferring) return
  transferring = true
  try {
    const referenced = new Set<string>()
    for (const note of plan.notes) {
      for (const item of note.attachments ?? []) {
        referenced.add(item.id)
        const file = fileFor(item)
        if (file.exists) {
          if (!marker(item.id).exists && await session.uploadAttachment(item.id, file, item.mime)) marker(item.id).create()
        } else {
          const bytes = await session.downloadAttachment(item.id)
          if (bytes) {
            await file.write(bytes)
            marker(item.id).create()
            changed()
          }
        }
      }
    }
    // Files of deleted notes stay while the note can still be brought back.
    for (const item of plan.trash ?? []) if (item.kind === 'note') for (const file of item.value.attachments ?? []) referenced.add(file.id)
    // Drop files no note uses anymore, keeping a day's grace for notes still being edited.
    const stale = Date.now() - 86_400_000
    for (const entry of folder().list()) {
      if (!(entry instanceof File)) continue
      const id = entry.name.split('.')[0]
      if (referenced.has(id)) continue
      const modified = entry.info().modificationTime ?? Date.now()
      if (modified < stale) entry.delete()
    }
  } catch {
    // Offline or not yet synced: the next sync retries.
  } finally {
    transferring = false
  }
}
