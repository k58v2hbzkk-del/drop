import { useQuery } from '@tanstack/react-query'
import { router } from 'expo-router'
import { useState } from 'react'
import { Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api, distanceText, money } from '@/lib/api'
import { useApp } from '@/lib/state'
import { Icon, T } from '@/components/ui'
import { MapCommand, WorldMap } from '@/components/world-map'
import { AreaTrail, PlaceSearch, useArea } from '@/components/place-ui'
import { C } from '@/constants/theme'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

// Full-screen world map: starts as a turning globe, flies to you, and shows every drop at its exact spot.
export default function MapScreen() {
  const insets = useSafeAreaInsets()
  const { net, vs, here } = useApp()
  const q = useQuery({
    queryKey: ['drops', net, vs, 'map'],
    queryFn: () => api.drops(net, vs, here?.lat, here?.lng),
    refetchInterval: 20_000,
  })
  const drops = q.data?.drops ?? []
  const live = drops.filter((d) => d.status === 'live')
  const nearest = live.filter((d) => d.distance != null).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0))[0]
  const [cmd, setCmd] = useState<MapCommand | undefined>()
  const [center, setCenter] = useState<{ lat: number; lng: number; zoom: number } | null>(null)
  const area = useArea(center)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0C' }}>
      <WorldMap
        drops={drops}
        me={here}
        command={cmd}
        onCenter={setCenter}
        onOpen={(id) => router.push(`/drop/${id}`)}
        onState={(s) => setState(s)}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />

      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))} style={round}>
            <Icon name="back" />
          </Pressable>
          <View style={{ flex: 1 }}>
            <PlaceSearch
              near={here}
              onPick={(p) => setCmd({ name: 'fly', lat: p.lat, lng: p.lng, zoom: p.zoom, n: Date.now() })}
            />
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
          <Pressable onPress={() => setCmd({ name: 'world', n: Date.now() })} style={round}>
            <Icon name="globe" />
          </Pressable>
          <Pressable
            onPress={() => setCmd({ name: 'locate', n: Date.now() })}
            style={[round, { backgroundColor: C.ink }]}
          >
            <Icon name="pin" color={C.orange} />
          </Pressable>
        </View>
      </View>

      {state !== 'ready' && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: '45%', left: 0, right: 0, alignItems: 'center' }}
        >
          <T w="s" size={13} color="#A1A1AA">
            {state === 'error' ? "The map couldn't load. Check your internet." : 'Loading the world…'}
          </T>
        </View>
      )}

      <View
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: insets.bottom + 16,
          backgroundColor: '#fff',
          borderRadius: 26,
          padding: 16,
          gap: 10,
          shadowColor: '#000',
          shadowOpacity: 0.25,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 10,
        }}
      >
        {area && (center?.zoom ?? 0) >= 2.5 ? (
          <AreaTrail area={area} zoom={center?.zoom ?? 0} />
        ) : (
          <T size={12} color={C.muted}>
            Tap the map to zoom in: country, state, local government, street.
          </T>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T w="x" size={18}>
              {live.length} live {live.length === 1 ? 'drop' : 'drops'} worldwide
            </T>
            <T w="m" size={12} color={C.muted}>
              {nearest
                ? `Nearest: ${money(nearest.valueEach, vs)} · ${distanceText(nearest.distance)} away`
                : here
                  ? 'None near you yet. Be the first.'
                  : 'Turn on location to see what is near you'}
            </T>
          </View>
          {nearest ? (
            <Pressable
              onPress={() => router.push(`/drop/${nearest.id}`)}
              style={{
                backgroundColor: C.orange,
                borderRadius: 20,
                paddingHorizontal: 16,
                height: 40,
                justifyContent: 'center',
              }}
            >
              <T w="b" size={13} color="#fff">
                Hunt it
              </T>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => router.push('/make')}
              style={{
                backgroundColor: C.ink,
                borderRadius: 20,
                paddingHorizontal: 16,
                height: 40,
                justifyContent: 'center',
              }}
            >
              <T w="b" size={13} color="#fff">
                Make one
              </T>
            </Pressable>
          )}
        </View>
      </View>
    </View>
  )
}

const round = {
  width: 44,
  height: 44,
  borderRadius: 22,
  backgroundColor: '#fff',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
  shadowColor: '#000',
  shadowOpacity: 0.2,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 4 },
  elevation: 6,
}
