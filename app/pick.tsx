import { router } from 'expo-router'
import { useState } from 'react'
import { Keyboard, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Haptics from 'expo-haptics'
import { useApp } from '@/lib/state'
import { areaLine } from '@/lib/geo'
import { Btn, CrateImg, Icon, T } from '@/components/ui'
import { MapCommand, WorldMap } from '@/components/world-map'
import { AreaTrail, PlaceSearch, useArea } from '@/components/place-ui'
import { C } from '@/constants/theme'
export { ErrorScreen as ErrorBoundary } from '@/components/error-screen'

const STREET_ZOOM = 14

// Pick where a drop goes, anywhere in the world. Search or tap to zoom in from country to
// state to local government to street, then move the map so the pin sits on the exact spot.
export default function Pick() {
  const insets = useSafeAreaInsets()
  const { here, spot, setSpot } = useApp()
  const [cmd, setCmd] = useState<MapCommand | undefined>(
    spot ? { name: 'fly', lat: spot.lat, lng: spot.lng, zoom: 17, n: 1 } : undefined,
  )
  const [center, setCenter] = useState<{ lat: number; lng: number; zoom: number } | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const area = useArea(center)
  const zoom = center?.zoom ?? 0
  const closeEnough = zoom >= STREET_ZOOM

  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0C' }}>
      <WorldMap
        drops={[]}
        me={here}
        spin={!spot}
        command={cmd}
        onCenter={setCenter}
        onState={(s) => setState(s)}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      />

      {/* The pin always sits in the middle; move the map under it. */}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <View style={{ alignItems: 'center', marginBottom: 58, opacity: closeEnough ? 1 : 0.75 }}>
          <View
            style={{ backgroundColor: C.orange, borderRadius: 18, padding: 6, borderWidth: 3, borderColor: '#fff' }}
          >
            <CrateImg size={34} />
          </View>
          <View style={{ width: 3, height: 16, backgroundColor: '#fff' }} />
          <View
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: C.orange,
              borderWidth: 2,
              borderColor: '#fff',
            }}
          />
        </View>
      </View>

      <View style={{ position: 'absolute', top: insets.top + 8, left: 16, right: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/make'))} style={round}>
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
          {here ? (
            <Pressable
              onPress={() => setCmd({ name: 'locate', n: Date.now() })}
              style={[round, { backgroundColor: C.ink }]}
            >
              <Icon name="pin" color={C.orange} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {state !== 'ready' && (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: '58%', left: 0, right: 0, alignItems: 'center' }}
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
        }}
      >
        <T w="x" size={18}>
          {closeEnough ? 'Drop it here?' : 'Where should it go?'}
        </T>
        <AreaTrail area={area} zoom={zoom} />
        <T size={12} color={C.muted}>
          {closeEnough
            ? 'Move the map so the pin sits on the exact spot. Finders must stand within 40 m to claim.'
            : 'Search, or tap the map to zoom in: country, state, local government, then street.'}
        </T>
        <Btn
          title={closeEnough ? 'Drop it here' : 'Zoom in to street level'}
          kind="orange"
          disabled={!closeEnough || !center}
          onPress={() => {
            if (!center) return
            Keyboard.dismiss()
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {})
            setSpot({
              lat: center.lat,
              lng: center.lng,
              label: areaLine(area) || `${center.lat.toFixed(5)}, ${center.lng.toFixed(5)}`,
            })
            router.canGoBack() ? router.back() : router.replace('/make')
          }}
        />
      </View>
    </View>
  )
}

const round = {
  width: 48,
  height: 48,
  borderRadius: 24,
  backgroundColor: '#fff',
  alignItems: 'center' as const,
  justifyContent: 'center' as const,
}
