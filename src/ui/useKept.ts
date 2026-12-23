import { useCallback, useState } from 'react'

const kept = new Map<string, unknown>()
/**
 * State inside a pop-up that survives the pop-up being closed for the lock screen. `forget` it when the person is done with it.
 */
export function useKept<T>(key: string, initial: () => T) {
  const [value, setValue] = useState<T>(() => kept.has(key) ? kept.get(key) as T : initial())
  const set = useCallback((next: T) => { kept.set(key, next); setValue(next) }, [key])
  return [value, set] as const
}
export function forgetKept(prefix: string) {
  for (const key of kept.keys()) if (key.startsWith(prefix)) kept.delete(key)
}
