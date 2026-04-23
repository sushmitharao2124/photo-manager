import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { v4 as uuidv4 } from 'uuid'
import { detectPhotosLibraryPath, getPhotosDbPath, getOriginalFilePath } from '../utils/paths'
import { batchUpsertPhotos, getAlbums, getDb } from '../db/queries'
import type { Photo, Album } from '../../shared/types'

const APPLE_EPOCH_OFFSET = 978307200

interface RawAsset {
  Z_PK: number
  ZUUID: string
  ZDIRECTORY: string
  ZFILENAME: string
  ZDATECREATED: number | null
  ZLATITUDE: number | null
  ZLONGITUDE: number | null
  ZFAVORITE: number
  ZWIDTH: number | null
  ZHEIGHT: number | null
  ZCAMERAMAKE: string | null
  ZCAMERAMODEL: string | null
  ZLENSMODEL: string | null
  ZISO: number | null
  ZAPERTURE: number | null
  ZEXPOSURETIMESECONDS: number | null
  ZFOCALLENGTH: number | null
}

interface RawAlbum {
  ZUUID: string
  ZTITLE: string | null
  ZKIND: number
}

function openPhotosDb(libraryPath: string): { db: Database.Database; tmpPath: string | null } {
  const dbPath = getPhotosDbPath(libraryPath)
  if (!fs.existsSync(dbPath)) {
    throw new Error(`Photos.sqlite not found at: ${dbPath}. Is Photos.app installed?`)
  }

  // Try to copy to /tmp first — bypasses WAL locks and TCC issues when FDA is granted
  const tmpPath = path.join(os.tmpdir(), `photos-${Date.now()}.sqlite`)
  try {
    fs.copyFileSync(dbPath, tmpPath)
    // Also copy WAL/SHM if they exist (needed for consistent read)
    for (const ext of ['-wal', '-shm']) {
      const src = dbPath + ext
      if (fs.existsSync(src)) fs.copyFileSync(src, tmpPath + ext)
    }
  } catch (copyErr) {
    // Copy failed — macOS TCC is blocking access
    try { fs.unlinkSync(tmpPath) } catch {}
    throw new Error(
      `Cannot read Photos library. macOS blocked access.\n\n` +
      `Fix: System Preferences → Privacy & Security → Full Disk Access\n` +
      `Click + and add:\n` +
      `${path.join(__dirname, '../../../node_modules/electron/dist/Electron.app')}\n\n` +
      `Then quit and reopen this app.`
    )
  }

  try {
    const db = new Database(tmpPath, { readonly: true, fileMustExist: true })
    db.pragma('query_only = ON')
    return { db, tmpPath }
  } catch (err) {
    try { fs.unlinkSync(tmpPath) } catch {}
    throw new Error(`Cannot open Photos database copy: ${String(err)}`)
  }
}

