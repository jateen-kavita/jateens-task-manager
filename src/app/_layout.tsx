import { useEffect } from 'react'
import { Stack } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import * as SplashScreen from 'expo-splash-screen'
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { LockGate } from '../features/LockGate'
import { StoreProvider, useStore } from '../features/store'

void SplashScreen.preventAutoHideAsync().catch(() => undefined)

function Navigator() {
  const { colors } = useStore()
  return <>
    <StatusBar style={colors.scheme === 'light' ? 'dark' : 'light'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen name="task/new" options={{ presentation: 'modal' }} />
      <Stack.Screen name="task/[id]" />
      <Stack.Screen name="focus" options={{ gestureEnabled: true }} />
      <Stack.Screen name="completed" options={{ presentation: 'modal', gestureEnabled: false }} />
      <Stack.Screen name="replan" />
      <Stack.Screen name="note/[id]" options={{ presentation: 'modal' }} />
      <Stack.Screen name="block" options={{ presentation: 'modal' }} />
      <Stack.Screen name="settings" />
      <Stack.Screen name="notifications" />
    </Stack>
  </>
}

export default function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, JetBrainsMono_500Medium })
  useEffect(() => { if (loaded || error) void SplashScreen.hideAsync().catch(() => undefined) }, [loaded, error])
  if (!loaded && !error) return null
  return <SafeAreaProvider>
    <LockGate>
      <StoreProvider><Navigator /></StoreProvider>
    </LockGate>
  </SafeAreaProvider>
}
