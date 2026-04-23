import React, { useEffect, useState } from 'react'
import { Sidebar } from './components/Layout/Sidebar'
import { TopBar } from './components/Layout/TopBar'
import { RemoteAccessBar } from './components/Layout/RemoteAccessBar'
import { PhotoGrid } from './components/Library/PhotoGrid'
import { PhotoViewer } from './components/Library/PhotoViewer'
import { CullingView } from './components/Culling/CullingView'
import { MapView } from './components/Map/MapView'
import { ExportDialog } from './components/Export/ExportDialog'
import { AIPanel } from './components/AI/AIPanel'
import { useLibraryStore } from './store/useLibraryStore'
import { useSearchStore } from './store/useSearchStore'
import { useExportStore } from './store/useExportStore'

declare global {
  interface Window {
    photoAPI: PhotoAPI
  }
}

interface PhotoAPI {
  queryPhotos: (opts: import('../../../shared/types').PhotoQueryOptions) => Promise<{ photos: import('../../../shared/types').Photo[]; total: number }>
  getPhotosByIds: (ids: string[]) => Promise<import('../../../shared/types').Photo[]>
  getThumbnail: (id: string) => Promise<string | null>
  updateRating: (id: string, rating: number) => Promise<void>
  updateFlag: (id: string, flag: string | null) => Promise<void>
  updateFavorite: (id: string, value: number) => Promise<void>
  getPhotosWithGPS: () => Promise<import('../../../shared/types').Photo[]>
  getSources: () => Promise<import('../../../shared/types').Source[]>
  importPhotosLibrary: () => Promise<{ photoCount: number; albumCount: number }>
  addFolder: () => Promise<string | null>
  removeSource: (id: string) => Promise<void>
  getAlbums: () => Promise<import('../../../shared/types').Album[]>
  createAlbum: (album: { title: string; rules_json: string | null }) => Promise<string>
  deleteAlbum: (id: string) => Promise<void>
  addPhotosToAlbum: (albumId: string, photoIds: string[]) => Promise<void>
  chooseExportFolder: () => Promise<string | null>
  exportPhotos: (opts: import('../../../shared/types').ExportOptions) => Promise<{ success: boolean }>
  getVllmStatus: () => Promise<{ connected: boolean; models: string[]; error: string | null }>
  setVllmConfig: (cfg: { baseUrl?: string; embeddingModel?: string; visionModel?: string }) => Promise<unknown>
  getVllmConfig: () => Promise<{ baseUrl: string; embeddingModel: string; visionModel: string }>
  semanticSearch: (query: string, topK: number) => Promise<{ ids: string[]; error: string | null }>
  textSearch: (query: string, limit: number, offset: number) => Promise<{ photos: import('../../../shared/types').Photo[]; total: number }>
  startEmbeddingQueue: () => Promise<void>
  pauseEmbeddingQueue: () => Promise<void>
  resumeEmbeddingQueue: () => Promise<void>
  getCacheSize: () => Promise<number>
  clearCache: () => Promise<void>
  getDbSize: () => Promise<number>
  onIndexProgress: (cb: (p: { phase: string; processed: number; total: number; currentFile?: string }) => void) => () => void
  onIndexComplete: (cb: (r: { folderPath: string; count: number }) => void) => () => void
  onExportProgress: (cb: (p: { done: number; total: number }) => void) => () => void
  onEmbeddingProgress: (cb: (p: { photoId: string; caption: string }) => void) => () => void
  getVllmConfig?: () => Promise<{ baseUrl: string; embeddingModel: string; visionModel: string }>
  setVllmConfig?: (cfg: { baseUrl?: string; embeddingModel?: string; visionModel?: string }) => Promise<unknown>
  getCacheSize?: () => Promise<number>
  clearCache?: () => Promise<void>
  getDbSize?: () => Promise<number>
  openSystemPreferences?: (pane: string) => Promise<void>
  detectTrips?: () => Promise<unknown[]>
  detectDuplicates?: () => Promise<unknown[]>
  analyzeQuality?: () => Promise<{ analyzed: number; avgScore: number }>
  getDuplicateGroups?: () => Promise<unknown[]>
  startFullIndex?: () => Promise<unknown>
  getTrips?: () => Promise<unknown[]>
  onTripProgress?: (cb: (p: { done: number; total: number; label: string }) => void) => () => void
  onDupProgress?: (cb: (p: { done: number; total: number }) => void) => () => void
  onQualityProgress?: (cb: (p: { done: number; total: number }) => void) => () => void
}

export default function App(): React.ReactElement {
  const { viewMode, activePhotoId, setAlbums, setSources, setIndexProgress } = useLibraryStore()
  const { setVllmStatus } = useSearchStore()
  const { isOpen: exportOpen } = useExportStore()
  const [showAIPanel, setShowAIPanel] = useState(false)

  // Load albums, sources and check vLLM on startup
  useEffect(() => {
    window.photoAPI.getAlbums().then(setAlbums)
    window.photoAPI.getSources().then(setSources)

    window.photoAPI.getVllmStatus().then(({ connected, models }) => {
      setVllmStatus(connected, models[0] ?? null)
    })

    const unsub1 = window.photoAPI.onIndexProgress((p) => setIndexProgress(p))
    const unsub2 = window.photoAPI.onIndexComplete(() => {
      setIndexProgress(null)
      window.photoAPI.getAlbums().then(setAlbums)
      window.photoAPI.getSources().then(setSources)
    })

    // Re-check vLLM status once Ollama signals ready
    const unsubOllama = (window.photoAPI as unknown as {
      onOllamaReady?: (cb: () => void) => () => void
    }).onOllamaReady?.(() => {
      window.photoAPI.getVllmStatus().then(({ connected, models }) => {
        setVllmStatus(connected, models[0] ?? null)
      })
    }) ?? (() => {})

    return () => {
      unsub1()
      unsub2()
      unsubOllama()
    }
  }, [])

  return (
    <div className="flex h-screen bg-surface-900 text-white">
      <Sidebar />

      <div className="flex flex-col flex-1 overflow-hidden">
        <RemoteAccessBar />
        <TopBar showAIPanel={showAIPanel} onToggleAIPanel={() => setShowAIPanel(!showAIPanel)} />

        <main className="flex flex-1 overflow-hidden gap-1">
          <div className="flex-1 overflow-hidden">
            {viewMode === 'grid' && <PhotoGrid />}
            {viewMode === 'culling' && <CullingView />}
            {viewMode === 'map' && <MapView />}
          </div>
          {showAIPanel && <div className="w-80 border-l border-surface-600"><AIPanel /></div>}
        </main>
      </div>

      {activePhotoId && viewMode === 'grid' && <PhotoViewer />}
      {exportOpen && <ExportDialog />}
    </div>
  )
}
