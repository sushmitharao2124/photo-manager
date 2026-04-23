import express from 'express'
import path from 'path'
import fs from 'fs'
import os from 'os'
import { createServer, Server } from 'http'
import {
  queryPhotos, queryPhotosByIds, getAlbums, updateRating, updateFlag,
  updateFavorite, getPhotosWithGPS, getSources, getDb
} from '../db/queries'
import { importPhotosLibrary } from '../services/photos-importer'
import { indexFolder } from '../services/folder-indexer'
import { generateThumbnail } from '../services/thumbnail-gen'
import { exportPhotos } from '../services/exporter'
import {
  checkVllmHealth, getTextEmbedding, cosineSimilarity
} from '../services/vllm-client'
import { getAllEmbeddings } from '../db/queries'
import type { PhotoQueryOptions, ExportOptions } from '../../shared/types'

let httpServer: Server | null = null
let currentPort = 0

export function startApiServer(rendererDistPath: string, port = 9876): number {
  const app = express()
  app.use(express.json({ limit: '10mb' }))

  // CORS for remote access
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
    next()
  })

  // ── Photos ──────────────────────────────────────────────────────────────
  app.post('/api/photos/query', (req, res) => {
    try {
      const result = queryPhotos(req.body as PhotoQueryOptions)
      res.json(result)
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.post('/api/photos/byIds', (req, res) => {
    try {
      res.json(queryPhotosByIds(req.body.ids))
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.get('/api/photos/gps', (_req, res) => {
    try { res.json(getPhotosWithGPS()) }
    catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.post('/api/photos/:id/rating', (req, res) => {
    updateRating(req.params.id, req.body.rating)
    res.json({ ok: true })
  })

  app.post('/api/photos/:id/flag', (req, res) => {
    updateFlag(req.params.id, req.body.flag)
    res.json({ ok: true })
  })

  app.post('/api/photos/:id/favorite', (req, res) => {
    updateFavorite(req.params.id, req.body.value)
    res.json({ ok: true })
  })

  // Serve photo file (thumbnail or full)
  app.get('/api/file', async (req, res) => {
    const filePath = decodeURIComponent(req.query.path as string)
    if (!filePath || !fs.existsSync(filePath)) {
      res.status(404).send('Not found')
      return
    }
    res.sendFile(filePath)
  })

  // Serve thumbnail (generate on demand)
  app.get('/api/thumb/:id', async (req, res) => {
    try {
      const photo = getDb().prepare('SELECT * FROM photos WHERE id = ?').get(req.params.id) as Parameters<typeof generateThumbnail>[0]
      if (!photo) { res.status(404).send('Not found'); return }
      const thumbPath = await generateThumbnail(photo)
      if (!thumbPath) { res.status(500).send('Failed'); return }
      res.sendFile(thumbPath)
    } catch (e) { res.status(500).send(String(e)) }
  })

  // ── Sources ──────────────────────────────────────────────────────────────
  app.get('/api/sources', (_req, res) => {
    try { res.json(getSources()) }
    catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.post('/api/sources/photos-library', async (req, res) => {
    try {
      const result = importPhotosLibrary(() => {})
      res.json(result)
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.post('/api/sources/folder', async (req, res) => {
    try {
      const { folderPath } = req.body
      const count = await indexFolder(folderPath, () => {})
      res.json({ count, folderPath })
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  // ── Albums ────────────────────────────────────────────────────────────────
  app.get('/api/albums', (_req, res) => {
    try { res.json(getAlbums()) }
    catch (e) { res.status(500).json({ error: String(e) }) }
  })

  // ── AI / Search ───────────────────────────────────────────────────────────
  app.get('/api/vllm/status', async (_req, res) => {
    res.json(await checkVllmHealth())
  })

  app.post('/api/search/semantic', async (req, res) => {
    try {
      const { query, topK = 100 } = req.body
      const qEmbed = await getTextEmbedding(query)
      if (!qEmbed) { res.json({ ids: [], error: 'vLLM unavailable' }); return }
      const rows = getAllEmbeddings()
      const scored = rows.map((r) => {
        const vec = new Float32Array(r.clip_embedding.buffer, r.clip_embedding.byteOffset, r.clip_embedding.byteLength / 4)
        return { id: r.id, score: cosineSimilarity(qEmbed, vec) }
      })
      const ids = scored.sort((a, b) => b.score - a.score).slice(0, topK).map((x) => x.id)
      res.json({ ids, error: null })
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  app.post('/api/search/text', (req, res) => {
    try {
      const { query, limit = 200, offset = 0 } = req.body
      const term = `%${query}%`
      const photos = getDb().prepare(
        `SELECT * FROM photos WHERE ai_caption LIKE ? OR tags_json LIKE ? ORDER BY date_taken DESC LIMIT ? OFFSET ?`
      ).all(term, term, limit, offset)
      const total = (getDb().prepare(
        `SELECT COUNT(*) as c FROM photos WHERE ai_caption LIKE ? OR tags_json LIKE ?`
      ).get(term, term) as { c: number }).c
      res.json({ photos, total })
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  // ── Trips ─────────────────────────────────────────────────────────────────
  app.get('/api/trips', (_req, res) => {
    try {
      res.json(getDb().prepare('SELECT * FROM trips ORDER BY start_date DESC').all())
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  // ── Export ────────────────────────────────────────────────────────────────
  app.post('/api/export', async (req, res) => {
    try {
      await exportPhotos(req.body as ExportOptions, () => {})
      res.json({ success: true })
    } catch (e) { res.status(500).json({ error: String(e) }) }
  })

  // ── Serve renderer UI ─────────────────────────────────────────────────────
  if (fs.existsSync(rendererDistPath)) {
    app.use(express.static(rendererDistPath))
    app.use((_req, res) => {
      res.sendFile(path.join(rendererDistPath, 'index.html'))
    })
  }

  httpServer = createServer(app)
  httpServer.listen(port, '0.0.0.0', () => {
    currentPort = port
    console.log(`[PhotoManager] Remote access: http://${getLocalIP()}:${port}`)
  })

  return port
}

export function stopApiServer(): void {
  httpServer?.close()
  httpServer = null
}

export function getLocalIP(): string {
  const ifaces = os.networkInterfaces()
  for (const name of Object.keys(ifaces)) {
    for (const iface of ifaces[name] ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) return iface.address
    }
  }
  return 'localhost'
}

export function getServerPort(): number {
  return currentPort
}
