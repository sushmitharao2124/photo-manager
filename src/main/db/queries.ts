import Database from 'better-sqlite3'
import { app } from 'electron'
import path from 'path'
import fs from 'fs'
import { initSchema } from './schema'
import type { Photo, Album, PhotoQueryOptions, SmartAlbumRule, Source } from '../../shared/types'

let _db: Database.Database | null = null

export function getDb(): Database.Database {
  if (!_db) {
    const userDataPath = app.getPath('userData')
    if (!fs.existsSync(userDataPath)) {
      fs.mkdirSync(userDataPath, { recursive: true })
    }
    const dbPath = path.join(userDataPath, 'index.db')
    try {
      _db = new Database(dbPath)
      _db.pragma('journal_mode = WAL')
      _db.pragma('foreign_keys = ON')
      initSchema(_db)
    } catch (err) {
      console.error('Failed to initialize database:', err, 'at path:', dbPath)
      throw err
    }
  }
  return _db
}

export function upsertPhoto(photo: Omit<Photo, 'clip_embedding'>): void {
  const db = getDb()
  db.prepare(`
    INSERT INTO photos (
      id, file_path, source, source_id, file_mtime, file_size,
      width, height, date_taken, latitude, longitude,
      camera_make, camera_model, lens_model, aperture, iso,
      shutter_speed, focal_length, is_favorite, user_rating, user_flag,
      thumb_path, ai_caption, tags_json, indexed_at
    ) VALUES (
      @id, @file_path, @source, @source_id, @file_mtime, @file_size,
      @width, @height, @date_taken, @latitude, @longitude,
      @camera_make, @camera_model, @lens_model, @aperture, @iso,
      @shutter_speed, @focal_length, @is_favorite, @user_rating, @user_flag,
      @thumb_path, @ai_caption, @tags_json, @indexed_at
    ) ON CONFLICT(file_path) DO UPDATE SET
      file_mtime = excluded.file_mtime,
      file_size = excluded.file_size,
      width = excluded.width,
      height = excluded.height,
      date_taken = excluded.date_taken,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      camera_make = excluded.camera_make,
      camera_model = excluded.camera_model,
      lens_model = excluded.lens_model,
      aperture = excluded.aperture,
      iso = excluded.iso,
      shutter_speed = excluded.shutter_speed,
      focal_length = excluded.focal_length,
      thumb_path = excluded.thumb_path,
      indexed_at = excluded.indexed_at
  `).run(photo)
}

export function batchUpsertPhotos(photos: Omit<Photo, 'clip_embedding'>[]): void {
  const db = getDb()
  const insert = db.prepare(`
    INSERT INTO photos (
      id, file_path, source, source_id, file_mtime, file_size,
      width, height, date_taken, latitude, longitude,
      camera_make, camera_model, lens_model, aperture, iso,
      shutter_speed, focal_length, is_favorite, user_rating, user_flag,
      thumb_path, ai_caption, tags_json, indexed_at
    ) VALUES (
      @id, @file_path, @source, @source_id, @file_mtime, @file_size,
      @width, @height, @date_taken, @latitude, @longitude,
      @camera_make, @camera_model, @lens_model, @aperture, @iso,
      @shutter_speed, @focal_length, @is_favorite, @user_rating, @user_flag,
      @thumb_path, @ai_caption, @tags_json, @indexed_at
    ) ON CONFLICT(file_path) DO UPDATE SET
      file_mtime = excluded.file_mtime,
      file_size = excluded.file_size,
      width = excluded.width,
      height = excluded.height,
      date_taken = excluded.date_taken,
      latitude = excluded.latitude,
      longitude = excluded.longitude,
      camera_make = excluded.camera_make,
      camera_model = excluded.camera_model,
      camera_model = excluded.camera_model,
      lens_model = excluded.lens_model,
      aperture = excluded.aperture,
      iso = excluded.iso,
      shutter_speed = excluded.shutter_speed,
      focal_length = excluded.focal_length,
      thumb_path = excluded.thumb_path,
      indexed_at = excluded.indexed_at
  `)
  const tx = db.transaction((rows: Omit<Photo, 'clip_embedding'>[]) => {
    for (const r of rows) insert.run(r)
  })
  tx(photos)
}

