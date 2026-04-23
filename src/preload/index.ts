import { contextBridge, ipcRenderer } from 'electron'
import type {
  PhotoQueryOptions, ExportOptions, VllmStatus, Photo, Album, Source
} from '../shared/types'

contextBridge.exposeInMainWorld('photoAPI', {
  // Photos
  queryPhotos: (opts: PhotoQueryOptions) => ipcRenderer.invoke('photos:query', opts),
  getPhotosByIds: (ids: string[]) => ipcRenderer.invoke('photos:byIds', ids),
  getThumbnail: (photoId: string) => ipcRenderer.invoke('photos:thumbnail', photoId),
  updateRating: (id: string, rating: number) => ipcRenderer.invoke('photos:updateRating', id, rating),
  updateFlag: (id: string, flag: string | null) => ipcRenderer.invoke('photos:updateFlag', id, flag),
  updateFavorite: (id: string, value: number) => ipcRenderer.invoke('photos:updateFavorite', id, value),
  getPhotosWithGPS: () => ipcRenderer.invoke('photos:gps'),

  // Sources
  getSources: () => ipcRenderer.invoke('sources:get'),
  importPhotosLibrary: () => ipcRenderer.invoke('sources:importPhotosLibrary'),
  addFolder: () => ipcRenderer.invoke('sources:addFolder'),
  removeSource: (id: string) => ipcRenderer.invoke('sources:remove', id),

  // Albums
  getAlbums: () => ipcRenderer.invoke('albums:get'),
  createAlbum: (album: { title: string; rules_json: string | null }) =>
    ipcRenderer.invoke('albums:create', album),
  deleteAlbum: (id: string) => ipcRenderer.invoke('albums:delete', id),
  addPhotosToAlbum: (albumId: string, photoIds: string[]) =>
    ipcRenderer.invoke('albums:addPhotos', albumId, photoIds),

  // Export
  chooseExportFolder: () => ipcRenderer.invoke('export:chooseFolder'),
  exportPhotos: (opts: ExportOptions) => ipcRenderer.invoke('export:start', opts),

  // AI / vLLM
  getVllmStatus: () => ipcRenderer.invoke('vllm:status'),
  setVllmConfig: (cfg: { baseUrl?: string; embeddingModel?: string; visionModel?: string }) =>
    ipcRenderer.invoke('vllm:setConfig', cfg),
  getVllmConfig: () => ipcRenderer.invoke('vllm:getConfig'),
  semanticSearch: (query: string, topK: number) =>
    ipcRenderer.invoke('search:semantic', query, topK),
  textSearch: (query: string, limit: number, offset: number) =>
    ipcRenderer.invoke('search:textCaption', query, limit, offset),
  startEmbeddingQueue: () => ipcRenderer.invoke('embeddings:startQueue'),
  pauseEmbeddingQueue: () => ipcRenderer.invoke('embeddings:pause'),
  resumeEmbeddingQueue: () => ipcRenderer.invoke('embeddings:resume'),

  // Settings
  getCacheSize: () => ipcRenderer.invoke('settings:getCacheSize'),
  clearCache: () => ipcRenderer.invoke('settings:clearCache'),
  getDbSize: () => ipcRenderer.invoke('settings:getDbSize'),

  // Events (main → renderer)
  onIndexProgress: (cb: (p: { phase: string; processed: number; total: number; currentFile?: string }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('index:progress', handler)
    return () => ipcRenderer.removeListener('index:progress', handler)
  },
  onIndexComplete: (cb: (r: { folderPath: string; count: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, r: unknown) => cb(r as typeof r)
    ipcRenderer.on('index:complete', handler)
    return () => ipcRenderer.removeListener('index:complete', handler)
  },
  onExportProgress: (cb: (p: { done: number; total: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('export:progress', handler)
    return () => ipcRenderer.removeListener('export:progress', handler)
  },
  onEmbeddingProgress: (cb: (p: { photoId: string; caption: string }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('embeddings:progress', handler)
    return () => ipcRenderer.removeListener('embeddings:progress', handler)
  },
  onServerUrl: (cb: (url: string) => void) => {
    const handler = (_: Electron.IpcRendererEvent, url: unknown) => cb(url as string)
    ipcRenderer.on('server:url', handler)
    return () => ipcRenderer.removeListener('server:url', handler)
  },
  getTrips: () => ipcRenderer.invoke('trips:get'),

  // AI Analysis
  detectTrips: () => ipcRenderer.invoke('ai:detectTrips'),
  detectDuplicates: () => ipcRenderer.invoke('ai:detectDuplicates'),
  analyzeQuality: () => ipcRenderer.invoke('ai:analyzeQuality'),
  getDuplicateGroups: () => ipcRenderer.invoke('ai:getDuplicateGroups'),
  startFullIndex: () => ipcRenderer.invoke('ai:startFullIndex'),

  onTripProgress: (cb: (p: { done: number; total: number; label: string }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('ai:tripProgress', handler)
    return () => ipcRenderer.removeListener('ai:tripProgress', handler)
  },
  onDupProgress: (cb: (p: { done: number; total: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('ai:dupProgress', handler)
    return () => ipcRenderer.removeListener('ai:dupProgress', handler)
  },
  onQualityProgress: (cb: (p: { done: number; total: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as typeof p)
    ipcRenderer.on('ai:qualityProgress', handler)
    return () => ipcRenderer.removeListener('ai:qualityProgress', handler)
  },

  openSystemPreferences: (pane: string) => ipcRenderer.invoke('system:openPreferences', pane),

  onOllamaReady: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('ollama:ready', handler)
    return () => ipcRenderer.removeListener('ollama:ready', handler)
  },
  onOllamaPullProgress: (cb: (p: { model: string; pct: number }) => void) => {
    const handler = (_: Electron.IpcRendererEvent, p: unknown) => cb(p as { model: string; pct: number })
    ipcRenderer.on('ollama:pullProgress', handler)
    return () => ipcRenderer.removeListener('ollama:pullProgress', handler)
  }
})
