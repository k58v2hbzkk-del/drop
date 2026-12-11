import { Alert } from 'react-native'

// Keep the app open when a stray JS error happens in a button handler or a timer.
// React Native's default handler closes the app on any "fatal" JS error in release
// builds. We log it, tell the person in a small alert, and keep going. Errors while
// drawing a screen are caught by the ErrorBoundary exported from the layouts.
const g = globalThis as unknown as {
  ErrorUtils?: {
    getGlobalHandler: () => (e: unknown, fatal?: boolean) => void
    setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void
  }
  __dropGuard?: boolean
}

let last = 0
if (g.ErrorUtils && !g.__dropGuard) {
  g.__dropGuard = true
  const prev = g.ErrorUtils.getGlobalHandler()
  g.ErrorUtils.setGlobalHandler((e, fatal) => {
    const msg = (e as Error)?.message ?? String(e)
    console.error('[guard] caught', fatal ? 'fatal' : 'error', msg)
    if (__DEV__) return prev(e, fatal)
    const now = Date.now()
    if (now - last < 4000) return
    last = now
    try {
      Alert.alert('Something went wrong', `${msg}\n\nDrop is still open. Please try again.`)
    } catch {}
  })
}

export {}
