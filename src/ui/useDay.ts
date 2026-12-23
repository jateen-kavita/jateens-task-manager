import { useRef, useState } from 'react'

/** The day a screen shows. While it is today, it moves on with midnight, so the app never opens on yesterday. */
export function useDay(today: number) {
  const [day, setDay] = useState(today)
  const seen = useRef(today)
  if (seen.current !== today) {
    const followed = day === seen.current
    seen.current = today
    if (followed) { setDay(today); return [today, setDay] as const }
  }
  return [day, setDay] as const
}
