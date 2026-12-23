import { useEffect, useState } from 'react'
import { Keyboard } from 'react-native'

/** Whether the keyboard is on screen, for leaving out what isn't needed while typing. */
export function useKeyboardOpen() {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardWillShow', () => setOpen(true)), hidden = Keyboard.addListener('keyboardWillHide', () => setOpen(false))
    return () => { shown.remove(); hidden.remove() }
  }, [])
  return open
}
