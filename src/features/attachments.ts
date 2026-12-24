import { randomUUID } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as ImagePicker from 'expo-image-picker'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { CloudError, type CloudSession } from '../data/cloud'
import { play } from '../platform/sounds'
import { attachmentBytes, attachmentLimit, type Attachment, type Plan } from '../domain/planner'

const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'audio/mp4': 'm4a', 'application/pdf': 'pdf' }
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
export async function importFile(uri: string, kind: Attachment['kind'], mime: string, seconds?: number, name?: string): Promise<Attachment> {
  const id = randomUUID()
  const target = new File(folder(), id + '.' + extensions[mime])
  await new File(uri).copy(target)
  const size = target.size
  if (!size || size > attachmentBytes(kind)) {
    target.delete()
    throw new Error(kind === 'pdf' ? size ? 'That PDF is larger than ' + attachmentLimit.pdf / 1_000_000 + ' MB.' : 'That PDF is empty.' : kind === 'audio' ? 'That recording is too long to attach.' : 'That photo is too large to attach.')
  }
  const sha256 = await sha(target)
  const item: Attachment = { id, kind, mime, size, sha256, createdAt: Date.now() }
  if (seconds !== undefined) item.seconds = Math.round(seconds)
  if (name) item.name = name.slice(0, 120)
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

/** Lets the person choose PDFs from Files, iCloud Drive and the like. */
export async function pickDocuments(room: number) {
  if (room <= 0) throw new Error('A note can hold ' + attachmentLimit.count + ' attachments.')
  const picked = await File.pickFileAsync({ multipleFiles: true, mimeTypes: ['application/pdf'] })
  if (picked.canceled) return []
  if (picked.result.length > room) throw new Error('A note can hold ' + attachmentLimit.count + ' attachments. There is room for ' + room + ' more.')
  const items: Attachment[] = []
  try {
    for (const file of picked.result) items.push(await importFile(file.uri, 'pdf', 'application/pdf', undefined, decodeURIComponent(file.name).replace(/\.pdf$/i, '')))
  } catch (error) { discard(items); throw error }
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
/** Photos, recordings and PDFs that have not reached the account yet. */
export const waitingUploads = (plan: Plan) => {
  try { return plan.notes.flatMap((note) => note.attachments ?? []).filter((item) => fileFor(item).exists && !marker(item.id).exists).length } catch { return 0 }
}

const sha = async (file: File) => (await file.digest('SHA-256')).toLowerCase()
const partsOf = (item: Attachment) => Math.ceil(item.size / attachmentLimit.part)
/** Sends a file, a large one in parts. Returns false while its note has not reached the account yet. */
async function upload(item: Attachment, file: File, session: CloudSession) {
  const parts = partsOf(item)
  if (parts < 2) return session.uploadAttachment(item.id, file, item.mime)
  const handle = file.open()
  try {
    for (let part = 0; part < parts; part++) {
      handle.offset = part * attachmentLimit.part
      if (!await session.uploadPart(item.id, part, await handle.readBytes(attachmentLimit.part), item.mime)) return false
    }
  } finally { handle.close() }
  return true
}
/** Fetches a file; it only takes its place when it is complete and exactly what was sent. Returns false when it isn't there yet. */
async function download(item: Attachment, file: File, session: CloudSession) {
  const arriving = new File(folder(), item.id + '.part')
  if (arriving.exists) arriving.delete()
  arriving.create()
  try {
    const parts = partsOf(item), handle = arriving.open()
    try {
      for (let part = 0; part < parts; part++) {
        const bytes = await session.downloadAttachment(item.id, parts < 2 ? undefined : part)
        if (!bytes) return false
        await handle.writeBytes(bytes)
      }
    } finally { handle.close() }
    if (arriving.size !== item.size || await sha(arriving) !== item.sha256) throw new Error('The download is damaged.')
    await arriving.move(file)
    return true
  } finally {
    const left = new File(folder(), item.id + '.part')
    if (left.exists) left.delete()
  }
}

let transferring = false
/** Files that could not be sent or fetched, with the time to try them again. The others go on without them. */
const waiting = new Map<string, number>()
/** Uploads new attachments and downloads missing ones after a sync. */
export async function transferAttachments(plan: Plan, session: CloudSession) {
  if (transferring) return
  transferring = true
  try {
    const referenced = new Set<string>()
    for (const item of plan.notes.flatMap((note) => note.attachments ?? [])) {
      referenced.add(item.id)
      const file = fileFor(item)
      if ((waiting.get(item.id) ?? 0) > Date.now() || (file.exists && marker(item.id).exists)) continue
      try {
        if (file.exists) {
          if (await upload(item, file, session)) marker(item.id).create()
        } else if (await download(item, file, session)) {
          marker(item.id).create()
          changed()
        }
        waiting.delete(item.id)
      } catch (error) {
        // Without a connection or a login there is no point in going on; anything else is about this file only.
        if (error instanceof CloudError && ['offline', 'sign-in', 'throttled'].includes(error.code)) throw error
        waiting.set(item.id, Date.now() + 15 * 60_000)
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
