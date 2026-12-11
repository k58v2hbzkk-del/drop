import { useQuery } from '@tanstack/react-query'
import { LinearGradient } from 'expo-linear-gradient'
import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, RefreshControl, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, distanceText, Drop, money, pct, tokens } from '@/lib/api'
import { useApp } from '@/lib/state'
import { Attribution, Badge, Btn, CrateImg, Icon, Pill, Ribbon, SlotTrack, T } from '@/components/ui'
import { C, PEACH } from '@/constants/theme'
import { WorldMap } from '@/components/world-map'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

type Filter = 'all' | 'near' | 'SOL' | 'USDC' | 'SKR' | 'other'
const MAIN = ['SOL', 'USDC', 'SKR']

export default function Home() {
  const insets = useSafeAreaInsets()
  const { net, vs, here, locationStatus, askLocation } = useApp()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  // Rounded so the list doesn't refetch on every metre you walk.
  const lat = here ? Math.round(here.lat * 2000) / 2000 : undefined
  const lng = here ? Math.round(here.lng * 2000) / 2000 : undefined
  const q = useQuery({
    queryKey: ['drops', net, vs, lat, lng],
    queryFn: () => api.drops(net, vs, lat, lng),
    refetchInterval: 15_000,
  })

  const live = (q.data?.drops ?? []).filter((d) => d.status === 'live')
  const list = useMemo(() => {
    let l = q.data?.drops ?? []
    if (filter === 'near') l = l.filter((d) => (d.distance ?? Infinity) < 2000)
    else if (filter === 'other') l = l.filter((d) => !MAIN.includes(d.symbol))
    else if (filter !== 'all') l = l.filter((d) => d.symbol === filter)
    const s = search.trim().toLowerCase()
    if (s) l = l.filter((d) => `${d.note} ${d.symbol} ${d.name ?? ''}`.toLowerCase().includes(s))
    return l
  }, [q.data, filter, search])
  const nearValue = live
    .filter((d) => (d.distance ?? Infinity) < 5000)
    .reduce((s, d) => s + d.valueEach * d.remainingSlots, 0)

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <LinearGradient colors={PEACH} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 340 }} />
      <FlatList
        data={list}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: 140, paddingHorizontal: 20, gap: 14 }}
        refreshControl={
          <RefreshControl
            refreshing={q.isRefetching}
            onRefresh={() => {
              q.refetch()
            }}
            tintColor={C.orange}
          />
        }
        ListHeaderComponent={
          <View style={{ gap: 18, marginBottom: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 11,
                    backgroundColor: C.ink,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon name="pin" size={18} color={C.orange} />
                </View>
                <T w="x" size={20} style={{ letterSpacing: 3 }}>
                  DROP
                </T>
              </View>
              {net === 'devnet' ? <Badge text="Test mode" tone="dark" /> : <Badge text="Mainnet" tone="green" />}
            </View>

            <View>
              <T w="m" size={14} color={C.ink2}>
                Money hidden near you
              </T>
              <T w="x" size={40} style={{ marginTop: 2 }}>
                {money(nearValue, vs)}
              </T>
              <T w="m" size={13} color={C.ink2}>
                {live.length} live {live.length === 1 ? 'drop' : 'drops'} · walk there to claim
              </T>
            </View>

            {locationStatus !== 'granted' && (
              <Pressable
                onPress={askLocation}
                style={{
                  backgroundColor: C.ink,
                  borderRadius: 20,
                  padding: 16,
                  flexDirection: 'row',
                  gap: 12,
                  alignItems: 'center',
                }}
              >
                <Icon name="pin" color={C.orange} />
                <View style={{ flex: 1 }}>
                  <T w="b" size={15} color="#fff">
                    Turn on location
                  </T>
                  <T size={12} color="#A1A1AA">
                    Drops live in real places. We use it to point you to them.
                  </T>
                </View>
              </Pressable>
            )}

            <Pressable
              onPress={() => router.push('/map')}
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}
            >
              <View style={{ height: 230, borderRadius: 26, overflow: 'hidden', backgroundColor: '#0B0B0C' }}>
                <WorldMap drops={q.data?.drops ?? []} me={here} interactive={false} style={{ flex: 1 }} />
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: 14,
                    top: 14,
                    backgroundColor: 'rgba(11,11,12,0.75)',
                    borderRadius: 14,
                    paddingHorizontal: 10,
                    height: 28,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: C.orange }} />
                  <T w="s" size={12} color="#fff">
                    Drops around the world
                  </T>
                </View>
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    right: 14,
                    bottom: 14,
                    backgroundColor: '#fff',
                    borderRadius: 16,
                    paddingHorizontal: 14,
                    height: 34,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Icon name="globe" size={16} />
                  <T w="b" size={13}>
                    Open map
                  </T>
                </View>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.push('/make')}
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }] })}
            >
              <LinearGradient
                colors={['#1B1B1E', '#0B0B0C']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={{
                  borderRadius: 26,
                  padding: 18,
                  flexDirection: 'row',
                  alignItems: 'center',
                  overflow: 'hidden',
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    right: -30,
                    top: -30,
                    width: 150,
                    height: 150,
                    borderRadius: 75,
                    backgroundColor: C.orange,
                    opacity: 0.18,
                  }}
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <T w="s" size={11} color={C.orange} style={{ letterSpacing: 1.2 }}>
                    HIDE ONE
                  </T>
                  <T w="x" size={19} color="#fff">
                    Leave money where you stand
                  </T>
                  <T w="m" size={12} color="#A1A1AA">
                    Friends walk there to keep it. From about $1.
                  </T>
                  <View
                    style={{
                      alignSelf: 'flex-start',
                      marginTop: 8,
                      backgroundColor: C.orange,
                      borderRadius: 16,
                      paddingHorizontal: 14,
                      height: 32,
                      justifyContent: 'center',
                    }}
                  >
                    <T w="b" size={13} color="#fff">
                      Make a drop
                    </T>
                  </View>
                </View>
                <CrateImg size={92} />
              </LinearGradient>
            </Pressable>

            <View
              style={{
                height: 50,
                borderRadius: 25,
                backgroundColor: '#fff',
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 16,
                gap: 10,
                borderWidth: 1,
                borderColor: C.line,
              }}
            >
              <Icon name="search" size={18} color={C.muted} />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search drops"
                placeholderTextColor={C.muted}
                style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.ink }}
              />
            </View>

            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={['all', 'near', 'SOL', 'USDC', 'SKR', 'other'] as Filter[]}
              keyExtractor={(x) => x}
              contentContainerStyle={{ gap: 8 }}
              renderItem={({ item }) => (
                <Pill
                  label={item === 'all' ? 'All' : item === 'near' ? 'Nearby' : item === 'other' ? 'Other tokens' : item}
                  active={filter === item}
                  onPress={() => setFilter(item)}
                  count={item === 'all' ? live.length : undefined}
                />
              )}
            />
          </View>
        }
        ListEmptyComponent={
          q.isLoading ? (
            <View style={{ gap: 14 }}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={{ height: 118, borderRadius: 24, backgroundColor: C.card }} />
              ))}
            </View>
          ) : q.isError ? (
            <View style={{ alignItems: 'center', padding: 30, gap: 10 }}>
              <T w="b" size={16}>
                Couldn't load drops
              </T>
              <T size={13} color={C.muted} style={{ textAlign: 'center' }}>
                {(q.error as Error).message}
              </T>
              <Btn title="Try again" kind="light" onPress={() => q.refetch()} style={{ alignSelf: 'stretch' }} />
            </View>
          ) : (
            <View style={{ alignItems: 'center', paddingTop: 20, gap: 12 }}>
              <CrateImg size={110} />
              <T w="b" size={18}>
                No drops around yet
              </T>
              <T size={13} color={C.muted} style={{ textAlign: 'center', maxWidth: 260 }}>
                Be the first. Hide some money right where you are and watch people come find it.
              </T>
              <Btn
                title="Make a drop"
                onPress={() => router.push('/make')}
                style={{ alignSelf: 'stretch', marginTop: 6 }}
              />
            </View>
          )
        }
        ListFooterComponent={<Attribution style={{ marginTop: 8 }} />}
        renderItem={({ item }) => <DropRow d={item} />}
      />
    </View>
  )
}

