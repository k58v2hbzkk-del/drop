import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Location from 'expo-location'
import { createContext, PropsWithChildren, useContext, useEffect, useMemo, useState } from 'react'
import type { Net } from './api'

/** A spot picked on the map for a drop, anywhere in the world. */
export type Spot = { lat: number; lng: number; label: string }

export type Here = { lat: number; lng: number; accuracy: number | null; mocked: boolean; at: number }

type AppState = {
  net: Net
  setNet: (n: Net) => void
  vs: string
  setVs: (v: string) => void
  here: Here | null
  heading: number | null
  locationStatus: 'unknown' | 'granted' | 'denied'
  askLocation: () => Promise<void>
  spot: Spot | null
  setSpot: (s: Spot | null) => void
}

const Ctx = createContext<AppState>({} as AppState)
export const useApp = () => useContext(Ctx)

// A guess at the user's currency from the phone's region; they can change it on the Me tab.
function guessCurrency(): string {
  try {
    const loc = Intl.DateTimeFormat().resolvedOptions().locale ?? 'en-US'
    const region = loc.split('-').pop()?.toUpperCase() ?? 'US'
    const map: Record<string, string> = { GB: 'gbp', NG: 'ngn', IN: 'inr', BR: 'brl', JP: 'jpy', KE: 'kes', ZA: 'zar', CA: 'cad', AU: 'aud', MX: 'mxn', PH: 'php', TR: 'try', AR: 'ars', ID: 'idr', KR: 'krw', VN: 'vnd' }
    const euro = ['DE', 'FR', 'ES', 'IT', 'NL', 'PT', 'IE', 'BE', 'AT', 'FI', 'GR']
    return map[region] ?? (euro.includes(region) ? 'eur' : 'usd')
  } catch {
    return 'usd'
  }
}

export function AppStateProvider({ children }: PropsWithChildren) {
  // Real money (mainnet) by default. Anyone can switch to test mode (devnet) in Me to try it for free.
  const [net, setNetState] = useState<Net>('mainnet')
  const [vs, setVsState] = useState<string>(guessCurrency())
  const [here, setHere] = useState<Here | null>(null)
  const [heading, setHeading] = useState<number | null>(null)
  const [locationStatus, setStatus] = useState<'unknown' | 'granted' | 'denied'>('unknown')
  const [spot, setSpot] = useState<Spot | null>(null)

  useEffect(() => {
    AsyncStorage.multiGet(['drop.net', 'drop.vs']).then((rows) => {
      const n = rows[0][1]
      const v = rows[1][1]
      if (n === 'mainnet' || n === 'devnet') setNetState(n)
      if (v) setVsState(v)
    })
  }, [])

  async function askLocation() {
    const { status } = await Location.requestForegroundPermissionsAsync()
    setStatus(status === 'granted' ? 'granted' : 'denied')
  }

  useEffect(() => {
    Location.getForegroundPermissionsAsync().then(({ status }) => setStatus(status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'unknown'))
  }, [])

  useEffect(() => {
    if (locationStatus !== 'granted') return
    let posSub: Location.LocationSubscription | undefined
    let headSub: Location.LocationSubscription | undefined
    let alive = true
    ;(async () => {
      posSub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 1 },
        (p) => {
          if (!alive) return
          setHere({
            lat: p.coords.latitude,
            lng: p.coords.longitude,
            accuracy: p.coords.accuracy ?? null,
            // Android flags locations that come from fake-GPS apps.
            mocked: Boolean((p as any).mocked),
            at: p.timestamp,
          })
        },
      )
      headSub = await Location.watchHeadingAsync((h) => {
        if (!alive) return
        setHeading(h.trueHeading >= 0 ? h.trueHeading : h.magHeading)
      })
    })().catch(() => {})
    return () => {
      alive = false
      posSub?.remove()
      headSub?.remove()
    }
  }, [locationStatus])

  const value = useMemo<AppState>(
    () => ({
      net,
      setNet: (n) => {
        setNetState(n)
        AsyncStorage.setItem('drop.net', n)
      },
      vs,
      setVs: (v) => {
        setVsState(v)
        AsyncStorage.setItem('drop.vs', v)
      },
      here,
      heading,
      locationStatus,
      askLocation,
      spot,
      setSpot,
    }),
    [net, vs, here, heading, locationStatus, spot],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
