import sharp from 'sharp'
import fs from 'fs/promises'
import path from 'path'
import pLimit from 'p-limit'
import { queryPhotosByIds, getDb } from '../db/queries'
import type { ExportOptions, Photo } from '../../shared/types'
import { format } from 'date-fns'

export async function exportPhotos(
  opts: ExportOptions,
  onProgress: (done: number, total: number) => void
): Promise<void> {
  await fs.mkdir(opts.destFolder, { recursive: true })

  let photos = queryPhotosByIds(opts.photoIds)

  // Apply AI filters
  if (opts.tripId || opts.cityFilter || opts.qualityMin || opts.excludeDuplicates) {
    photos = applyAIFilters(photos, opts)
  }
  const limit = pLimit(3)
  let done = 0

  const tasks = photos.map((photo, index) =>
    limit(async () => {
      try {
        const filename = renderTemplate(opts.filenameTemplate, photo, index + 1)
        const ext = getExt(opts.format, photo.file_path)
        const destPath = path.join(opts.destFolder, `${filename}${ext}`)

        await exportSingle(photo, destPath, opts)
      } catch (err) {
        console.error(`Failed to export ${photo.file_path}:`, err)
      } finally {
        onProgress(++done, photos.length)
      }
    })
  )

  await Promise.all(tasks)
}

async function exportSingle(photo: Photo, destPath: string, opts: ExportOptions): Promise<void> {
  if (opts.format === 'original' && !opts.stripExif && !opts.maxDimension) {
    await fs.copyFile(photo.file_path, destPath)
    return
  }

  let pipeline = sharp(photo.file_path).rotate()

  if (opts.maxDimension) {
    pipeline = pipeline.resize(opts.maxDimension, opts.maxDimension, {
      fit: 'inside',
      withoutEnlargement: true
    })
  }

  if (!opts.stripExif) {
    pipeline = pipeline.withMetadata()
  }

  switch (opts.format) {
    case 'jpeg':
    case 'original':
      pipeline = pipeline.jpeg({ quality: opts.quality, progressive: true })
      break
    case 'png':
      pipeline = pipeline.png({ compressionLevel: Math.round(9 - (opts.quality / 100) * 9) })
      break
    case 'webp':
      pipeline = pipeline.webp({ quality: opts.quality })
      break
  }

  await pipeline.toFile(destPath)
}

function renderTemplate(template: string, photo: Photo, index: number): string {
  const date = photo.date_taken ? new Date(photo.date_taken) : new Date()
  const original = path.basename(photo.file_path, path.extname(photo.file_path))

  return template
    .replace('{date}', format(date, 'yyyy-MM-dd'))
    .replace('{year}', format(date, 'yyyy'))
    .replace('{month}', format(date, 'MM'))
    .replace('{day}', format(date, 'dd'))
    .replace('{camera}', sanitize(photo.camera_model ?? 'unknown'))
    .replace('{original}', sanitize(original))
    .replace('{index}', String(index).padStart(4, '0'))
    .replace('{rating}', String(photo.user_rating))
}

function sanitize(s: string): string {
  return s.replace(/[/\\:*?"<>|]/g, '_').trim()
}

function getExt(format: ExportOptions['format'], originalPath: string): string {
  switch (format) {
    case 'jpeg': return '.jpg'
    case 'png': return '.png'
    case 'webp': return '.webp'
    case 'original': return path.extname(originalPath) || '.jpg'
  }
}

function applyAIFilters(photos: Photo[], opts: ExportOptions): Photo[] {
  let filtered = photos

  // Filter by trip
  if (opts.tripId) {
    const db = getDb()
    const tripPhotoIds = (db.prepare(
      'SELECT DISTINCT id FROM photos WHERE trip_id = ?'
    ).all(opts.tripId) as { id: string }[]).map((r) => r.id)
    filtered = filtered.filter((p) => tripPhotoIds.includes(p.id))
  }

  // Filter by city
  if (opts.cityFilter) {
    const db = getDb()
    const cityPhotos = (db.prepare(
      'SELECT DISTINCT id FROM photos WHERE city LIKE ? OR country LIKE ?'
    ).all(`%${opts.cityFilter}%`, `%${opts.cityFilter}%`) as { id: string }[]).map((r) => r.id)
    filtered = filtered.filter((p) => cityPhotos.includes(p.id))
  }

  // Filter by quality threshold
  if (opts.qualityMin && opts.qualityMin > 0) {
    filtered = filtered.filter((p) => p.quality_score == null || p.quality_score >= opts.qualityMin)
  }

  // Exclude duplicates (keep only one per group, preferring highest quality)
  if (opts.excludeDuplicates) {
    const db = getDb()
    const groups = (db.prepare(
      'SELECT duplicate_group_id, MAX(quality_score) as best_score FROM photos WHERE duplicate_group_id IS NOT NULL AND id IN (' +
      filtered.map(() => '?').join(',') +
      ') GROUP BY duplicate_group_id'
    ).all(...filtered.map((p) => p.id)) as { duplicate_group_id: string; best_score: number }[])

    const groupBestIds = new Set<string>()
    for (const group of groups) {
      const best = filtered.find((p) => p.duplicate_group_id === group.duplicate_group_id && p.quality_score === group.best_score)
      if (best) groupBestIds.add(best.id)
    }

    filtered = filtered.filter((p) => !p.duplicate_group_id || groupBestIds.has(p.id))
  }

  return filtered
}
