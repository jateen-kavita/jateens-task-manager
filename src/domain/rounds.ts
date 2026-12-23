import type { Session } from './planner.ts'

/** Focus and break lengths in minutes, chosen by the person. */
export type Breaks = { focus: number; rest: number }
export type Round = { kind: 'focus' | 'break'; seconds: number }
export const breakLimits = { focus: [5, 240], rest: [1, 60] } as const
const clamp = (value: number, [low, high]: readonly [number, number]) => Math.min(high, Math.max(low, Math.round(value) || low))
export const tidyBreaks = ({ focus, rest }: Breaks): Breaks => ({ focus: clamp(focus, breakLimits.focus), rest: clamp(rest, breakLimits.rest) })

/** A tail of focus shorter than this is not worth a break before it. */
const shortest = 5 * 60
/**
 * Splits `total` seconds into focus and break rounds. Breaks count inside the total, so a task still ends on time, and it never
 * ends with a break: a last stretch with room for a whole break after it simply ends earlier.
 */
export function planRounds(total: number, breaks: Breaks): Round[] {
  const { focus, rest } = tidyBreaks(breaks)
  const on = focus * 60, off = rest * 60
  const rounds: Round[] = []
  let left = total
  while (left - on - off >= shortest) {
    rounds.push({ kind: 'focus', seconds: on }, { kind: 'break', seconds: off })
    left -= on + off
  }
  return [...rounds, { kind: 'focus', seconds: left - on >= off ? on : left }]
}

const left = (session: Session, now: number) => session.deadline === null ? session.pausedSeconds
  : Math.min(session.plannedSeconds, Math.max(0, Math.ceil((session.deadline - now) / 1000)))
export const onBreak = (session: Session) => session.rounds?.[session.round ?? 0]?.kind === 'break'
const later = (session: Session) => session.rounds?.slice((session.round ?? 0) + 1) ?? []
const sum = (rounds: Round[]) => rounds.reduce((total, round) => total + round.seconds, 0)

/** Starts the next round at `at`. */
function step(session: Session, at: number): Session {
  const next = session.rounds![(session.round ?? 0) + 1]
  const done = session.plannedSeconds - left(session, at)
  return { ...session, round: (session.round ?? 0) + 1, spent: (session.spent ?? 0) + (onBreak(session) ? 0 : done), used: (session.used ?? 0) + done,
    plannedSeconds: next.seconds, startedAt: at, deadline: at + next.seconds * 1000, pausedSeconds: next.seconds }
}
/** The session as it stands at `now`: rounds follow each other by the clock, also while the app was closed. Same object when nothing changed. */
export function sessionAt(session: Session, now: number): Session {
  let current = session
  while (current.deadline !== null && now >= current.deadline && later(current).length) current = step(current, current.deadline)
  return current
}
/** A timer (see focusFromNow) split into rounds; without breaks, or when it is too short for one, it stays a single countdown. */
export function withRounds<T extends Pick<Session, 'plannedSeconds' | 'startedAt' | 'pausedSeconds'> & { deadline: number }>(timer: T, breaks: Breaks | null, now: number): Omit<Session, 'taskId'> {
  if (!breaks) return timer
  const rounds = planRounds(timer.plannedSeconds, breaks)
  const start = timer.deadline - timer.plannedSeconds * 1000
  const { taskId: _, ...session } = sessionAt({ ...timer, taskId: '', rounds, round: 0, spent: 0, used: 0, total: timer.plannedSeconds,
    plannedSeconds: rounds[0].seconds, pausedSeconds: rounds[0].seconds, deadline: start + rounds[0].seconds * 1000 }, now)
  return session
}
/** Seconds really worked in this session, without its breaks. */
export function focusedIn(session: Session, now: number) {
  const current = sessionAt(session, now)
  return (current.spent ?? 0) + (onBreak(current) ? 0 : current.plannedSeconds - left(current, now))
}
/** Seconds of focus still to come. */
export function focusLeft(session: Session, now: number) {
  const current = sessionAt(session, now)
  return (onBreak(current) ? 0 : left(current, now)) + sum(later(current).filter((round) => round.kind === 'focus'))
}
/** When the last round ends, breaks included. */
export function sessionEnds(session: Session, now: number) {
  const current = sessionAt(session, now)
  return (current.deadline ?? now + current.pausedSeconds * 1000) + sum(later(current)) * 1000
}
/** Ends the break early and starts the next focus round. */
export function skipBreak(session: Session, now: number): Session {
  const current = sessionAt(session, now)
  return onBreak(current) && later(current).length ? step(current, now) : current
}
/** Makes the current break longer; everything after it moves along. */
export function longerBreak(session: Session, minutes: number, now: number): Session {
  const current = sessionAt(session, now)
  if (!onBreak(current)) return current
  const seconds = minutes * 60
  return { ...current, plannedSeconds: current.plannedSeconds + seconds, pausedSeconds: current.pausedSeconds + seconds, total: (current.total ?? 0) + seconds,
    deadline: current.deadline === null ? null : current.deadline + seconds * 1000,
    rounds: current.rounds!.map((round, i) => i === current.round ? { ...round, seconds: round.seconds + seconds } : round) }
}
/** Splits the rest of a running session again with other lengths, or into one stretch without breaks (null). Time already worked is kept. */
export function changeBreaks(session: Session, breaks: Breaks | null, now: number): Session {
  const current = sessionAt(session, now)
  const total = current.total ?? current.plannedSeconds
  const used = (current.used ?? 0) + current.plannedSeconds - left(current, now)
  const rest = total - used
  if (rest < 60) return current
  const rounds: Round[] = breaks ? planRounds(rest, breaks) : [{ kind: 'focus', seconds: rest }]
  const first = rounds[0].seconds
  return { ...current, rounds, round: 0, spent: focusedIn(current, now), used, total, plannedSeconds: first, startedAt: now, pausedSeconds: first,
    deadline: current.deadline === null ? null : now + first * 1000 }
}
/** The moments a running session needs an alert for: every change of round, and the end. */
export function roundEnds(session: Session, now: number): { at: number; next: Round | null }[] {
  const current = sessionAt(session, now)
  if (current.deadline === null || current.deadline <= now) return []
  let at = current.deadline
  return [null, ...later(current)].map((_, i, list) => {
    const next = (list[i + 1] as Round | undefined) ?? null
    const moment = { at, next }
    if (next) at += next.seconds * 1000
    return moment
  })
}
