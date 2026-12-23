import { useEffect } from 'react'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { LockGate } from '../features/LockGate'
import { FocusStart } from '../features/FocusStart'
import { MissedPlanner } from '../features/MissedPlanner'
import { ReviseLater } from '../features/ReviseLater'
import { AuthGate } from '../features/AuthGate'
import { StoreProvider, useStore } from '../features/store'
import { registerBackgroundRefresh } from '../platform/background'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)
void registerBackgroundRefresh()

function Navigator() {
  const { colors } = useStore()
  return <>
    <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
    <Stack screenOptions={{ headerShown: false, statusBarStyle: colors.scheme === 'light' ? 'dark' : 'light', contentStyle: { backgroundColor: colors.canvas },
      // Swipe right from anywhere on a screen (not just the edge) to go back, with the native iOS slide.
      animation: 'slide_from_right', gestureEnabled: true, fullScreenGestureEnabled: true, animationMatchesGesture: true }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade', gestureEnabled: false }} />
      {/* Screens with a slide-to-confirm keep only the edge swipe for back. */}
      <Stack.Screen name="task/new" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="task/[id]" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="focus" options={{ fullScreenGestureEnabled: false }} />
      <Stack.Screen name="completed" options={{ statusBarStyle: 'light', animation: 'fade_from_bottom', gestureEnabled: false }} />
      <Stack.Screen name="replan" />
      <Stack.Screen name="note/[id]" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="notifications" />
      <Stack.Screen name="deleted" />
    </Stack>
    <FocusStart />
    <MissedPlanner />
    <ReviseLater />
  </>
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, JetBrainsMono_500Medium })
  useEffect(() => { if (loaded || error) void SplashScreen.hideAsync().catch(() => undefined) }, [loaded, error])
  if (!loaded && !error) return null
  return <SafeAreaProvider>
    <LockGate>
      <StoreProvider><AuthGate><Navigator /></AuthGate></StoreProvider>
    </LockGate>
  </SafeAreaProvider>
}
