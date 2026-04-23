import { ipcMain, dialog, app, BrowserWindow, shell } from 'electron'
import path from 'path'
import {
  queryPhotos, queryPhotosByIds, getAlbums, updateRating, updateFlag, updateFavorite,
  getPhotosWithGPS, getAllEmbeddings, getPhotosWithoutEmbeddings, getSources, deleteSource,
  getSmartAlbumPhotos, getDb
} from '../db/queries'
import { importPhotosLibrary } from '../services/photos-importer'
import { indexFolder, watchFolder, unwatchFolder } from '../services/folder-indexer'
import { generateThumbnail, getThumbnailCacheSize, clearThumbnailCache } from '../services/thumbnail-gen'
import { exportPhotos } from '../services/exporter'
import {
  checkVllmHealth, setVllmConfig, getVllmConfig, getTextEmbedding,
  captionImage, cosineSimilarity
} from '../services/vllm-client'
import { updateEmbedding } from '../db/queries'
import { detectAndSaveTrips, getTrips } from '../services/trip-detector'
import { detectDuplicates, getDuplicateGroups } from '../services/duplicate-detector'
import { analyzeQuality } from '../services/quality-scorer'
import type { PhotoQueryOptions, ExportOptions } from '../../shared/types'

let embeddingQueueRunning = false
let embeddingQueuePaused = false

