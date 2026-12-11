import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { ActivityIndicator, Image, Keyboard, Pressable, TextInput, View } from 'react-native'
import { api, money, pct, TokenHit, usdShort } from '@/lib/api'
import { Card, Icon, T } from '@/components/ui'
import { C } from '@/constants/theme'

/** A token's logo, or its first letter when there is none or it fails to load. */
export function TokenLogo({ uri, symbol, size = 36 }: { uri?: string | null; symbol: string; size?: number }) {
  const [bad, setBad] = useState(false)
  const ok = !!uri && /^https:\/\//.test(uri) && !bad
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: C.orangeSoft,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {ok ? (
        <Image source={{ uri: uri! }} style={{ width: size, height: size }} onError={() => setBad(true)} />
      ) : (
        <T w="x" size={size * 0.42} color={C.orange}>
          {(symbol || '?').slice(0, 1).toUpperCase()}
        </T>
      )}
    </View>
  )
}

/**
 * Long tail: any Solana token Coingecko tracks. Empty search shows what's trending on Solana.
 * Picking one only selects it; the server's Coingecko safety check decides if it can be dropped.
 */
export function TokenPicker({ vs, onPick, picking }: { vs: string; onPick: (t: TokenHit) => void; picking: string | null }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 450)
    return () => clearTimeout(t)
  }, [text])
  const res = useQuery({
    queryKey: ['tokens', q, vs],
    queryFn: () => api.tokens(q, vs),
    staleTime: 60_000,
    retry: 1,
  })
  const list = (res.data?.tokens ?? []).slice(0, 8)

  return (
    <Card style={{ gap: 12 }}>
      <View>
        <T w="b" size={15}>
          Or any Solana token
        </T>
        <T size={12} color={C.muted}>
          Coingecko checks each one before it can be dropped: real liquidity, no new supply, can't be frozen, good trust score.
        </T>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: C.card,
          borderRadius: 16,
          paddingHorizontal: 12,
          height: 46,
        }}
      >
        <Icon name="search" size={16} color={C.muted} />
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Search a token or paste its address"
          placeholderTextColor={C.muted}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => {
            setQ(text.trim())
            Keyboard.dismiss()
          }}
          style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.ink, padding: 0 }}
        />
        {res.isFetching ? <ActivityIndicator size="small" color={C.orange} /> : null}
      </View>
      <T w="s" size={11} color={C.muted} style={{ letterSpacing: 1 }}>
        {q ? 'RESULTS' : 'TRENDING ON SOLANA'}
      </T>
      {res.isError ? (
        <Pressable onPress={() => res.refetch()}>
          <T w="m" size={13} color={C.red}>
            Couldn't load tokens. Tap to try again.
          </T>
        </Pressable>
      ) : !res.isLoading && list.length === 0 ? (
        <T w="m" size={13} color={C.muted}>
          No Solana token found for that. Try its symbol or paste its address.
        </T>
      ) : null}
      {list.map((t) => (
        <Pressable
          key={t.mint}
          disabled={!!picking}
          onPress={() => {
            Keyboard.dismiss()
            onPick(t)
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 4,
            opacity: pressed || (picking && picking !== t.mint) ? 0.5 : 1,
          })}
        >
          <TokenLogo uri={t.image} symbol={t.symbol} />
          <View style={{ flex: 1 }}>
            <T w="b" size={14} numberOfLines={1}>
              {t.symbol}
            </T>
            <T size={12} color={C.muted} numberOfLines={1}>
              {t.name} · {usdShort(t.liquidityUsd)} liquidity
            </T>
          </View>
          {picking === t.mint ? (
            <ActivityIndicator size="small" color={C.orange} />
          ) : (
            <View style={{ alignItems: 'flex-end' }}>
              <T w="b" size={13}>
                {t.price > 0 ? money(t.price, vs) : '-'}
              </T>
              <T w="m" size={11} color={(t.change24h ?? 0) >= 0 ? C.green : C.red}>
                {pct(t.change24h)}
              </T>
            </View>
          )}
        </Pressable>
      ))}
    </Card>
  )
}
