import { useCallback, useRef, type ComponentRef } from 'react'
import { AppState, Dimensions, type ScrollView, type View } from 'react-native'
import { useFocusEffect } from 'expo-router'

/** Coming back within this time (say, after editing a task) keeps your place. */
const KEEP = 2 * 60_000

/** Opens a long screen at the current time: the now line lands about a third of the way down, if it would start lower than that. */
export function useOpenAtNow() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  const content = useRef<ComponentRef<typeof View>>(null)
  const line = useRef<ComponentRef<typeof View>>(null)
  const left = useRef(0)
  useFocusEffect(useCallback(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const jump = (animated: boolean, tries = 5) => {
      // The screen needs a moment to lay out before anything can be measured.
      timer = setTimeout(() => {
        if (!line.current || !content.current) { if (tries && !left.current) jump(animated, tries - 1); return }
        line.current.measureLayout(content.current, (_x, y) => {
          const height = Dimensions.get('window').height
          scroll.current?.scrollTo({ y: y > height * 0.55 ? y - height * 0.35 : 0, animated })
        }, () => undefined)
      }, 60)
    }
    if (Date.now() - left.current > KEEP) jump(false)
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'background') left.current = Date.now()
      else if (state === 'active' && left.current && Date.now() - left.current > KEEP) jump(true)
    })
    return () => { clearTimeout(timer); app.remove(); left.current = Date.now() }
  }, []))
  return { scroll, content, line }
}
