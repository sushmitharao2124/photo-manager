import fg from 'fast-glob'
import chokidar from 'chokidar'
import pLimit from 'p-limit'
import exifr from 'exifr'
import fs from 'fs/promises'
import path from 'path'
import { v4 as uuidv4 } from 'uuid'
import { batchUpsertPhotos, deletePhotoByPath, getPhotoByPath, getDb } from '../db/queries'
import type { Photo } from '../../shared/types'

const IMAGE_GLOBS = [
  '**/*.jpg', '**/*.jpeg', '**/*.png', '**/*.heic', '**/*.heif',
  '**/*.tiff', '**/*.tif', '**/*.raw', '**/*.cr2', '**/*.cr3',
  '**/*.nef', '**/*.arw', '**/*.dng', '**/*.webp', '**/*.avif'
]

const watchers = new Map<string, ReturnType<typeof chokidar.watch>>()

export async function indexFolder(
  folderPath: string,
  onProgress: (processed: number, total: number, file: string) => void
): Promise<number> {
  const files = await fg(IMAGE_GLOBS, {
    cwd: folderPath,
    absolute: true,
    caseSensitiveMatch: false,
    suppressErrors: true,
    followSymbolicLinks: false
  })

  const total = files.length
  const limit = pLimit(4)
  let processed = 0
  const BATCH_SIZE = 100
  let batch: Omit<Photo, 'clip_embedding'>[] = []

  const flush = () => {
    if (batch.length) {
      batchUpsertPhotos(batch)
      batch = []
    }
  }

  const tasks = files.map((filePath) =>
    limit(async () => {
      try {
        const stat = await fs.stat(filePath)
        const existing = getPhotoByPath(filePath)

        // Skip unchanged files
        if (existing && existing.file_mtime === Math.floor(stat.mtimeMs) && existing.file_size === stat.size) {
          onProgress(++processed, total, path.basename(filePath))
          return
        }

        const exif = await exifr.parse(filePath, {
          tiff: true,
          gps: true,
          exif: true,
          iptc: false,
          xmp: false,
          pick: ['Make', 'Model', 'LensModel', 'DateTimeOriginal', 'CreateDate',
                 'FNumber', 'ISO', 'ExposureTime', 'FocalLength',
                 'GPSLatitude', 'GPSLongitude', 'ImageWidth', 'ImageHeight']
        }).catch(() => null)

        const photo = buildPhotoRecord(filePath, stat, exif, existing?.id)
        batch.push(photo)

        if (batch.length >= BATCH_SIZE) flush()

        onProgress(++processed, total, path.basename(filePath))
      } catch {
        onProgress(++processed, total, path.basename(filePath))
      }
    })
  )

  await Promise.all(tasks)
  flush()

  upsertFolderSource(folderPath)
  return total
}

function buildPhotoRecord(
  filePath: string,
  stat: Awaited<ReturnType<typeof fs.stat>>,
  exif: Record<string, unknown> | null,
  existingId?: string
): Omit<Photo, 'clip_embedding'> {
  const dateRaw = exif?.DateTimeOriginal ?? exif?.CreateDate
  let dateTaken: number | null = null
  if (dateRaw instanceof Date) dateTaken = dateRaw.getTime()
  else if (typeof dateRaw === 'string') dateTaken = new Date(dateRaw).getTime() || null

  return {
    id: existingId ?? uuidv4(),
    file_path: filePath,
    source: 'folder',
    source_id: null,
    file_mtime: Math.floor(stat.mtimeMs),
    file_size: stat.size,
    width: (exif?.ImageWidth as number | null) ?? null,
    height: (exif?.ImageHeight as number | null) ?? null,
    date_taken: dateTaken,
    latitude: (exif?.GPSLatitude as number | null) ?? null,
    longitude: (exif?.GPSLongitude as number | null) ?? null,
    camera_make: (exif?.Make as string | null) ?? null,
    camera_model: (exif?.Model as string | null) ?? null,
    lens_model: (exif?.LensModel as string | null) ?? null,
    aperture: (exif?.FNumber as number | null) ?? null,
    iso: (exif?.ISO as number | null) ?? null,
    shutter_speed: (exif?.ExposureTime as number | null) ?? null,
    focal_length: (exif?.FocalLength as number | null) ?? null,
    is_favorite: 0,
    user_rating: 0,
    user_flag: null,
    thumb_path: null,
    ai_caption: null,
    tags_json: null,
    indexed_at: Date.now()
  }
}

export function watchFolder(
  folderPath: string,
  onAdd: (filePath: string) => void,
  onRemove: (filePath: string) => void
): void {
  if (watchers.has(folderPath)) return

  const watcher = chokidar.watch(folderPath, {
    ignored: /(^|[/\\])\../,
    persistent: true,
    ignoreInitial: true,
    awaitWriteFinish: { stabilityThreshold: 2000, pollInterval: 100 }
  })

  watcher
    .on('add', (filePath) => {
      if (isImageFile(filePath)) onAdd(filePath)
    })
    .on('change', (filePath) => {
      if (isImageFile(filePath)) onAdd(filePath)
    })
    .on('unlink', (filePath) => {
      if (isImageFile(filePath)) {
        deletePhotoByPath(filePath)
        onRemove(filePath)
      }
    })

  watchers.set(folderPath, watcher)
}

export function unwatchFolder(folderPath: string): void {
  const watcher = watchers.get(folderPath)
  if (watcher) {
    watcher.close()
    watchers.delete(folderPath)
  }
}

function isImageFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase().slice(1)
  return ['jpg', 'jpeg', 'png', 'heic', 'heif', 'tiff', 'tif', 'raw',
          'cr2', 'cr3', 'nef', 'arw', 'dng', 'webp', 'avif'].includes(ext)
}

function upsertFolderSource(folderPath: string): void {
  const id = `folder:${folderPath}`
  getDb().prepare(`
    INSERT INTO sources (id, kind, path, label, last_synced)
    VALUES (?, 'folder', ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET last_synced = excluded.last_synced
  `).run(id, folderPath, path.basename(folderPath), Date.now())
}