export function registerIpcHandlers(win: BrowserWindow): void {

  // ── Photos ───────────────────────────────────────────────────────────────
  ipcMain.handle('photos:query', async (_e, opts: PhotoQueryOptions) => {
    const albumId = opts.albumId
    if (albumId) {
      const album = getDb().prepare('SELECT kind FROM albums WHERE id = ?').get(albumId) as { kind: string } | undefined
      if (album?.kind === 'smart') return getSmartAlbumPhotos(albumId, opts.limit, opts.offset)
    }
    return queryPhotos(opts)
  })

  ipcMain.handle('photos:byIds', async (_e, ids: string[]) => queryPhotosByIds(ids))

  ipcMain.handle('photos:thumbnail', async (_e, photoId: string) => {
    const photo = getDb().prepare('SELECT * FROM photos WHERE id = ?').get(photoId) as Parameters<typeof generateThumbnail>[0]
    if (!photo) return null
    return generateThumbnail(photo)
  })

  ipcMain.handle('photos:updateRating', async (_e, id: string, rating: number) => {
    updateRating(id, rating)
  })

  ipcMain.handle('photos:updateFlag', async (_e, id: string, flag: string | null) => {
    updateFlag(id, flag)
  })

  ipcMain.handle('photos:updateFavorite', async (_e, id: string, value: number) => {
    updateFavorite(id, value)
  })

  ipcMain.handle('photos:gps', async () => getPhotosWithGPS())

  // ── Sources ───────────────────────────────────────────────────────────────
  ipcMain.handle('sources:get', async () => getSources())

  ipcMain.handle('sources:importPhotosLibrary', async () => {
    try {
      const result = await importPhotosLibrary((processed, total, file) => {
        win.webContents.send('index:progress', { phase: 'metadata', processed, total, currentFile: file })
      })
      return result
    } catch (err) {
      const errorMsg = String(err)
      console.error('Error importing Mac Photos:', errorMsg)
      throw new Error(errorMsg)
    }
  })

  ipcMain.handle('sources:addFolder', async () => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      message: 'Select a folder to index'
    })
    if (result.canceled || !result.filePaths[0]) return null

    const folderPath = result.filePaths[0]

    setImmediate(async () => {
      const count = await indexFolder(folderPath, (processed, total, file) => {
        win.webContents.send('index:progress', { phase: 'metadata', processed, total, currentFile: file })
      })
      win.webContents.send('index:complete', { folderPath, count })

      watchFolder(
        folderPath,
        async (newFile) => {
          await indexFolder(newFile, () => {})
          win.webContents.send('index:fileAdded', newFile)
        },
        (removedFile) => win.webContents.send('index:fileRemoved', removedFile)
      )
    })

    return folderPath
  })

  ipcMain.handle('sources:remove', async (_e, id: string) => {
    unwatchFolder(id.replace('folder:', ''))
    deleteSource(id)
  })

  // ── Albums ────────────────────────────────────────────────────────────────
  ipcMain.handle('albums:get', async () => getAlbums())
  ipcMain.handle('trips:get', async () =>
    getDb().prepare('SELECT * FROM trips ORDER BY start_date DESC').all()
  )

  ipcMain.handle('albums:create', async (_e, album: { title: string; rules_json: string | null }) => {
    const { v4: uuidv4 } = await import('uuid')
    const id = uuidv4()
    const kind = album.rules_json ? 'smart' : 'regular'
    getDb().prepare(
      'INSERT INTO albums (id, title, kind, source, rules_json, created_at) VALUES (?, ?, ?, NULL, ?, ?)'
    ).run(id, album.title, kind, album.rules_json, Date.now())
    return id
  })

  ipcMain.handle('albums:delete', async (_e, id: string) => {
    if (id.startsWith('builtin-')) return  // protect built-ins
    getDb().prepare('DELETE FROM albums WHERE id = ?').run(id)
    getDb().prepare('DELETE FROM album_photos WHERE album_id = ?').run(id)
  })

  ipcMain.handle('albums:addPhotos', async (_e, albumId: string, photoIds: string[]) => {
    const stmt = getDb().prepare('INSERT OR IGNORE INTO album_photos (album_id, photo_id) VALUES (?, ?)')
    const tx = getDb().transaction(() => {
      for (const pid of photoIds) stmt.run(albumId, pid)
    })
    tx()
  })

  // ── Export ────────────────────────────────────────────────────────────────
  ipcMain.handle('export:chooseFolder', async () => {
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
      message: 'Choose export destination'
    })
    return result.canceled ? null : result.filePaths[0]
  })

  ipcMain.handle('export:start', async (_e, opts: ExportOptions) => {
    await exportPhotos(opts, (done, total) => {
      win.webContents.send('export:progress', { done, total })
    })
    return { success: true }
  })

  // ── AI / vLLM ─────────────────────────────────────────────────────────────
  ipcMain.handle('vllm:status', async () => checkVllmHealth())

  ipcMain.handle('vllm:setConfig', async (_e, cfg: { baseUrl?: string; embeddingModel?: string; visionModel?: string }) => {
    setVllmConfig(cfg)
    return getVllmConfig()
  })

  ipcMain.handle('vllm:getConfig', async () => getVllmConfig())

  ipcMain.handle('search:semantic', async (_e, query: string, topK: number) => {
    const queryEmbedding = await getTextEmbedding(query)
    if (!queryEmbedding) return { ids: [], error: 'vLLM unavailable' }

    const rows = getAllEmbeddings()
    if (!rows.length) return { ids: [], error: null }

    const scored = rows.map((row) => {
      const vec = new Float32Array(row.clip_embedding.buffer, row.clip_embedding.byteOffset, row.clip_embedding.byteLength / 4)
      return { id: row.id, score: cosineSimilarity(queryEmbedding, vec) }
    })

    const topIds = scored
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map((r) => r.id)

    return { ids: topIds, error: null }
  })

  ipcMain.handle('search:textCaption', async (_e, query: string, limit: number, offset: number) => {
    const term = `%${query}%`
    const photos = getDb().prepare(
      `SELECT * FROM photos WHERE ai_caption LIKE ? OR tags_json LIKE ? ORDER BY date_taken DESC NULLS LAST LIMIT ? OFFSET ?`
    ).all(term, term, limit, offset)
    const total = (getDb().prepare(
      `SELECT COUNT(*) as c FROM photos WHERE ai_caption LIKE ? OR tags_json LIKE ?`
    ).get(term, term) as { c: number }).c
    return { photos, total }
  })

  ipcMain.handle('embeddings:startQueue', async () => {
    if (embeddingQueueRunning) return
    runEmbeddingQueue(win)
  })

  ipcMain.handle('embeddings:pause', async () => {
    embeddingQueuePaused = true
  })

  ipcMain.handle('embeddings:resume', async () => {
    embeddingQueuePaused = false
  })

  // ── System ────────────────────────────────────────────────────────────────
  ipcMain.handle('system:openPreferences', async (_e, pane: string) => {
    if (pane === 'full-disk-access') {
      await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles')
    }
  })

  // ── Settings ──────────────────────────────────────────────────────────────
  ipcMain.handle('settings:getCacheSize', async () => getThumbnailCacheSize())
  ipcMain.handle('settings:clearCache', async () => clearThumbnailCache())

  ipcMain.handle('settings:getDbSize', async () => {
    const { statSync } = await import('fs')
    try {
      return statSync(path.join(app.getPath('userData'), 'index.db')).size
    } catch {
      return 0
    }
  })

  // ── AI Analysis ───────────────────────────────────────────────────────────
  ipcMain.handle('ai:detectTrips', async () => {
    await detectAndSaveTrips((done, total, label) => {
      win.webContents.send('ai:tripProgress', { done, total, label })
    })
    const trips = getTrips()
    win.webContents.send('ai:tripComplete', { tripCount: trips.length })
    return trips
  })

  ipcMain.handle('ai:detectDuplicates', async () => {
    const groups = await detectDuplicates((done, total) => {
      win.webContents.send('ai:dupProgress', { done, total })
    })
    win.webContents.send('ai:dupComplete', { groupCount: groups.length })
    return groups
  })

  ipcMain.handle('ai:analyzeQuality', async () => {
    const result = await analyzeQuality((done, total) => {
      win.webContents.send('ai:qualityProgress', { done, total })
    })
    win.webContents.send('ai:qualityComplete', result)
    return result
  })

  ipcMain.handle('ai:getDuplicateGroups', async () => getDuplicateGroups())

  ipcMain.handle('ai:startFullIndex', async () => {
    try {
      win.webContents.send('ai:indexStart', { phase: 'trips' })
      const trips = await (async () => {
        const t: any[] = []
        await detectAndSaveTrips((done, total, label) => {
          win.webContents.send('ai:tripProgress', { done, total, label })
          if (done === total) t.push({ success: true })
        })
        return t
      })()

      win.webContents.send('ai:indexStart', { phase: 'duplicates' })
      const dups = await (async () => {
        const d: any[] = []
        const groups = await detectDuplicates((done, total) => {
          win.webContents.send('ai:dupProgress', { done, total })
          if (done === total) d.push({ success: true })
        })
        return groups
      })()

      win.webContents.send('ai:indexStart', { phase: 'quality' })
      const quality = await analyzeQuality((done, total) => {
        win.webContents.send('ai:qualityProgress', { done, total })
      })

      win.webContents.send('ai:indexComplete', { tripCount: trips.length, dupCount: dups.length, qualityAnalyzed: quality.analyzed })
      return { tripCount: trips.length, dupCount: dups.length, qualityAnalyzed: quality.analyzed }
    } catch (err) {
      win.webContents.send('ai:indexError', { error: String(err) })
      throw err
    }
  })
}

async function runEmbeddingQueue(win: BrowserWindow): Promise<void> {
  embeddingQueueRunning = true
  const BATCH = 10

  while (true) {
    if (embeddingQueuePaused) {
      await delay(2000)
      continue
    }

    const photos = getPhotosWithoutEmbeddings(BATCH)
    if (!photos.length) break

    for (const photo of photos) {
      if (embeddingQueuePaused) break
      try {
        const [caption] = await Promise.all([captionImage(photo.file_path)])
        const embedding = await getTextEmbedding(caption ?? photo.file_path)
        if (embedding) {
          updateEmbedding(photo.id, embedding, caption)
          win.webContents.send('embeddings:progress', { photoId: photo.id, caption })
        }
      } catch {
        // skip this photo
      }
    }
  }

  embeddingQueueRunning = false
  win.webContents.send('embeddings:complete')
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
