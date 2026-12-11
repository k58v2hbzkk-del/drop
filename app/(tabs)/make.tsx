import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useMemo, useRef, useState } from 'react'
import {
  Dimensions,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Share,
  Switch,
  TextInput,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { VersionedTransaction } from '@solana/web3.js'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { toByteArray } from 'react-native-quick-base64'
import * as Haptics from 'expo-haptics'
import { api, Asset, money, pct, TokenHit, tokens } from '@/lib/api'
import { useApp } from '@/lib/state'
import { addrOf } from '@/lib/addr'
import { Attribution, Badge, BusyOverlay, Btn, Card, CrateImg, Icon, MetalCard, T } from '@/components/ui'
import { C, PEACH } from '@/constants/theme'
import { TokenLogo, TokenPicker } from '@/components/token-picker'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

const W = Dimensions.get('window').width
const CARD_W = Math.min(260, W * 0.64)
const GAP = 16

function niceSteps(rate: number): number[] {
  // About $1, $5, $10 and $20 in the user's own money, rounded to friendly numbers.
  return [1, 5, 10, 20].map((usd) => {
    const v = usd * rate
    const mag = 10 ** Math.floor(Math.log10(v))
    return Math.max(1, Math.round(v / mag) * mag)
  })
}

export default function Make() {
  const insets = useSafeAreaInsets()
  const qc = useQueryClient()
  const { net, vs, here, locationStatus, askLocation, spot, setSpot } = useApp()
  const { account, connect, signAndSendTransactions, connection } = useMobileWallet()
  const assetsQ = useQuery({ queryKey: ['assets', net, vs], queryFn: () => api.assets(net, vs) })
  const [error, setError] = useState<string | null>(null)
  // A long-tail token picked from search. Only on Real money: test mode drops SOL only.
  const [custom, setCustom] = useState<Asset | null>(null)
  const [picking, setPicking] = useState<string | null>(null)
  const [pickError, setPickError] = useState<string | null>(null)
  const extra = net === 'mainnet' ? custom?.mint : undefined
  const walletQ = useQuery({
    queryKey: ['wallet', net, addrOf(account), extra],
    queryFn: () => api.wallet(net, addrOf(account)!, extra),
    enabled: !!account,
    refetchInterval: 20_000,
  })
  const assets = assetsQ.data?.assets ?? []
  const [idx, setIdx] = useState(0)
  const asset: Asset | undefined = (net === 'mainnet' ? custom : null) ?? assets[Math.min(idx, assets.length - 1)]

  async function pickToken(t: TokenHit) {
    setPickError(null)
    setPicking(t.mint)
    try {
      const r = await api.check(t.mint, vs)
      const decimals = r.safety?.decimals
      if (decimals == null || !Number.isFinite(decimals)) throw new Error("Couldn't read this token on Solana. Try another one.")
      setCustom({
        key: t.mint,
        mint: t.mint,
        symbol: r.safety.symbol ?? t.symbol,
        name: r.safety.name ?? t.name,
        decimals,
        card: 'onyx',
        price: r.price,
        priceUsd: r.priceUsd,
        change24h: r.change24h,
        safety: r.safety,
        image: r.safety.image ?? t.image,
      })
      Haptics.selectionAsync().catch(() => {})
    } catch (e) {
      setPickError((e as Error).message ?? "Couldn't check that token")
    } finally {
      setPicking(null)
    }
  }
  const [fiat, setFiat] = useState('')
  const [slots, setSlots] = useState(3)
  const [note, setNote] = useState('')
  const [sgt, setSgt] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<{ id: string; sig: string } | null>(null)
  const scroller = useRef<any>(null)

  const rate = useMemo(() => {
    const usdc = assets.find((a) => a.symbol === 'USDC')
    if (usdc && usdc.priceUsd) return usdc.price / usdc.priceUsd
    const a = assets[0]
    return a && a.priceUsd ? a.price / a.priceUsd : 1
  }, [assets])
  const steps = niceSteps(rate)
  const fiatNum = Number(fiat.replace(/,/g, '')) || 0
  const tokenAmount = asset && asset.price > 0 ? fiatNum / asset.price : 0
  const raw = asset ? BigInt(Math.floor(tokenAmount * 10 ** asset.decimals)) : 0n
  const balance = asset ? (walletQ.data?.balances[asset.mint] ?? 0) : 0
  const feeSol = (890_880 + slots * 5000 + (asset && asset.mint !== 'native' ? slots * 2_100_000 : 0)) / 1e9
  const needSol = (asset?.mint === 'native' ? tokenAmount : 0) + feeSol + 0.00001
  const solBalance = walletQ.data?.balances.native ?? 0
  const short =
    account && walletQ.data
      ? asset?.mint === 'native'
        ? solBalance < needSol
        : balance < tokenAmount || solBalance < feeSol
      : false
  const canDrop =
    !!asset && asset.safety?.ok === true && asset.price > 0 && raw >= BigInt(slots) && (!!spot || (!!here && !here.mocked)) && !busy

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / (CARD_W + GAP))
    if (i !== idx) {
      setIdx(i)
      setCustom(null)
      Haptics.selectionAsync().catch(() => {})
    }
  }

  async function drop() {
    const at = spot ?? here
    if (!asset || !at) return
    setError(null)
    try {
      setBusy('Connecting wallet…')
      const acct = account ?? (await connect())
      const creator = addrOf(acct)
      if (!creator) throw new Error('Could not read your wallet address. Tap Disconnect in Me, then connect again.')
      setBusy('Preparing your drop…')
      const prep = await api.prepare({
        net,
        creator,
        mint: asset.mint,
        amount: raw.toString(),
        slots,
        lat: at.lat,
        lng: at.lng,
        mocked: spot ? false : Boolean(here?.mocked),
        note,
        sgt: net === 'mainnet' && sgt,
      })
      const tx = VersionedTransaction.deserialize(toByteArray(prep.transaction))
      setBusy('Approve in your wallet…')
      const { context } = await connection.getLatestBlockhashAndContext()
      const sig = (await signAndSendTransactions(tx, context.slot)) as unknown as string
      setBusy('Hiding your drop…')
      for (let i = 0; i < 40; i++) {
        const st = await connection.getSignatureStatuses([sig])
        const s = st.value[0]
        if (s?.err) throw new Error('The transaction failed on chain')
        if (s?.confirmationStatus === 'confirmed' || s?.confirmationStatus === 'finalized') break
        await new Promise((r) => setTimeout(r, 1000))
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
      setDone({ id: prep.id, sig })
      qc.invalidateQueries({ queryKey: ['drops'] })
      qc.invalidateQueries({ queryKey: ['wallet'] })
    } catch (e) {
      setError((e as Error).message ?? 'Something went wrong')
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {})
    } finally {
      setBusy(null)
    }
  }

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 420 }} />
        <View style={{ flex: 1, paddingTop: insets.top + 60, paddingHorizontal: 24, alignItems: 'center', gap: 14 }}>
          <CrateImg size={170} />
          <T w="x" size={32} style={{ textAlign: 'center' }}>
            Dropped.
          </T>
          <T w="m" size={15} color={C.ink2} style={{ textAlign: 'center', maxWidth: 300 }}>
            {money(fiatNum, vs)} of {asset?.symbol} is hidden {spot ? `at ${spot.label}` : 'right here'}, for {slots}{' '}
            {slots === 1 ? 'person' : 'people'}. Tell them where to look.
          </T>
          <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 20 }}>
            <Btn
              title="Share the hunt"
              icon={<Icon name="share" color="#fff" size={18} />}
              onPress={() =>
                Share.share({
                  message: `I just hid ${money(fiatNum, vs)} of ${asset?.symbol} ${spot ? `somewhere around ${spot.label}` : 'somewhere near me'} 👀 First ${slots} to find it keep it. Open Drop and follow the arrow.`,
                })
              }
            />
            <Btn title="See your drop" kind="light" onPress={() => router.push(`/drop/${done.id}`)} />
            <Btn
              title="Make another"
              kind="light"
              onPress={() => {
                setDone(null)
                setFiat('')
                setNote('')
              }}
            />
          </View>
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <BusyOverlay
        text={busy}
        sub={
          busy === 'Approve in your wallet…'
            ? 'Your wallet shows the exact amount before anything moves.'
            : busy === 'Hiding your drop…'
              ? 'Waiting for Solana to confirm. Usually a few seconds.'
              : undefined
        }
      />
      <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 300 }} />
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 150 }}
        keyboardShouldPersistTaps="handled"
      >
        <View style={{ paddingHorizontal: 20, gap: 4 }}>
          <T w="x" size={30}>
            Make a drop
          </T>
          <T w="m" size={14} color={C.ink2}>
            Pick what to hide, then where: right here or anywhere in the world.
          </T>
        </View>

        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={CARD_W + GAP}
          decelerationRate="fast"
          onScroll={onScroll}
          scrollEventThrottle={16}
          contentContainerStyle={{ paddingHorizontal: (W - CARD_W) / 2, gap: GAP, paddingVertical: 26 }}
        >
          {(assets.length ? assets : [null, null]).map((a, i) =>
            a ? (
              <Pressable
                key={a.key}
                onPress={() => {
                  setCustom(null)
                  scroller.current?.scrollTo({ x: i * (CARD_W + GAP), animated: true })
                }}
                style={{
                  opacity: i === idx && !(custom && net === 'mainnet') ? 1 : 0.55,
                  transform: [{ scale: i === idx ? 1 : 0.92 }],
                }}
              >
                <MetalCard
                  kind={a.card}
                  symbol={a.symbol}
                  name={a.name}
                  price={money(a.price, vs)}
                  sub={a.change24h != null ? `${a.change24h >= 0 ? '+' : ''}${a.change24h.toFixed(1)}% 24h` : undefined}
                  width={CARD_W}
                />
              </Pressable>
            ) : (
              <View
                key={i}
                style={{ width: CARD_W, height: CARD_W * 1.45, borderRadius: 26, backgroundColor: C.card }}
              />
            ),
          )}
        </ScrollView>

        <View style={{ paddingHorizontal: 20, gap: 14 }}>
          {net === 'mainnet' && custom ? (
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <TokenLogo uri={custom.image} symbol={custom.symbol} size={46} />
                <View style={{ flex: 1 }}>
                  <T w="x" size={20} numberOfLines={1}>
                    {custom.symbol}
                  </T>
                  <T size={12} color={C.muted} numberOfLines={1}>
                    {custom.name}
                  </T>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T w="b" size={15}>
                    {money(custom.price, vs)}
                  </T>
                  <T w="m" size={12} color={(custom.change24h ?? 0) >= 0 ? C.green : C.red}>
                    {custom.change24h != null ? `${pct(custom.change24h)} 24h` : ''}
                  </T>
                </View>
              </View>
              <Pressable onPress={() => setCustom(null)}>
                <T w="b" size={13} color={C.orange}>
                  Use SOL, USDC or SKR instead
                </T>
              </Pressable>
            </Card>
          ) : null}
          {net === 'mainnet' && !custom ? <TokenPicker vs={vs} onPick={pickToken} picking={picking} /> : null}
          {net === 'devnet' ? (
            <T size={12} color={C.muted} style={{ textAlign: 'center' }}>
              Test mode drops test SOL only. Switch to Real money in Me to drop any Solana token.
            </T>
          ) : null}
          {pickError ? (
            <T w="m" size={13} color={C.red} style={{ textAlign: 'center' }}>
              {pickError}
            </T>
          ) : null}
          {asset?.safety && (
            <Card style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <T w="b" size={15}>
                  Safety check
                </T>
                <Badge
                  text={asset.safety.ok ? 'Safe to drop' : 'Blocked'}
                  tone={asset.safety.ok ? 'green' : 'orange'}
                />
              </View>
              {asset.safety.checks.map((c) => (
                <View key={c.label} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      backgroundColor: c.ok ? '#DCFCE7' : '#FEE2E2',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Icon name="check" size={13} color={c.ok ? C.green : C.red} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T w="s" size={13}>
                      {c.label}
                    </T>
                    <T size={12} color={C.muted}>
                      {c.detail}
                    </T>
                  </View>
                </View>
              ))}
            </Card>
          )}

          <Card style={{ gap: 12 }}>
            <T w="b" size={15}>
              How much in total?
            </T>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T w="x" size={30} color={C.muted}>
                {vs.toUpperCase()}
              </T>
              <TextInput
                value={fiat}
                onChangeText={setFiat}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={C.faint}
                style={{ flex: 1, fontFamily: 'PlusJakartaSans_800ExtraBold', fontSize: 36, color: C.ink, padding: 0 }}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {steps.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setFiat(String(s))}
                  style={{
                    flex: 1,
                    height: 38,
                    borderRadius: 19,
                    backgroundColor: C.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <T w="s" size={12}>
                    {money(s, vs)}
                  </T>
                </Pressable>
              ))}
            </View>
            {asset && (
              <T w="m" size={13} color={C.ink2}>
                = {tokens(tokenAmount, asset.symbol)}
                {account && walletQ.data
                  ? `  ·  you have ${tokens(asset.mint === 'native' ? solBalance : balance, asset.symbol)}`
                  : ''}
              </T>
            )}
          </Card>

          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View>
                <T w="b" size={15}>
                  How many people?
                </T>
                <T size={12} color={C.muted}>
                  {fiatNum > 0 ? `${money(fiatNum / slots, vs)} each` : 'Split equally'}
                </T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                <Pressable
                  onPress={() => setSlots(Math.max(1, slots - 1))}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: C.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <T w="b" size={20}>
                    −
                  </T>
                </Pressable>
                <T w="x" size={22}>
                  {slots}
                </T>
                <Pressable
                  onPress={() => setSlots(Math.min(50, slots + 1))}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 20,
                    backgroundColor: C.ink,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <T w="b" size={20} color="#fff">
                    +
                  </T>
                </Pressable>
              </View>
            </View>
            <TextInput
              value={note}
              onChangeText={(t) => setNote(t.slice(0, 80))}
              placeholder="A hint, e.g. under the big mango tree 🌳"
              placeholderTextColor={C.muted}
              style={{
                fontFamily: 'PlusJakartaSans_500Medium',
                fontSize: 14,
                color: C.ink,
                backgroundColor: C.card,
                borderRadius: 16,
                paddingHorizontal: 14,
                height: 48,
              }}
            />
            {net === 'mainnet' && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <T w="s" size={14}>
                    Seekers only
                  </T>
                  <T size={12} color={C.muted}>
                    One claim per Seeker phone, checked with the Seeker Genesis Token. Stops wallet farmers.
                  </T>
                </View>
                <Switch
                  value={sgt}
                  onValueChange={setSgt}
                  trackColor={{ true: C.orange, false: C.line }}
                  thumbColor="#fff"
                />
              </View>
            )}
          </Card>

          <Card style={{ gap: 12 }}>
            <T w="b" size={15}>
              Where should it go?
            </T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[
                { key: 'here', label: 'Right here', on: !spot },
                { key: 'map', label: 'Pick on map', on: !!spot },
              ].map((o) => (
                <Pressable
                  key={o.key}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {})
                    if (o.key === 'here') setSpot(null)
                    else router.push('/pick')
                  }}
                  style={{
                    flex: 1,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: o.on ? C.ink : C.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexDirection: 'row',
                    gap: 6,
                  }}
                >
                  <Icon name={o.key === 'here' ? 'pin' : 'globe'} size={16} color={o.on ? C.orange : C.ink} />
                  <T w="b" size={13} color={o.on ? '#fff' : C.ink}>
                    {o.label}
                  </T>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 14,
                  backgroundColor: C.orangeSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={spot ? 'globe' : 'pin'} color={C.orange} />
              </View>
              <View style={{ flex: 1 }}>
                {spot ? (
                  <Pressable onPress={() => router.push('/pick')}>
                    <T w="b" size={14} numberOfLines={2}>
                      {spot.label}
                    </T>
                    <T size={12} color={C.muted}>
                      Picked on the map · tap to change · claim within 40 m
                    </T>
                  </Pressable>
                ) : locationStatus !== 'granted' ? (
                  <Pressable onPress={askLocation}>
                    <T w="b" size={14}>
                      Turn on location
                    </T>
                    <T size={12} color={C.muted}>
                      Or pick any spot on the map instead
                    </T>
                  </Pressable>
                ) : here ? (
                  <>
                    <T w="b" size={14}>
                      {here.mocked ? 'Fake location detected' : 'Placing it right here'}
                    </T>
                    <T size={12} color={here.mocked ? C.red : C.muted}>
                      {here.mocked
                        ? 'Turn off mock-location apps'
                        : `GPS accurate to ±${Math.round(here.accuracy ?? 0)} m · claim within 40 m`}
                    </T>
                  </>
                ) : (
                  <T w="m" size={13} color={C.muted}>
                    Finding you…
                  </T>
                )}
              </View>
            </View>
          </Card>

          <T size={12} color={C.muted} style={{ textAlign: 'center' }}>
            Includes ~{feeSol.toFixed(4)} SOL so every finder can claim for free.
          </T>
          {short && net === 'devnet' && account ? (
            <Btn
              title="Get free test SOL"
              kind="light"
              icon={<Icon name="bolt" size={18} />}
              onPress={async () => {
                setError(null)
                try {
                  setBusy('Asking the faucet…')
                  await api.faucet(addrOf(account)!)
                  await new Promise((r) => setTimeout(r, 2500))
                  walletQ.refetch()
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setBusy(null)
                }
              }}
            />
          ) : null}
          {error && (
            <T w="m" size={13} color={C.red} style={{ textAlign: 'center' }}>
              {error}
            </T>
          )}
          <Btn
            title={busy ?? (fiatNum > 0 ? `Drop ${money(fiatNum, vs)}` : 'Enter an amount')}
            onPress={drop}
            disabled={!canDrop || fiatNum <= 0}
            busy={!!busy}
          />
          <Attribution />
        </View>
      </ScrollView>
    </View>
  )
}