function DropRow({ d }: { d: Drop }) {
  const empty = d.status === 'empty'
  const near = !empty && (d.distance ?? Infinity) < 500
  return (
    <Pressable
      onPress={() => router.push(`/drop/${d.id}`)}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.985 : 1 }], opacity: empty ? 0.55 : 1 })}
    >
      <View
        style={{
          backgroundColor: '#fff',
          borderRadius: 24,
          padding: 16,
          borderWidth: 1,
          borderColor: C.line,
          gap: 14,
          overflow: 'hidden',
          shadowColor: '#4a2a14',
          shadowOpacity: 0.06,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 2,
        }}
      >
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <View
            style={{
              width: 70,
              height: 70,
              borderRadius: 20,
              backgroundColor: C.orangeSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CrateImg size={58} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <T w="x" size={20}>
                {money(d.valueEach, d.vs)}
              </T>
              <T w="m" size={12} color={C.muted}>
                each
              </T>
            </View>
            <T w="m" size={13} color={C.ink2} numberOfLines={1}>
              {tokens(d.perClaim, d.symbol)} · {d.note || 'A drop'}
            </T>
            {!empty && d.changeSinceDrop != null && Number.isFinite(d.changeSinceDrop) ? (
              <T w="s" size={12} color={d.changeSinceDrop >= 0 ? C.green : C.red} numberOfLines={1}>
                {pct(d.changeSinceDrop)} since hidden
              </T>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
              {d.sgt && <Badge text="Seekers only" tone="dark" />}
              {empty ? (
                <Badge text="All claimed" tone="grey" />
              ) : (
                <Badge text={`${d.remainingSlots} of ${d.slots} left`} />
              )}
            </View>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 4, marginRight: 18, marginTop: 14 }}>
            <T w="b" size={16}>
              {distanceText(d.distance)}
            </T>
            <T w="m" size={11} color={C.muted}>
              away
            </T>
          </View>
        </View>
        <View style={{ gap: 8 }}>
          <SlotTrack slots={d.slots} claimed={d.claimed} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T w="m" size={11} color={C.muted}>
              Hidden
            </T>
            <T w="m" size={11} color={C.muted}>
              {d.claimed} of {d.slots} found
            </T>
          </View>
        </View>
        <Ribbon text={empty ? 'CLAIMED' : near ? 'NEARBY' : 'LIVE'} tone={empty ? 'grey' : near ? 'orange' : 'dark'} />
      </View>
    </Pressable>
  )
}
