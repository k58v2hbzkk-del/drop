// Place search and "where is this?" for the map, worldwide, from OpenStreetMap data.
// Photon (komoot) first, Nominatim (OpenStreetMap) as a backup. Neither needs a key.

export type Place = { name: string; sub: string; lat: number; lng: number; zoom: number }
export type Area = { country?: string; state?: string; lga?: string; town?: string; street?: string }

const UA = { 'User-Agent': 'DropApp/1.0 (hackathon demo)', Accept: 'application/json' }

async function getJson(url: string, ms = 8000): Promise<any> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), ms)
  try {
    const r = await fetch(url, { headers: UA, signal: ctrl.signal })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(t)
  }
}

function zoomFor(kind: string | undefined): number {
  switch (kind) {
    case 'country':
      return 4.5
    case 'state':
    case 'region':
    case 'province':
      return 6.8
    case 'county':
    case 'state_district':
    case 'administrative':
      return 9.5
    case 'city':
    case 'town':
      return 11.5
    case 'district':
    case 'suburb':
    case 'village':
    case 'locality':
    case 'neighbourhood':
      return 14
    case 'street':
    case 'road':
      return 16.5
    default:
      return 16
  }
}

const join = (xs: (string | undefined)[]) => [...new Set(xs.filter(Boolean) as string[])].join(', ')

export async function searchPlaces(q: string, near?: { lat: number; lng: number } | null): Promise<Place[]> {
  const text = q.trim()
  if (text.length < 2) return []
  try {
    const bias = near ? `&lat=${near.lat}&lon=${near.lng}` : ''
    const j = await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=7&lang=en${bias}`)
    const out: Place[] = (j.features ?? []).map((f: any) => {
      const p = f.properties ?? {}
      const [lng, lat] = f.geometry?.coordinates ?? [0, 0]
      const name = p.name ?? join([p.street && `${p.street} ${p.housenumber ?? ''}`.trim(), p.city])
      return {
        name,
        sub: join([p.district, p.city !== name ? p.city : undefined, p.county, p.state, p.country]),
        lat,
        lng,
        zoom: zoomFor(p.type ?? p.osm_value),
      }
    })
    if (out.length) return out
  } catch {}
  const j = await getJson(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=7&q=${encodeURIComponent(text)}`,
  )
  return (j ?? []).map((r: any) => {
    const a = r.address ?? {}
    return {
      name: r.name || r.display_name?.split(',')[0] || text,
      sub: join([a.suburb, a.city ?? a.town, a.county, a.state, a.country]),
      lat: Number(r.lat),
      lng: Number(r.lon),
      zoom: zoomFor(r.addresstype ?? r.type),
    }
  })
}

const cache = new Map<string, Area>()

export async function whereIs(lat: number, lng: number): Promise<Area> {
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`
  const hit = cache.get(key)
  if (hit) return hit
  let area: Area | undefined
  try {
    const j = await getJson(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en&limit=1`)
    const p = j.features?.[0]?.properties
    if (p)
      area = {
        country: p.country,
        state: p.state,
        lga: p.county,
        town: p.city ?? p.district ?? p.locality,
        street: p.street ?? (p.type === 'street' ? p.name : undefined),
      }
  } catch {}
  if (!area || !area.country) {
    const j = await getJson(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&zoom=17&lat=${lat}&lon=${lng}`,
    )
    const a = j?.address ?? {}
    area = {
      country: a.country,
      state: a.state ?? a.region,
      lga: a.county ?? a.state_district ?? a.municipality,
      town: a.city ?? a.town ?? a.village ?? a.suburb,
      street: a.road,
    }
  }
  cache.set(key, area)
  return area
}

/** Country › State › LGA › Town › Street, skipping what's missing or repeated. */
export function areaParts(a: Area | null | undefined): string[] {
  if (!a) return []
  const out: string[] = []
  for (const s of [a.country, a.state, a.lga, a.town, a.street]) if (s && !out.includes(s)) out.push(s)
  return out
}

/** Short line for a chosen spot, most specific first: "Ahmadu Bello Way, Garki, Abuja Municipal, FCT". */
export function areaLine(a: Area | null | undefined): string {
  return areaParts(a).reverse().slice(0, 4).join(', ')
}
