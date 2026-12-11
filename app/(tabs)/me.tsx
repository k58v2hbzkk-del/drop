import { useQuery } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { useState } from 'react'
import { Linking, Pressable, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useMobileWallet } from '@wallet-ui/react-native-web3js'
import { api, money, short } from '@/lib/api'
import { useApp } from '@/lib/state'
import { addrOf } from '@/lib/addr'
import { Attribution, Badge, Btn, Card, Icon, Pill, T } from '@/components/ui'
import { C, PEACH } from '@/constants/theme'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

const POPULAR = ['usd', 'eur', 'gbp', 'ngn', 'inr', 'brl', 'jpy', 'kes', 'zar', 'cad', 'aud', 'mxn', 'php', 'try', 'idr']

export default function Me() {
  const insets = useSafeAreaInsets()
  const { net, setNet, vs, setVs } = useApp()
  const { account, connect, disconnect } = useMobileWallet()
  const addr = addrOf(account)
  const wallet = useQuery({ queryKey: ['wallet', net, addr], queryFn: () => api.wallet(net, addr!), enabled: !!addr })
  const drops = useQuery({ queryKey: ['drops', net, vs, undefined, undefined], queryFn: () => api.drops(net, vs) })
  const [err, setErr] = useState<string | null>(null)
  const mine = (drops.data?.drops ?? []).filter((d) => d.creator === addr)
  const found = (drops.data?.drops ?? []).filter((d) => d.claims.some((c) => c.to === addr))
  const hidden = mine.reduce((s, d) => s + d.valueTotal, 0)
  const won = found.reduce((s, d) => s + d.valueEach, 0)

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 300 }} />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 20, paddingBottom: 150, gap: 14 }}>
        <T w="x" size={30}>
          Me
        </T>

        {/* Dark balance card, from the card-app reference */}
        <LinearGradient colors={['#2A2A2E', '#111113']} style={{ borderRadius: 28, padding: 22, gap: 18 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T w="x" size={13} color="#A1A1AA" style={{ letterSpacing: 3 }}>
              DROP
            </T>
            {wallet.data?.seeker ? <Badge text="✓ Seeker" tone="orange" /> : net === 'mainnet' && addr ? <Badge text="No Seeker token" tone="grey" /> : null}
          </View>
          {addr ? (
            <>
              <View>
                <T w="m" size={13} color="#A1A1AA">
                  Wallet
                </T>
                <T w="x" size={26} color="#fff">
                  {short(addr)}
                </T>
                <T w="m" size={13} color="#A1A1AA" style={{ marginTop: 4 }}>
                  {wallet.data ? `${wallet.data.balances.native.toFixed(4)} SOL${net === 'devnet' ? ' (test)' : ''}` : '…'}
                </T>
              </View>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Stat label="You hid" value={money(hidden, vs)} />
                <Stat label="You found" value={money(won, vs)} />
              </View>
              <Pressable onPress={() => disconnect().catch(() => {})}>
                <T w="s" size={13} color="#A1A1AA">
                  Disconnect
                </T>
              </Pressable>
            </>
          ) : (
            <>
              <T w="m" size={14} color="#D4D4D8">
                Connect a Solana wallet to hide and claim drops. Works with Seed Vault on Seeker, Phantom, Solflare or any Mobile Wallet Adapter wallet.
              </T>
              <Btn
                title="Connect wallet"
                kind="orange"
                onPress={async () => {
                  setErr(null)
                  try {
                    await connect()
                  } catch (e) {
                    setErr((e as Error).message)
                  }
                }}
              />
            </>
          )}
        </LinearGradient>
        {err && (
          <T size={12} color={C.red}>
            {err}
          </T>
        )}

        <Card style={{ gap: 12 }}>
          <T w="b" size={15}>
            Mode
          </T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setNet('mainnet')} style={{ flex: 1, padding: 14, borderRadius: 18, backgroundColor: net === 'mainnet' ? C.ink : C.card, gap: 2 }}>
              <T w="b" size={14} color={net === 'mainnet' ? '#fff' : C.ink}>
                Real money
              </T>
              <T size={11} color={net === 'mainnet' ? '#A1A1AA' : C.muted}>
                Mainnet · from about $1
              </T>
            </Pressable>
            <Pressable onPress={() => setNet('devnet')} style={{ flex: 1, padding: 14, borderRadius: 18, backgroundColor: net === 'devnet' ? C.ink : C.card, gap: 2 }}>
              <T w="b" size={14} color={net === 'devnet' ? '#fff' : C.ink}>
                Test mode
              </T>
              <T size={11} color={net === 'devnet' ? '#A1A1AA' : C.muted}>
                Devnet · free test SOL
              </T>
            </Pressable>
          </View>
        </Card>

        <Card style={{ gap: 12 }}>
          <T w="b" size={15}>
            Show values in
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {POPULAR.map((c) => (
              <Pill key={c} label={c.toUpperCase()} active={vs === c} onPress={() => setVs(c)} />
            ))}
          </View>
        </Card>

        <Card style={{ gap: 12 }}>
          <T w="b" size={15}>
            How Drop keeps it fair
          </T>
          {[
            ['pin', 'You have to be there', 'Claims only work within 40 m of the drop, checked against your GPS.'],
            ['check', 'No fake GPS', 'Android flags mock-location apps; those claims are refused.'],
            ['user', 'One per Seeker', 'Seekers-only drops check the Seeker Genesis Token, so one phone gets one claim.'],
            ['bolt', 'Only safe tokens', "Coingecko's onchain data checks liquidity and mint/freeze keys before anything can be dropped."],
          ].map(([icon, title, sub]) => (
            <View key={title} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: C.orangeSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={icon as any} size={17} color={C.orange} />
              </View>
              <View style={{ flex: 1 }}>
                <T w="s" size={14}>
                  {title}
                </T>
                <T size={12} color={C.muted}>
                  {sub}
                </T>
              </View>
            </View>
          ))}
        </Card>
        <Pressable onPress={() => Linking.openURL('https://www.coingecko.com/en/api')}>
          <Attribution />
        </Pressable>
      </ScrollView>
    </View>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 18, padding: 14 }}>
      <T w="m" size={12} color="#A1A1AA">
        {label}
      </T>
      <T w="x" size={18} color="#fff">
        {value}
      </T>
    </View>
  )
}
