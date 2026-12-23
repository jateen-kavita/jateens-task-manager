import { useEffect, useRef } from 'react'
import { readDraft, writeDraft } from '../data/local'
import type { Note } from '../domain/planner'
import { fileFor } from './attachments'

/** `links` are the tasks the note is linked to, where they can be changed. */
export type NoteDraft = Pick<Note, 'title' | 'body' | 'attachments'> & { links?: string[] }
let queue: Promise<unknown> = Promise.resolve()
const write = (id: string, value: unknown) => { queue = queue.then(() => writeDraft(id, value)).catch(() => undefined) }

/**
 * Keeps what is being typed in a note on the phone while it is unsaved. If iOS closes the app, `restore` gets it back the next
 * time the note opens. Saving, clearing or leaving the note on purpose forgets it.
 */
export function useNoteDraft(id: string, draft: NoteDraft, dirty: boolean, restore: (draft: NoteDraft) => void) {
  const ready = useRef(false)
  const latest = useRef({ restore, dirty })
  latest.current = { restore, dirty }
  useEffect(() => {
    let alive = true
    ready.current = false
    void queue.then(() => readDraft(id)).catch(() => null).then((saved) => {
      if (!alive) return
      ready.current = true
      const value = saved as NoteDraft | null
      if (!value || latest.current.dirty || typeof value.title !== 'string' || typeof value.body !== 'string') return
      const attachments = (value.attachments ?? []).filter((item) => fileFor(item).exists)
      latest.current.restore({ title: value.title, body: value.body, attachments, ...(Array.isArray(value.links) ? { links: value.links } : {}) })
    })
    return () => { alive = false; write(id, null) }
  }, [id])
  const { title, body, attachments } = draft, links = draft.links?.join()
  useEffect(() => {
    if (!ready.current) return
    const timer = setTimeout(() => write(id, dirty ? { title, body, attachments, ...(links === undefined ? {} : { links: links ? links.split(',') : [] }) } : null), 400)
    return () => clearTimeout(timer)
  }, [id, title, body, attachments, links, dirty])
}
