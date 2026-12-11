import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Keyboard, Pressable, TextInput, View } from 'react-native'
import { Icon, T } from '@/components/ui'
import { C } from '@/constants/theme'
import { Area, areaParts, Place, searchPlaces, whereIs } from '@/lib/geo'

/** Search any place on earth: a country, a state, a local government, a street. */
export function PlaceSearch({
  near,
  onPick,
}: {
  near?: { lat: number; lng: number } | null
  onPick: (p: Place) => void
}) {
  const [q, setQ] = useState('')
  const [res, setRes] = useState<Place[]>([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) {
      setRes([])
      setErr(null)
      return
    }
    const n = ++seq.current
    const t = setTimeout(async () => {
      setBusy(true)
      try {
        const out = await searchPlaces(text, near)
        if (n === seq.current) {
          setRes(out)
          setErr(out.length ? null : 'No place found')
        }
      } catch {
        if (n === seq.current) setErr("Search isn't working right now")
      } finally {
        if (n === seq.current) setBusy(false)
      }
    }, 450)
    return () => clearTimeout(t)
  }, [q])

  return (
    <View style={{ gap: 6 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: '#fff',
          borderRadius: 24,
          paddingHorizontal: 14,
          height: 48,
          shadowColor: '#000',
          shadowOpacity: 0.15,
          shadowRadius: 10,
          elevation: 6,
        }}
      >
        <Icon name="search" size={18} color={C.muted} />
        <TextInput
          value={q}
          autoCorrect={false}
          onSubmitEditing={() => res[0] && (Keyboard.dismiss(), onPick(res[0]), setQ(''), setRes([]))}
          onChangeText={setQ}
          placeholder="Search a country, state, LGA or street"
          placeholderTextColor={C.faint}
          returnKeyType="search"
          style={{ flex: 1, fontFamily: 'PlusJakartaSans_500Medium', fontSize: 14, color: C.ink, padding: 0 }}
        />
        {busy ? <ActivityIndicator size="small" color={C.orange} /> : null}
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={10}>
            <T w="b" size={16} color={C.muted}>
              ×
            </T>
          </Pressable>
        ) : null}
      </View>
      {(res.length > 0 || err) && q.trim().length >= 2 ? (
        <View
          style={{
            backgroundColor: '#fff',
            borderRadius: 18,
            paddingVertical: 4,
            elevation: 6,
            shadowColor: '#000',
            shadowOpacity: 0.12,
            shadowRadius: 10,
          }}
        >
          {err ? (
            <T size={13} color={C.muted} style={{ padding: 14 }}>
              {err}
            </T>
          ) : (
            res.map((p, i) => (
              <Pressable
                key={`${p.lat},${p.lng},${i}`}
                onPress={() => {
                  Keyboard.dismiss()
                  onPick(p)
                  setQ('')
                  setRes([])
                }}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: C.line,
                }}
              >
                <T w="b" size={14} numberOfLines={1}>
                  {p.name}
                </T>
                {p.sub ? (
                  <T size={12} color={C.muted} numberOfLines={1}>
                    {p.sub}
                  </T>
                ) : null}
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  )
}

/** Looks up the country, state, local government and street under a point, after the map settles. */
export function useArea(center: { lat: number; lng: number; zoom: number } | null) {
  const [area, setArea] = useState<Area | null>(null)
  const seq = useRef(0)
  useEffect(() => {
    if (!center || center.zoom < 2.5) {
      setArea(null)
      return
    }
    const n = ++seq.current
    const t = setTimeout(() => {
      whereIs(center.lat, center.lng)
        .then((a) => {
          if (n === seq.current) setArea(a)
        })
        .catch(() => {})
    }, 600)
    return () => clearTimeout(t)
  }, [center?.lat, center?.lng, center?.zoom])
  return area
}

/** Nigeria › FCT › Abuja Municipal › Garki › Ahmadu Bello Way */
export function AreaTrail({ area, zoom }: { area: Area | null; zoom: number }) {
  // Only show as much detail as the zoom level makes sense for.
  const depth = zoom < 4.5 ? 1 : zoom < 7.5 ? 2 : zoom < 10.5 ? 3 : zoom < 14 ? 4 : 5
  const parts = areaParts(area).slice(0, depth)
  if (!parts.length) return null
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
      {parts.map((p, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          {i ? (
            <T size={12} color={C.faint}>
              ›
            </T>
          ) : null}
          <T w={i === parts.length - 1 ? 'b' : 'm'} size={12} color={i === parts.length - 1 ? C.ink : C.ink2}>
            {p}
          </T>
        </View>
      ))}
    </View>
  )
}