function findAlbumAssetsTable(db: Database.Database): string {
  const row = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'Z_%ASSETS'`)
    .get() as { name: string } | undefined
  if (!row) throw new Error('Cannot find album-assets join table in Photos.sqlite')
  return row.name
}

function appleToUnixMs(appleTs: number): number {
  return (appleTs + APPLE_EPOCH_OFFSET) * 1000
}

export function importPhotosLibrary(
  onProgress: (processed: number, total: number, file: string) => void
): { photoCount: number; albumCount: number; libraryPath: string } {
  const libraryPath = detectPhotosLibraryPath()
  const { db: photosDb, tmpPath } = openPhotosDb(libraryPath)

  try {
    const assetsTable = findAlbumAssetsTable(photosDb)

    const assets = photosDb.prepare(`
      SELECT
        a.Z_PK,
        a.ZUUID,
        a.ZDIRECTORY,
        a.ZFILENAME,
        a.ZDATECREATED,
        a.ZLATITUDE,
        a.ZLONGITUDE,
        a.ZFAVORITE,
        a.ZWIDTH,
        a.ZHEIGHT,
        x.ZCAMERAMAKE,
        x.ZCAMERAMODEL,
        x.ZLENSMODEL,
        x.ZISO,
        x.ZAPERTURE,
        x.ZEXPOSURETIMESECONDS,
        x.ZFOCALLENGTH
      FROM ZGENERICASSET a
      LEFT JOIN ZADDITIONALASSETATTRIBUTES x ON x.ZASSET = a.Z_PK
      WHERE a.ZTRASHEDSTATE = 0
        AND a.ZKIND = 0
        AND EXISTS (
          SELECT 1 FROM ZGENERICASSETRESOURCE r
          WHERE r.ZASSET = a.Z_PK AND r.ZLOCALAVAILABILITY != 0
        )
    `).all() as RawAsset[]

    const total = assets.length
    const BATCH = 200
    let processed = 0

    for (let i = 0; i < assets.length; i += BATCH) {
      const chunk = assets.slice(i, i + BATCH)
      const photos: Omit<Photo, 'clip_embedding'>[] = chunk.map((a) => {
        const filePath = getOriginalFilePath(libraryPath, a.ZDIRECTORY ?? '', a.ZFILENAME ?? '')
        return {
          id: a.ZUUID,
          file_path: filePath,
          source: 'photos-library',
          source_id: a.ZUUID,
          file_mtime: 0,
          file_size: 0,
          width: a.ZWIDTH,
          height: a.ZHEIGHT,
          date_taken: a.ZDATECREATED != null ? appleToUnixMs(a.ZDATECREATED) : null,
          latitude: a.ZLATITUDE,
          longitude: a.ZLONGITUDE,
          camera_make: a.ZCAMERAMAKE,
          camera_model: a.ZCAMERAMODEL,
          lens_model: a.ZLENSMODEL,
          aperture: a.ZAPERTURE,
          iso: a.ZISO,
          shutter_speed: a.ZEXPOSURETIMESECONDS,
          focal_length: a.ZFOCALLENGTH,
          is_favorite: a.ZFAVORITE ?? 0,
          user_rating: 0,
          user_flag: null,
          thumb_path: null,
          ai_caption: null,
          tags_json: null,
          indexed_at: Date.now()
        }
      })

      batchUpsertPhotos(photos)
      processed += chunk.length
      onProgress(processed, total, chunk[chunk.length - 1].ZFILENAME ?? '')
    }

    // Import albums
    const rawAlbums = photosDb.prepare(`
      SELECT ZUUID, ZTITLE, ZKIND
      FROM ZGENERICALBUM
      WHERE ZTITLE IS NOT NULL AND ZKIND IN (1, 2)
    `).all() as RawAlbum[]

    const appDb = getDb()
    const insertAlbum = appDb.prepare(`
      INSERT OR IGNORE INTO albums (id, title, kind, source, source_id, rules_json, created_at)
      VALUES (?, ?, 'import', 'photos-library', ?, NULL, ?)
    `)
    const insertAP = appDb.prepare(`
      INSERT OR IGNORE INTO album_photos (album_id, photo_id) VALUES (?, ?)
    `)

    const albumTx = appDb.transaction(() => {
      for (const al of rawAlbums) {
        if (!al.ZUUID || !al.ZTITLE) continue
        insertAlbum.run(al.ZUUID, al.ZTITLE, al.ZUUID, Date.now())

        // Link assets to album
        const links = photosDb.prepare(`
          SELECT ga.ZUUID as photo_uuid
          FROM ${assetsTable} jt
          JOIN ZGENERICASSET ga ON ga.Z_PK = jt.ZASSET
          WHERE jt.ZGENERICALBUM = (
            SELECT Z_PK FROM ZGENERICALBUM WHERE ZUUID = ?
          )
        `).all(al.ZUUID) as { photo_uuid: string }[]

        for (const lnk of links) {
          if (lnk.photo_uuid) insertAP.run(al.ZUUID, lnk.photo_uuid)
        }
      }
    })
    albumTx()

    upsertSource({
      id: 'photos-library',
      kind: 'photos-library',
      path: libraryPath,
      label: 'Photos Library',
      last_synced: Date.now()
    })

    return { photoCount: total, albumCount: rawAlbums.length, libraryPath }
  } finally {
    photosDb.close()
    // Clean up temp copy
    if (tmpPath) {
      try { fs.unlinkSync(tmpPath) } catch {}
      try { fs.unlinkSync(tmpPath + '-wal') } catch {}
      try { fs.unlinkSync(tmpPath + '-shm') } catch {}
    }
  }
}

function upsertSource(source: { id: string; kind: string; path: string; label: string; last_synced: number }): void {
  getDb().prepare(`
    INSERT INTO sources (id, kind, path, label, last_synced)
    VALUES (@id, @kind, @path, @label, @last_synced)
    ON CONFLICT(id) DO UPDATE SET last_synced = excluded.last_synced
  `).run(source)
}
