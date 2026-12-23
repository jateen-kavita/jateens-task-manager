import { createContext, useContext } from 'react'

/** True while the app is locked or in the app switcher. Pop-ups close then: iOS would draw them over the lock screen. */
export const CoverContext = createContext(false)
export const useCovered = () => useContext(CoverContext)
