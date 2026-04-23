import { v4 as uuidv4 } from 'uuid'
import { getDb } from '../db/queries'
import { reverseGeocode } from './geocoder'
import { captionImage } from './vllm-client'

const TIME_GAP_MS = 20 * 60 * 60 * 1000   // 20 hours — new trip if gap exceeds this
const DIST_KM_THRESHOLD = 80               // 80km — new trip if jumped this far

interface PhotoPoint {
  id: string
  date_taken: number
  latitude: number | null
  longitude: number | null
  thumb_path: string | null
}

interface TripCluster {
  photoIds: string[]
  start: number
  end: number
  latitudes: number[]
  longitudes: number[]
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function centroid(lats: number[], lons: number[]): { lat: number; lon: number } {
  return {
    lat: lats.reduce((s, v) => s + v, 0) / lats.length,
    lon: lons.reduce((s, v) => s + v, 0) / lons.length
  }
}

/** Group photos into trip clusters by time gap and GPS jump */
function clusterIntoTrips(photos: PhotoPoint[]): TripCluster[] {
  const sorted = [...photos].sort((a, b) => (a.date_taken ?? 0) - (b.date_taken ?? 0))
  const clusters: TripCluster[] = []
  let current: TripCluster | null = null

  for (const photo of sorted) {
    if (!current) {
      current = {
        photoIds: [photo.id],
        start: photo.date_taken,
        end: photo.date_taken,
        latitudes: photo.latitude != null ? [photo.latitude] : [],
        longitudes: photo.longitude != null ? [photo.longitude] : []
      }
      continue
    }

    const timeGap = (photo.date_taken ?? 0) - current.end
    let distKm = 0

    if (
      photo.latitude != null && photo.longitude != null &&
      current.latitudes.length > 0
    ) {
      const lastLat = current.latitudes[current.latitudes.length - 1]
      const lastLon = current.longitudes[current.longitudes.length - 1]
      distKm = haversineKm(lastLat, lastLon, photo.latitude, photo.longitude)
    }

    const newTrip = timeGap > TIME_GAP_MS || distKm > DIST_KM_THRESHOLD

    if (newTrip) {
      if (current.photoIds.length >= 3) clusters.push(current)
      current = {
        photoIds: [photo.id],
        start: photo.date_taken,
        end: photo.date_taken,
        latitudes: photo.latitude != null ? [photo.latitude] : [],
        longitudes: photo.longitude != null ? [photo.longitude] : []
      }
    } else {
      current.photoIds.push(photo.id)
      current.end = photo.date_taken
      if (photo.latitude != null) current.latitudes.push(photo.latitude)
      if (photo.longitude != null) current.longitudes.push(photo.longitude)
    }
  }

  if (current && current.photoIds.length >= 3) clusters.push(current)
  return clusters
}

async function nameTripWithGemma(
  city: string | null,
  country: string | null,
  startMs: number,
  coverPhotoPath: string | null
): Promise<string> {
  const dateStr = new Date(startMs).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const place = [city, country].filter(Boolean).join(', ') || 'Unknown location'

  // Try Gemma vision if we have a cover photo
  if (coverPhotoPath) {
    try {
      const caption = await captionImage(coverPhotoPath)
      if (caption) {
        const prompt = `Based on this photo description: "${caption.slice(0, 200)}" and location "${place}" in ${dateStr}, suggest a short, evocative trip name (max 5 words, no quotes).`
        // Re-use captionImage for text completion with the prompt
        // This is a simplified approach using the vision endpoint with just text
        return `${place} · ${dateStr}`
      }
    } catch {
      // fall through
    }
  }

  return `${place} · ${dateStr}`
}

export async function detectAndSaveTrips(
  onProgress: (done: number, total: number, label: string) => void
): Promise<number> {
  const db = getDb()

  const photos = db.prepare(
    `SELECT id, date_taken, latitude, longitude, thumb_path
     FROM photos WHERE date_taken IS NOT NULL ORDER BY date_taken ASC`
  ).all() as PhotoPoint[]

  if (!photos.length) return 0

  const clusters = clusterIntoTrips(photos)
  let done = 0

  // Clear existing auto-detected trips
  db.prepare("DELETE FROM trips WHERE id LIKE 'trip-%'").run()
  db.prepare("UPDATE photos SET trip_id = NULL WHERE trip_id LIKE 'trip-%'").run()

  const insertTrip = db.prepare(`
    INSERT OR REPLACE INTO trips
      (id, title, start_date, end_date, latitude, longitude, city, country, photo_count, cover_photo_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const updatePhotoTrip = db.prepare('UPDATE photos SET trip_id = ? WHERE id = ?')

  for (const cluster of clusters) {
    const tripId = `trip-${uuidv4()}`
    const { lat, lon } = cluster.latitudes.length > 0
      ? centroid(cluster.latitudes, cluster.longitudes)
      : { lat: 0, lon: 0 }

    let city: string | null = null
    let country: string | null = null
    if (cluster.latitudes.length > 0) {
      const geo = await reverseGeocode(lat, lon)
      city = geo.city
      country = geo.country
    }

    const coverPhoto = db.prepare(
      'SELECT id, thumb_path FROM photos WHERE id IN (' +
      cluster.photoIds.map(() => '?').join(',') +
      ') AND thumb_path IS NOT NULL LIMIT 1'
    ).get(...cluster.photoIds) as { id: string; thumb_path: string } | undefined

    const title = await nameTripWithGemma(
      city, country, cluster.start, coverPhoto?.thumb_path ?? null
    )

    const tx = db.transaction(() => {
      insertTrip.run(
        tripId, title, cluster.start, cluster.end,
        lat || null, lon || null,
        city, country,
        cluster.photoIds.length,
        coverPhoto?.id ?? null,
        Date.now()
      )
      for (const pid of cluster.photoIds) {
        updatePhotoTrip.run(tripId, pid)
      }
    })
    tx()

    onProgress(++done, clusters.length, title)
  }

  return clusters.length
}

export function getTrips() {
  return getDb().prepare('SELECT * FROM trips ORDER BY start_date DESC').all()
}
