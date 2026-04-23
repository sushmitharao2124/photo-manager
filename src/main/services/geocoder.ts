import { getDb } from '../db/queries'

const NOMINATIM = 'https://nominatim.openstreetmap.org/reverse'
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000 // 30 days
const GRID_PRECISION = 2 // ~1.1km grid for cache key

let lastRequestMs = 0

// Round coords to grid for cache key (reduces API calls for nearby shots)
function cacheKey(lat: number, lon: number): string {
  return `${lat.toFixed(GRID_PRECISION)},${lon.toFixed(GRID_PRECISION)}`
}

async function throttle(): Promise<void> {
  const wait = 1100 - (Date.now() - lastRequestMs)
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  lastRequestMs = Date.now()
}

export async function reverseGeocode(
  lat: number,
  lon: number
): Promise<{ city: string | null; country: string | null }> {
  const db = getDb()
  const key = cacheKey(lat, lon)

  // Check cache
  const cached = db.prepare(
    'SELECT city, country, cached_at FROM geocode_cache WHERE lat_lon = ?'
  ).get(key) as { city: string | null; country: string | null; cached_at: number } | undefined

  if (cached && Date.now() - cached.cached_at < CACHE_TTL_MS) {
    return { city: cached.city, country: cached.country }
  }

  try {
    await throttle()
    const url = `${NOMINATIM}?lat=${lat}&lon=${lon}&format=json&zoom=10&addressdetails=1`
    const res = await fetch(url, {
      headers: { 'User-Agent': 'PhotoManager/1.0 (personal use)' },
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) return { city: null, country: null }

    const json = await res.json() as {
      address?: {
        city?: string; town?: string; village?: string; county?: string
        state?: string; country?: string
      }
    }
    const addr = json.address ?? {}
    const city = addr.city ?? addr.town ?? addr.village ?? addr.county ?? addr.state ?? null
    const country = addr.country ?? null

    db.prepare(
      'INSERT OR REPLACE INTO geocode_cache (lat_lon, city, country, cached_at) VALUES (?, ?, ?, ?)'
    ).run(key, city, country, Date.now())

    return { city, country }
  } catch {
    return { city: null, country: null }
  }
}

export async function geocodeBatch(
  photos: { id: string; latitude: number; longitude: number }[],
  onProgress: (done: number, total: number) => void
): Promise<void> {
  const db = getDb()
  const updateStmt = db.prepare('UPDATE photos SET city = ?, country = ? WHERE id = ?')
  let done = 0

  for (const photo of photos) {
    const { city, country } = await reverseGeocode(photo.latitude, photo.longitude)
    updateStmt.run(city, country, photo.id)
    onProgress(++done, photos.length)
  }
}
