/**
 * Unified API bridge — uses Electron IPC when running inside Electron,
 * falls back to HTTP REST when opened in a plain browser (remote access).
 */
import type {
  Photo, Album, Source, PhotoQueryOptions, ExportOptions, VllmStatus
} from '../../../shared/types'

const IS_ELECTRON = typeof window !== 'undefined' && !!window.photoAPI

// In browser mode, point at the Express server
const API_BASE = IS_ELECTRON ? '' : (
  window.location.hostname === 'localhost'
    ? `http://localhost:9876`
    : `http://${window.location.hostname}:9876`
)

async function post<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined
  })
  return r.json()
}

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${API_BASE}${path}`)
  return r.json()
}

const HTTP_API = IS_ELECTRON ? 'http://localhost:9876' : API_BASE

// Convert file path → image URL (works in both modes)
export function photoUrl(filePath: string): string {
  return `${HTTP_API}/api/file?path=${encodeURIComponent(filePath)}`
}

export function thumbUrl(photoId: string, _thumbPath: string | null): string {
  return `${HTTP_API}/api/thumb/${photoId}`
}

// ── API surface (matches window.photoAPI) ─────────────────────────────────

export const api = {
  queryPhotos: (opts: PhotoQueryOptions) =>
    IS_ELECTRON
      ? window.photoAPI.queryPhotos(opts)
      : post<{ photos: Photo[]; total: number }>('/api/photos/query', opts),

  getPhotosByIds: (ids: string[]) =>
    IS_ELECTRON
      ? window.photoAPI.getPhotosByIds(ids)
      : post<Photo[]>('/api/photos/byIds', { ids }),

  getThumbnail: (id: string) =>
    IS_ELECTRON ? window.photoAPI.getThumbnail(id) : Promise.resolve(null),

  updateRating: (id: string, rating: number) =>
    IS_ELECTRON
      ? window.photoAPI.updateRating(id, rating)
      : post(`/api/photos/${id}/rating`, { rating }),

  updateFlag: (id: string, flag: string | null) =>
    IS_ELECTRON
      ? window.photoAPI.updateFlag(id, flag)
      : post(`/api/photos/${id}/flag`, { flag }),

  updateFavorite: (id: string, value: number) =>
    IS_ELECTRON
      ? window.photoAPI.updateFavorite(id, value)
      : post(`/api/photos/${id}/favorite`, { value }),

  getPhotosWithGPS: () =>
    IS_ELECTRON
      ? window.photoAPI.getPhotosWithGPS()
      : get<Photo[]>('/api/photos/gps'),

  getSources: () =>
    IS_ELECTRON
      ? window.photoAPI.getSources()
      : get<Source[]>('/api/sources'),

  importPhotosLibrary: () =>
    IS_ELECTRON
      ? window.photoAPI.importPhotosLibrary()
      : post('/api/sources/photos-library'),

  addFolder: () =>
    IS_ELECTRON
      ? window.photoAPI.addFolder()
      : Promise.resolve(null), // needs native dialog in Electron

  removeSource: (id: string) =>
    IS_ELECTRON
      ? window.photoAPI.removeSource(id)
      : post(`/api/sources/${id}/remove`),

  getAlbums: () =>
    IS_ELECTRON
      ? window.photoAPI.getAlbums()
      : get<Album[]>('/api/albums'),

  createAlbum: (album: { title: string; rules_json: string | null }) =>
    IS_ELECTRON
      ? window.photoAPI.createAlbum(album)
      : post<string>('/api/albums', album),

  deleteAlbum: (id: string) =>
    IS_ELECTRON
      ? window.photoAPI.deleteAlbum(id)
      : post(`/api/albums/${id}/delete`),

  addPhotosToAlbum: (albumId: string, photoIds: string[]) =>
    IS_ELECTRON
      ? window.photoAPI.addPhotosToAlbum(albumId, photoIds)
      : post('/api/albums/photos', { albumId, photoIds }),

  chooseExportFolder: () =>
    IS_ELECTRON ? window.photoAPI.chooseExportFolder() : Promise.resolve(null),

  exportPhotos: (opts: ExportOptions) =>
    IS_ELECTRON
      ? window.photoAPI.exportPhotos(opts)
      : post('/api/export', opts),

  getVllmStatus: () =>
    IS_ELECTRON
      ? window.photoAPI.getVllmStatus()
      : get<{ connected: boolean; models: string[]; error: string | null }>('/api/vllm/status'),

  setVllmConfig: (cfg: { baseUrl?: string; embeddingModel?: string; visionModel?: string }) =>
    IS_ELECTRON
      ? window.photoAPI.setVllmConfig(cfg)
      : post('/api/vllm/config', cfg),

  getVllmConfig: () =>
    IS_ELECTRON
      ? window.photoAPI.getVllmConfig()
      : get<{ baseUrl: string; embeddingModel: string; visionModel: string }>('/api/vllm/config'),

  semanticSearch: (query: string, topK: number) =>
    IS_ELECTRON
      ? window.photoAPI.semanticSearch(query, topK)
      : post<{ ids: string[]; error: string | null }>('/api/search/semantic', { query, topK }),

  textSearch: (query: string, limit: number, offset: number) =>
    IS_ELECTRON
      ? window.photoAPI.textSearch(query, limit, offset)
      : post<{ photos: Photo[]; total: number }>('/api/search/text', { query, limit, offset }),

  startEmbeddingQueue: () =>
    IS_ELECTRON ? window.photoAPI.startEmbeddingQueue() : Promise.resolve(),

  pauseEmbeddingQueue: () =>
    IS_ELECTRON ? window.photoAPI.pauseEmbeddingQueue() : Promise.resolve(),

  resumeEmbeddingQueue: () =>
    IS_ELECTRON ? window.photoAPI.resumeEmbeddingQueue() : Promise.resolve(),

  getCacheSize: () =>
    IS_ELECTRON ? window.photoAPI.getCacheSize() : Promise.resolve(0),

  clearCache: () =>
    IS_ELECTRON ? window.photoAPI.clearCache() : Promise.resolve(),

  getDbSize: () =>
    IS_ELECTRON ? window.photoAPI.getDbSize() : Promise.resolve(0),

  getTrips: () =>
    IS_ELECTRON
      ? window.photoAPI.getTrips?.() ?? Promise.resolve([])
      : get('/api/trips'),

  // AI Analysis
  detectTrips: () =>
    IS_ELECTRON ? window.photoAPI.detectTrips?.() ?? Promise.resolve([]) : post('/api/ai/detect-trips'),

  detectDuplicates: () =>
    IS_ELECTRON ? window.photoAPI.detectDuplicates?.() ?? Promise.resolve([]) : post('/api/ai/detect-duplicates'),

  analyzeQuality: () =>
    IS_ELECTRON ? window.photoAPI.analyzeQuality?.() ?? Promise.resolve({ analyzed: 0, avgScore: 0 }) : post('/api/ai/analyze-quality'),

  getDuplicateGroups: () =>
    IS_ELECTRON ? window.photoAPI.getDuplicateGroups?.() ?? Promise.resolve([]) : get('/api/ai/duplicate-groups'),

  startFullIndex: () =>
    IS_ELECTRON ? window.photoAPI.startFullIndex?.() ?? Promise.resolve({}) : post('/api/ai/full-index'),

  // Events — only available in Electron
  onIndexProgress: (cb: (p: { phase: string; processed: number; total: number; currentFile?: string }) => void) =>
    IS_ELECTRON ? window.photoAPI.onIndexProgress(cb) : () => {},

  onIndexComplete: (cb: (r: { folderPath: string; count: number }) => void) =>
    IS_ELECTRON ? window.photoAPI.onIndexComplete(cb) : () => {},

  onExportProgress: (cb: (p: { done: number; total: number }) => void) =>
    IS_ELECTRON ? window.photoAPI.onExportProgress(cb) : () => {},

  onEmbeddingProgress: (cb: (p: { photoId: string; caption: string }) => void) =>
    IS_ELECTRON ? window.photoAPI.onEmbeddingProgress(cb) : () => {},

  onTripProgress: (cb: (p: { done: number; total: number; label: string }) => void) =>
    IS_ELECTRON ? window.photoAPI.onTripProgress?.(cb) ?? (() => {}) : () => {},

  onDupProgress: (cb: (p: { done: number; total: number }) => void) =>
    IS_ELECTRON ? window.photoAPI.onDupProgress?.(cb) ?? (() => {}) : () => {},

  onQualityProgress: (cb: (p: { done: number; total: number }) => void) =>
    IS_ELECTRON ? window.photoAPI.onQualityProgress?.(cb) ?? (() => {}) : () => {}
}

export const isElectron = IS_ELECTRON
