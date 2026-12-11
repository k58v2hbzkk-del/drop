import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Linking, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from 'react-native-svg'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import * as Haptics from 'expo-haptics'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import bs58 from 'bs58'
import { api, claimMessage, distanceText, explorer, money, pct, short, tokens } from '@/lib/api'
import { useApp } from '@/lib/state'
import { addrOf } from '@/lib/addr'
import { areaLine } from '@/lib/geo'
import { useArea } from '@/components/place-ui'
import { Attribution, Badge, BusyOverlay, Btn, CrateImg, Icon, SlotTrack, T } from '@/components/ui'
import { C, PEACH } from '@/constants/theme'
import { WorldMap } from '@/components/world-map'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

const R = 6_371_000
const rad = (d: number) => (d * Math.PI) / 180
function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}
function bearing(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat))
  const x =
    Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) -
    Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng))
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360
}
const ago = (t: number) => {
  const s = Math.max(1, Math.floor(Date.now() / 1000 - t))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

export default function Hunt() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const qc = useQueryClient()
  const { net, vs, here, heading, locationStatus, askLocation } = useApp()
  const { account, connect, signMessages } = useMobileWallet()
  const q = useQuery({
    queryKey: ['drop', net, id, vs],
    queryFn: () => api.drop(net, id!, vs),
    refetchInterval: 12_000,
    enabled: !!id,
  })
  const d = q.data?.drop
  const radius = q.data?.radius ?? 40
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [won, setWon] = useState<{ sig: string; amount: string } | null>(null)
  const [view, setView] = useState<'radar' | 'map'>('radar')

  const dist = d && here ? metres(here, d) : null
  const dir = d && here ? bearing(here, d) : null
  const arrow = dir == null ? 0 : dir - (heading ?? 0)
  const inRange = dist != null && dist <= radius
  const claimed = !!(d && account && d.claims.some((c) => c.to === addrOf(account)))

  // Hot/cold: the closer you are, the faster and harder the phone taps.
  const distRef = useRef<number | null>(null)
  distRef.current = dist
  useEffect(() => {
    if (!d || d.status !== 'live' || won) return
    let timer: ReturnType<typeof setTimeout>
    let alive = true
    const tick = () => {
      if (!alive) return
      const m = distRef.current
      if (m != null && m < 600) {
        const style =
          m <= radius
            ? Haptics.ImpactFeedbackStyle.Heavy
            : m < 120
              ? Haptics.ImpactFeedbackStyle.Medium
              : Haptics.ImpactFeedbackStyle.Light
        Haptics.impactAsync(style).catch(() => {})
      }
      const period = m == null ? 2000 : Math.max(180, Math.min(2400, m * 6))
      timer = setTimeout(tick, period)
    }
    timer = setTimeout(tick, 600)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [d?.id, d?.status, won, radius])

  const sweep = useSharedValue(0)
  useEffect(() => {
    sweep.value = withRepeat(withTiming(360, { duration: 3200, easing: Easing.linear }), -1)
  }, [])
  const sweepStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${sweep.value}deg` }] }))

  async function claim() {
    if (!d || !here) return
    setError(null)
    try {
      setBusy('Connecting wallet…')
      const acct = account ?? (await connect())
      const wallet = addrOf(acct)
      if (!wallet) throw new Error('Could not read your wallet address. Tap Disconnect in Me, then connect again.')
      const ts = Math.floor(Date.now() / 1000)
      const msg = claimMessage({ net, id: d.id, wallet, lat: here.lat, lng: here.lng, ts })
      setBusy('Sign in your wallet…')
      const signed = (await signMessages([new TextEncoder().encode(msg)])) as Uint8Array[]
      const raw = signed[0]
      // Wallets return either the bare signature or the message with the signature appended.
      const sig = raw.length === 64 ? raw : raw.slice(raw.length - 64)
      setBusy('Opening the crate…')
      const res = await api.claim(d.id, {
        net,
        wallet,
        lat: here.lat,
        lng: here.lng,
        accuracy: here.accuracy,
        mocked: here.mocked,
        ts,
        signature: bs58.encode(sig),
      })
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setWon({ sig: res.signature, amount: res.amount })
      qc.invalidateQueries({ queryKey: ['drops'] })
      q.refetch()
    } catch (e) {
      setError((e as Error).message ?? 'Could not claim')
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
    } finally {
      setBusy(null)
    }
  }

  const heat = useMemo(() => {
    if (dist == null) return 'Finding you…'
    if (inRange) return "You're on it. Claim!"
    if (dist < 80) return 'Very hot 🔥'
    if (dist < 250) return 'Getting warm'
    if (dist < 1000) return 'Cold, keep walking'
    return 'Far away'
  }, [dist, inRange])

  const dropArea = useArea(d ? { lat: d.lat, lng: d.lng, zoom: 16 } : null)

  if (won && d) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 460 }} />
        <View style={{ flex: 1, paddingTop: insets.top + 70, paddingHorizontal: 24, alignItems: 'center', gap: 12 }}>
          <CrateImg size={180} />
          <T w="m" size={15} color={C.ink2}>
            You found it
          </T>
          <T w="x" size={44}>
            {money(Number(won.amount) * d.price, vs)}
          </T>
          <T w="b" size={16} color={C.ink2}>
            {tokens(Number(won.amount), d.symbol)} is now in your wallet
          </T>
          <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 24 }}>
            <Btn title="View on Solscan" kind="light" onPress={() => Linking.openURL(explorer(net, won.sig))} />
            <Btn title="Find more drops" onPress={() => router.replace('/home')} />
          </View>
          <Attribution style={{ marginTop: 'auto', marginBottom: insets.bottom + 10 }} />
        </View>
      </View>
    )
  }

  const walkMin = dist == null ? null : Math.max(1, Math.round(Math.max(0, dist - radius) / 80))
  const stage = !d ? 0 : d.status === 'empty' || claimed ? 2 : inRange ? 1 : 0

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <BusyOverlay
        text={busy}
        sub={
          busy === 'Sign in your wallet…'
            ? 'This only proves it is you. No money leaves your wallet.'
            : busy === 'Opening the crate…'
              ? 'Checking you are really here, then sending it to you.'
              : undefined
        }
      />
      <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 520 }} />
      <View
        style={{
          paddingTop: insets.top + 8,
          paddingHorizontal: 20,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: '#fff',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="back" />
        </Pressable>
        <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 22, padding: 4 }}>
          {(['radar', 'map'] as const).map((v) => (
            <Pressable
              key={v}
              onPress={() => setView(v)}
              style={{
                paddingHorizontal: 18,
                height: 36,
                borderRadius: 18,
                backgroundColor: view === v ? C.ink : 'transparent',
                justifyContent: 'center',
              }}
            >
              <T w="s" size={13} color={view === v ? '#fff' : C.ink2}>
                {v === 'radar' ? 'Radar' : 'Map'}
              </T>
            </Pressable>
          ))}
        </View>
        <View style={{ width: 44 }} />
      </View>

      {/* Radar: the arrow points at the drop using your compass; rings mark 40 m, 150 m and 600 m. */}
      <View style={{ alignItems: 'center', marginTop: 6 }}>
        {view === 'map' && d ? (
          <WorldMap
            drops={[d]}
            me={here}
            focusId={d.id}
            spin={false}
            style={{ width: '90%', height: 300, borderRadius: 28 }}
          />
        ) : (
          <View style={{ width: 300, height: 300, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={300} height={300} style={{ position: 'absolute' }}>
              <Defs>
                <RadialGradient id="g" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                  <Stop offset="1" stopColor="#FFE2CF" stopOpacity="1" />
                </RadialGradient>
              </Defs>
              <Circle cx={150} cy={150} r={148} fill="url(#g)" />
              {[148, 104, 60].map((r) => (
                <Circle key={r} cx={150} cy={150} r={r} stroke="#FFC6A3" strokeWidth={1.2} fill="none" />
              ))}
            </Svg>
            <Animated.View style={[{ position: 'absolute', width: 300, height: 300 }, sweepStyle]}>
              <Svg width={300} height={300}>
                <Path d="M150 150 L150 2 A148 148 0 0 1 254 45 Z" fill={C.orange} opacity={0.12} />
              </Svg>
            </Animated.View>
            <View style={{ transform: [{ rotate: `${arrow}deg` }] }}>
              <Svg width={120} height={120} viewBox="0 0 120 120">
                <G>
                  <Path d="M60 8 L92 92 L60 74 L28 92 Z" fill={inRange ? C.orange : C.ink} />
                </G>
              </Svg>
            </View>
            {inRange && (
              <View style={{ position: 'absolute' }}>
                <CrateImg size={92} />
              </View>
            )}
            {walkMin != null && !inRange && locationStatus === 'granted' && (
              <View
                style={{
                  position: 'absolute',
                  top: 18,
                  right: 6,
                  backgroundColor: C.ink,
                  borderRadius: 16,
                  paddingHorizontal: 12,
                  height: 32,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  shadowColor: '#000',
                  shadowOpacity: 0.2,
                  shadowRadius: 8,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 6,
                }}
              >
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.orange }} />
                <T w="b" size={13} color="#fff">
                  {walkMin > 90 ? 'far' : `${walkMin} min walk`}
                </T>
              </View>
            )}
          </View>
        )}
        <T w="x" size={42} style={{ marginTop: 6 }}>
          {locationStatus !== 'granted' ? '—' : distanceText(dist)}
        </T>
        <T w="s" size={14} color={inRange ? C.orange : C.ink2}>
          {locationStatus !== 'granted' ? 'Turn on location to hunt' : heat}
        </T>
        {heading == null && here && (
          <T size={11} color={C.muted}>
            Compass not ready: the arrow points north-up
          </T>
        )}
      </View>

      {/* Bottom sheet with the drop's details, like a parcel tracker. */}
      <View
        style={{
          flex: 1,
          marginTop: 16,
          backgroundColor: '#fff',
          borderTopLeftRadius: 32,
          borderTopRightRadius: 32,
          shadowColor: '#000',
          shadowOpacity: 0.08,
          shadowRadius: 20,
          shadowOffset: { width: 0, height: -6 },
          elevation: 10,
        }}
      >
        <ScrollView contentContainerStyle={{ padding: 22, paddingBottom: insets.bottom + 24, gap: 16 }}>
          <View
            style={{
              width: 44,
              height: 5,
              borderRadius: 3,
              backgroundColor: C.line,
              alignSelf: 'center',
              marginTop: -8,
            }}
          />
          {!d ? (
            <T color={C.muted}>{q.isError ? (q.error as Error).message : 'Loading drop…'}</T>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <View
                  style={{
                    width: 64,
                    height: 64,
                    borderRadius: 18,
                    backgroundColor: C.orangeSoft,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <CrateImg size={52} />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="x" size={24}>
                    {money(d.valueEach, vs)}{' '}
                    <T w="m" size={13} color={C.muted}>
                      each
                    </T>
                  </T>
                  <T w="m" size={13} color={C.ink2}>
                    {tokens(d.perClaim, d.symbol)} · {d.remainingSlots} of {d.slots} left
                  </T>
                </View>
                {d.sgt ? <Badge text="Seekers only" tone="dark" /> : null}
              </View>
              {d.status === 'live' && d.changeSinceDrop != null && Number.isFinite(d.changeSinceDrop) && d.valueEachAtDrop != null ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    backgroundColor: d.changeSinceDrop >= 0 ? '#DCFCE7' : '#FEE2E2',
                    borderRadius: 14,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                  }}
                >
                  <T w="x" size={15} color={d.changeSinceDrop >= 0 ? C.green : C.red}>
                    {pct(d.changeSinceDrop)}
                  </T>
                  <T w="m" size={12} color={C.ink2} style={{ flex: 1 }}>
                    {d.changeSinceDrop >= 0 ? 'Worth more' : 'Worth less'} than when it was hidden ({money(d.valueEachAtDrop, vs)} each then). The prize moves with the {d.symbol} price while you walk.
                  </T>
                </View>
              ) : null}
              {dropArea ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Icon name="pin" size={16} color={C.orange} />
                  <T w="m" size={13} color={C.ink2} style={{ flex: 1 }} numberOfLines={2}>
                    {areaLine(dropArea)}
                  </T>
                </View>
              ) : null}
              {d.note ? (
                <View style={{ backgroundColor: C.card, borderRadius: 16, padding: 14 }}>
                  <T w="s" size={12} color={C.muted}>
                    HINT
                  </T>
                  <T w="m" size={15} style={{ marginTop: 2 }}>
                    “{d.note}”
                  </T>
                </View>
              ) : null}
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {[0, 1, 2].map((i) => (
                    <View
                      key={i}
                      style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= stage ? C.orange : C.line }}
                    />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  {['Hidden', 'You are here', 'Found'].map((l, i) => (
                    <T key={l} w={i === stage ? 'b' : 'm'} size={12} color={i <= stage ? C.ink : C.muted}>
                      {l}
                    </T>
                  ))}
                </View>
              </View>
              <View style={{ backgroundColor: C.card, borderRadius: 18, padding: 14, gap: 10 }}>
                <T w="s" size={12} color={C.muted}>
                  FINDERS
                </T>
                <SlotTrack slots={d.slots} claimed={d.claimed} />
              </View>
              <View>
                <Step
                  done
                  label="Hidden"
                  sub={`by ${short(d.creator)} · ${ago(d.createdAt)}`}
                  onPress={() => Linking.openURL(explorer(net, d.signature))}
                  last={d.claims.length === 0 && d.remainingSlots === 0}
                />
                {d.claims.map((c, i) => (
                  <Step
                    key={c.signature}
                    done
                    label={`Found by ${short(c.to)}`}
                    sub={ago(c.at)}
                    onPress={() => Linking.openURL(explorer(net, c.signature))}
                    last={i === d.claims.length - 1 && d.remainingSlots === 0}
                  />
                ))}
                {d.remainingSlots > 0 && (
                  <Step label={`${d.remainingSlots} still out there`} sub={`Get within ${radius} m to claim`} last />
                )}
              </View>

              {error && (
                <T w="m" size={13} color={C.red} style={{ textAlign: 'center' }}>
                  {error}
                </T>
              )}
              {d.status === 'empty' ? (
                <Btn title="All claimed" disabled />
              ) : claimed ? (
                <Btn title="You already claimed this one" disabled />
              ) : locationStatus !== 'granted' ? (
                <Btn title="Turn on location" onPress={askLocation} />
              ) : (
                <Btn
                  title={
                    busy ??
                    (inRange
                      ? 'Claim it'
                      : `Walk ${distanceText(dist != null ? Math.max(0, dist - radius) : null)} closer`)
                  }
                  kind={inRange ? 'orange' : 'dark'}
                  disabled={!inRange}
                  busy={!!busy}
                  onPress={claim}
                />
              )}
              {here?.mocked && (
                <T size={12} color={C.red} style={{ textAlign: 'center' }}>
                  Fake GPS detected. Drops can only be claimed with your real location.
                </T>
              )}
              <Attribution />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  )
}

function Step({
  label,
  sub,
  done,
  onPress,
  last,
}: {
  label: string
  sub: string
  done?: boolean
  onPress?: () => void
  last?: boolean
}) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ alignItems: 'center', width: 26 }}>
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 13,
            backgroundColor: done ? C.orange : C.line,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {done ? (
            <Icon name="check" size={14} color="#fff" />
          ) : (
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.faint }} />
          )}
        </View>
        {!last && (
          <View
            style={{
              flex: 1,
              minHeight: 18,
              width: 0,
              borderLeftWidth: 2,
              borderStyle: 'dashed',
              borderColor: done ? C.orange : C.faint,
              marginVertical: 3,
            }}
          />
        )}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 12, paddingTop: 2 }}>
        <T w="s" size={14}>
          {label}
        </T>
        <T size={12} color={C.muted}>
          {sub}
        </T>
      </View>
    </Pressable>
  )
}
