import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import type { Photo, Album, Source, PhotoQueryOptions } from '../../../shared/types'

export type ViewMode = 'grid' | 'culling' | 'map'

interface LibraryState {
  photos: Photo[]
  total: number
  loading: boolean
  selectedIds: Set<string>
  activePhotoId: string | null
  currentAlbumId: string | null
  currentSourceId: string | null
  viewMode: ViewMode
  sortBy: PhotoQueryOptions['sortBy']
  sortDir: PhotoQueryOptions['sortDir']
  albums: Album[]
  sources: Source[]
  indexProgress: { phase: string; processed: number; total: number; currentFile?: string } | null

  // Actions
  setPhotos: (photos: Photo[], total: number) => void
  appendPhotos: (photos: Photo[]) => void
  setLoading: (v: boolean) => void
  selectPhoto: (id: string, multi?: boolean) => void
  clearSelection: () => void
  setActivePhoto: (id: string | null) => void
  setCurrentAlbum: (id: string | null) => void
  setCurrentSource: (id: string | null) => void
  setViewMode: (m: ViewMode) => void
  setSort: (by: PhotoQueryOptions['sortBy'], dir: PhotoQueryOptions['sortDir']) => void
  setAlbums: (albums: Album[]) => void
  setSources: (sources: Source[]) => void
  updatePhotoRating: (id: string, rating: number) => void
  updatePhotoFlag: (id: string, flag: string | null) => void
  updatePhotoFavorite: (id: string, value: number) => void
  setIndexProgress: (p: LibraryState['indexProgress']) => void
}

export const useLibraryStore = create<LibraryState>()(
  immer((set) => ({
    photos: [],
    total: 0,
    loading: false,
    selectedIds: new Set(),
    activePhotoId: null,
    currentAlbumId: null,
    currentSourceId: null,
    viewMode: 'grid',
    sortBy: 'date_taken',
    sortDir: 'DESC',
    albums: [],
    sources: [],
    indexProgress: null,

    setPhotos: (photos, total) => set((s) => { s.photos = photos; s.total = total }),
    appendPhotos: (photos) => set((s) => { s.photos.push(...photos) }),
    setLoading: (v) => set((s) => { s.loading = v }),
    selectPhoto: (id, multi = false) => set((s) => {
      if (multi) {
        if (s.selectedIds.has(id)) s.selectedIds.delete(id)
        else s.selectedIds.add(id)
      } else {
        s.selectedIds = new Set([id])
        s.activePhotoId = id
      }
    }),
    clearSelection: () => set((s) => { s.selectedIds = new Set() }),
    setActivePhoto: (id) => set((s) => { s.activePhotoId = id }),
    setCurrentAlbum: (id) => set((s) => { s.currentAlbumId = id; s.currentSourceId = null }),
    setCurrentSource: (id) => set((s) => { s.currentSourceId = id; s.currentAlbumId = null }),
    setViewMode: (m) => set((s) => { s.viewMode = m }),
    setSort: (by, dir) => set((s) => { s.sortBy = by; s.sortDir = dir }),
    setAlbums: (albums) => set((s) => { s.albums = albums }),
    setSources: (sources) => set((s) => { s.sources = sources }),
    updatePhotoRating: (id, rating) => set((s) => {
      const p = s.photos.find((x) => x.id === id)
      if (p) p.user_rating = rating
    }),
    updatePhotoFlag: (id, flag) => set((s) => {
      const p = s.photos.find((x) => x.id === id)
      if (p) p.user_flag = flag as Photo['user_flag']
    }),
    updatePhotoFavorite: (id, value) => set((s) => {
      const p = s.photos.find((x) => x.id === id)
      if (p) p.is_favorite = value
    }),
    setIndexProgress: (p) => set((s) => { s.indexProgress = p })
  }))
)
