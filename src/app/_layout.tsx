import { Stack } from 'expo-router'
import { LockGate } from '../features/LockGate'
export default function RootLayout() {
  return <LockGate><Stack screenOptions={{ headerShown: false }} /></LockGate>
}