export function getPhotoById(id: string): Photo | null {
  return (getDb().prepare('SELECT * FROM photos WHERE id = ?').get(id) as Photo) ?? null
}

export function getPhotoByPath(filePath: string): Photo | null {
  return (getDb().prepare('SELECT * FROM photos WHERE file_path = ?').get(filePath) as Photo) ?? null
}

export function queryPhotos(opts: PhotoQueryOptions): { photos: Photo[]; total: number } {
  const db = getDb()
  const conditions: string[] = []
  const params: unknown[] = []

  if (opts.albumId) {
    conditions.push('id IN (SELECT photo_id FROM album_photos WHERE album_id = ?)')
    params.push(opts.albumId)
  }
  if (opts.isFavorite) {
    conditions.push('is_favorite = 1')
  }
  if (opts.flag) {
    conditions.push('user_flag = ?')
    params.push(opts.flag)
  }
  if (opts.ratingMin !== undefined) {
    conditions.push('user_rating >= ?')
    params.push(opts.ratingMin)
  }
  if (opts.hasGPS) {
    conditions.push('latitude IS NOT NULL')
  }
  if (opts.cameraModel) {
    conditions.push('camera_model LIKE ?')
    params.push(`%${opts.cameraModel}%`)
  }
  if (opts.source) {
    conditions.push('source = ?')
    params.push(opts.source)
  }
  if (opts.sourcePath) {
    conditions.push("file_path LIKE ? || '%'")
    params.push(opts.sourcePath)
  }
  if (opts.dateFrom !== undefined) {
    conditions.push('date_taken >= ?')
    params.push(opts.dateFrom)
  }
  if (opts.dateTo !== undefined) {
    conditions.push('date_taken <= ?')
    params.push(opts.dateTo)
  }
  if (opts.search) {
    conditions.push('(ai_caption LIKE ? OR tags_json LIKE ? OR camera_model LIKE ?)')
    const term = `%${opts.search}%`
    params.push(term, term, term)
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const validSorts = ['date_taken', 'user_rating', 'file_path', 'indexed_at']
  const sortCol = validSorts.includes(opts.sortBy) ? opts.sortBy : 'date_taken'
  const sortDir = opts.sortDir === 'ASC' ? 'ASC' : 'DESC'
  const orderBy = `ORDER BY ${sortCol} ${sortDir} NULLS LAST`

  const total = (db.prepare(`SELECT COUNT(*) as c FROM photos ${where}`).get(...params) as { c: number }).c
  const photos = db.prepare(`SELECT * FROM photos ${where} ${orderBy} LIMIT ? OFFSET ?`).all(
    ...params, opts.limit, opts.offset
  ) as Photo[]

  return { photos, total }
}

export function queryPhotosByIds(ids: string[]): Photo[] {
  if (!ids.length) return []
  const db = getDb()
  const placeholders = ids.map(() => '?').join(',')
  return db.prepare(`SELECT * FROM photos WHERE id IN (${placeholders})`).all(...ids) as Photo[]
}

export function updateRating(id: string, rating: number): void {
  getDb().prepare('UPDATE photos SET user_rating = ? WHERE id = ?').run(rating, id)
}

export function updateFlag(id: string, flag: string | null): void {
  getDb().prepare('UPDATE photos SET user_flag = ? WHERE id = ?').run(flag, id)
}

export function updateFavorite(id: string, value: number): void {
  getDb().prepare('UPDATE photos SET is_favorite = ? WHERE id = ?').run(value, id)
}

export function updateThumbPath(id: string, thumbPath: string): void {
  getDb().prepare('UPDATE photos SET thumb_path = ? WHERE id = ?').run(thumbPath, id)
}

export function updateEmbedding(id: string, embedding: Float32Array, caption: string | null): void {
  const buf = Buffer.from(embedding.buffer)
  getDb().prepare('UPDATE photos SET clip_embedding = ?, ai_caption = ? WHERE id = ?').run(buf, caption, id)
}

export function getPhotosWithoutEmbeddings(limit = 100): Photo[] {
  return getDb().prepare(
    'SELECT * FROM photos WHERE clip_embedding IS NULL LIMIT ?'
  ).all(limit) as Photo[]
}

export function getPhotosWithGPS(): Photo[] {
  return getDb().prepare(
    'SELECT id, latitude, longitude, thumb_path, date_taken FROM photos WHERE latitude IS NOT NULL'
  ).all() as Photo[]
}

export function getAllEmbeddings(): { id: string; clip_embedding: Buffer }[] {
  return getDb().prepare(
    'SELECT id, clip_embedding FROM photos WHERE clip_embedding IS NOT NULL'
  ).all() as { id: string; clip_embedding: Buffer }[]
}

export function deletePhotoByPath(filePath: string): void {
  getDb().prepare('DELETE FROM photos WHERE file_path = ?').run(filePath)
}

// Albums
export function getAlbums(): Album[] {
  const db = getDb()
  return db.prepare(`
    SELECT a.*, COUNT(ap.photo_id) as photo_count
    FROM albums a
    LEFT JOIN album_photos ap ON ap.album_id = a.id
    GROUP BY a.id
    ORDER BY a.kind, a.title
  `).all() as Album[]
}

export function getSmartAlbumPhotos(albumId: string, limit: number, offset: number): { photos: Photo[]; total: number } {
  const db = getDb()
  const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(albumId) as Album | undefined
  if (!album?.rules_json) return { photos: [], total: 0 }

  const rules: SmartAlbumRule[] = JSON.parse(album.rules_json)
  const { sql, params } = buildSmartAlbumWhere(rules)
  const where = sql ? `WHERE ${sql}` : ''

  const total = (db.prepare(`SELECT COUNT(*) as c FROM photos ${where}`).get(...params) as { c: number }).c
  const photos = db.prepare(`SELECT * FROM photos ${where} ORDER BY date_taken DESC NULLS LAST LIMIT ? OFFSET ?`).all(
    ...params, limit, offset
  ) as Photo[]

  return { photos, total }
}

function buildSmartAlbumWhere(rules: SmartAlbumRule[]): { sql: string; params: unknown[] } {
  const clauses: string[] = []
  const params: unknown[] = []

  for (const rule of rules) {
    const col = rule.field
    switch (rule.op) {
      case 'eq':    clauses.push(`${col} = ?`); params.push(rule.value); break
      case 'ne':    clauses.push(`${col} != ?`); params.push(rule.value); break
      case 'gt':    clauses.push(`${col} > ?`); params.push(rule.value); break
      case 'lt':    clauses.push(`${col} < ?`); params.push(rule.value); break
      case 'gte':   clauses.push(`${col} >= ?`); params.push(rule.value); break
      case 'lte':   clauses.push(`${col} <= ?`); params.push(rule.value); break
      case 'contains': clauses.push(`${col} LIKE ?`); params.push(`%${rule.value}%`); break
      case 'is_null':  clauses.push(`${col} IS NULL`); break
      case 'not_null': clauses.push(`${col} IS NOT NULL`); break
    }
  }

  return { sql: clauses.join(' AND '), params }
}

// Sources
export function getSources(): Source[] {
  const db = getDb()
  return db.prepare(`
    SELECT s.*, COUNT(p.id) as photo_count
    FROM sources s
    LEFT JOIN photos p ON p.source = s.kind AND (s.kind != 'folder' OR p.file_path LIKE s.path || '%')
    GROUP BY s.id
  `).all() as Source[]
}

export function upsertSource(source: Omit<Source, 'photo_count'>): void {
  getDb().prepare(`
    INSERT INTO sources (id, kind, path, label, last_synced)
    VALUES (@id, @kind, @path, @label, @last_synced)
    ON CONFLICT(id) DO UPDATE SET last_synced = excluded.last_synced
  `).run(source)
}

export function deleteSource(id: string): void {
  getDb().prepare('DELETE FROM sources WHERE id = ?').run(id)
}
