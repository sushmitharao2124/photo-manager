import sharp from 'sharp'
import fs from 'fs/promises'
import path from 'path'
import { app } from 'electron'
import pLimit from 'p-limit'
import { updateThumbPath, getDb } from '../db/queries'
import { shardedThumbPath } from '../utils/paths'
import type { Photo } from '../../shared/types'

const THUMB_SIZE = 320

export function getThumbPath(photoId: string): string {
  return shardedThumbPath(app.getPath('userData'), photoId)
}

export async function generateThumbnail(photo: Photo): Promise<string | null> {
  const thumbPath = getThumbPath(photo.id)

  try {
    // Return cached thumb if exists
    await fs.access(thumbPath)
    return thumbPath
  } catch {
    // generate
  }

  try {
    await fs.mkdir(path.dirname(thumbPath), { recursive: true })
    await sharp(photo.file_path)
      .rotate()
      .resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, progressive: true })
      .toFile(thumbPath)

    updateThumbPath(photo.id, thumbPath)
    return thumbPath
  } catch {
    return null
  }
}

export async function generateThumbnailBatch(
  photos: Photo[],
  onProgress: (done: number, total: number) => void
): Promise<void> {
  const limit = pLimit(4)
  let done = 0

  const tasks = photos.map((photo) =>
    limit(async () => {
      await generateThumbnail(photo)
      onProgress(++done, photos.length)
    })
  )

  await Promise.all(tasks)
}

export async function getThumbnailCacheSize(): Promise<number> {
  const thumbDir = path.join(app.getPath('userData'), 'thumbnails')
  let total = 0

  async function walk(dir: string): Promise<void> {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true })
      for (const e of entries) {
        const full = path.join(dir, e.name)
        if (e.isDirectory()) {
          await walk(full)
        } else {
          const stat = await fs.stat(full)
          total += stat.size
        }
      }
    } catch {
      // skip unreadable
    }
  }

  await walk(thumbDir)
  return total
}

export async function clearThumbnailCache(): Promise<void> {
  const thumbDir = path.join(app.getPath('userData'), 'thumbnails')
  await fs.rm(thumbDir, { recursive: true, force: true })
  getDb().prepare('UPDATE photos SET thumb_path = NULL').run()
}
