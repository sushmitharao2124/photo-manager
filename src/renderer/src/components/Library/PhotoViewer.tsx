import React, { useEffect, useCallback } from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'
import type { Photo } from '../../../../shared/types'

export function PhotoViewer(): React.ReactElement | null {
  const { photos, activePhotoId, setActivePhoto, updatePhotoRating, updatePhotoFlag, updatePhotoFavorite } = useLibraryStore()

  const currentIndex = photos.findIndex((p) => p.id === activePhotoId)
  const photo = currentIndex >= 0 ? photos[currentIndex] : null

  const navigate = useCallback((dir: 1 | -1) => {
    const next = photos[currentIndex + dir]
    if (next) setActivePhoto(next.id)
  }, [photos, currentIndex])

  const handleKey = useCallback((e: KeyboardEvent) => {
    if (!photo) return
    if (e.key === 'Escape') { setActivePhoto(null); return }
    if (e.key === 'ArrowRight') { navigate(1); return }
    if (e.key === 'ArrowLeft') { navigate(-1); return }
    if (e.key >= '0' && e.key <= '5') {
      const r = parseInt(e.key)
      updatePhotoRating(photo.id, r)
      window.photoAPI.updateRating(photo.id, r)
      return
    }
    if (e.key === 'p' || e.key === 'P') {
      updatePhotoFlag(photo.id, 'pick')
      window.photoAPI.updateFlag(photo.id, 'pick')
      return
    }
    if (e.key === 'x' || e.key === 'X') {
      updatePhotoFlag(photo.id, 'reject')
      window.photoAPI.updateFlag(photo.id, 'reject')
      return
    }
    if (e.key === 'u' || e.key === 'U') {
      updatePhotoFlag(photo.id, null)
      window.photoAPI.updateFlag(photo.id, null)
      return
    }
    if (e.key === 'f' || e.key === 'F') {
      const newVal = photo.is_favorite === 1 ? 0 : 1
      updatePhotoFavorite(photo.id, newVal)
      window.photoAPI.updateFavorite(photo.id, newVal)
    }
  }, [photo, navigate])

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleKey])

  if (!photo) return null

  const fileSrc = `http://localhost:9876/api/file?path=${encodeURIComponent(photo.file_path)}`

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 flex"
      onClick={(e) => { if (e.target === e.currentTarget) setActivePhoto(null) }}
    >
      {/* Nav: previous */}
      {currentIndex > 0 && (
        <button
          onClick={() => navigate(-1)}
          className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50 hover:text-white text-3xl z-10"
        >
          ‹
        </button>
      )}

      {/* Image */}
      <div className="flex-1 flex items-center justify-center p-12">
        <img
          key={photo.id}
          src={fileSrc}
          alt=""
          className="max-w-full max-h-full object-contain"
          style={{ maxHeight: 'calc(100vh - 120px)' }}
        />
      </div>

      {/* Nav: next */}
      {currentIndex < photos.length - 1 && (
        <button
          onClick={() => navigate(1)}
          className="absolute right-64 top-1/2 -translate-y-1/2 text-white/50 hover:text-white text-3xl z-10"
        >
          ›
        </button>
      )}

      {/* Info panel */}
      <aside className="w-56 bg-surface-950 border-l border-white/5 overflow-y-auto p-4 flex flex-col gap-4">
        <button
          onClick={() => setActivePhoto(null)}
          className="self-end text-gray-500 hover:text-white text-sm"
        >
          ✕
        </button>

        <RatingBar photo={photo} onRate={(r) => {
          updatePhotoRating(photo.id, r)
          window.photoAPI.updateRating(photo.id, r)
        }} />

        <FlagBar photo={photo} onFlag={(f) => {
          updatePhotoFlag(photo.id, f)
          window.photoAPI.updateFlag(photo.id, f)
        }} />

        <MetaPanel photo={photo} />

        {photo.ai_caption && (
          <div>
            <p className="text-xs font-semibold text-gray-500 uppercase mb-1">AI Caption</p>
            <p className="text-xs text-gray-300">{photo.ai_caption}</p>
          </div>
        )}
      </aside>
    </div>
  )
}

function RatingBar({ photo, onRate }: { photo: Photo; onRate: (r: number) => void }): React.ReactElement {
  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase mb-2">Rating</p>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((r) => (
          <button
            key={r}
            onClick={() => onRate(photo.user_rating === r ? 0 : r)}
            className={`text-lg ${r <= photo.user_rating ? 'text-yellow-400' : 'text-gray-600 hover:text-gray-400'} transition-colors`}
          >
            ★
          </button>
        ))}
      </div>
    </div>
  )
}

function FlagBar({ photo, onFlag }: { photo: Photo; onFlag: (f: string | null) => void }): React.ReactElement {
  return (
    <div className="flex gap-2">
      <button
        onClick={() => onFlag(photo.user_flag === 'pick' ? null : 'pick')}
        className={`flex-1 py-1 text-xs rounded ${photo.user_flag === 'pick' ? 'bg-green-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
      >
        Pick (P)
      </button>
      <button
        onClick={() => onFlag(photo.user_flag === 'reject' ? null : 'reject')}
        className={`flex-1 py-1 text-xs rounded ${photo.user_flag === 'reject' ? 'bg-red-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
      >
        Reject (X)
      </button>
    </div>
  )
}

function MetaPanel({ photo }: { photo: Photo }): React.ReactElement {
  const rows: [string, string | null | undefined][] = [
    ['Camera', photo.camera_model],
    ['Lens', photo.lens_model],
    ['Aperture', photo.aperture != null ? `f/${photo.aperture}` : null],
    ['ISO', photo.iso != null ? String(photo.iso) : null],
    ['Shutter', photo.shutter_speed != null ? `1/${Math.round(1 / photo.shutter_speed)}s` : null],
    ['Focal', photo.focal_length != null ? `${photo.focal_length}mm` : null],
    ['Date', photo.date_taken ? new Date(photo.date_taken).toLocaleDateString() : null],
    ['Location', photo.latitude != null ? `${photo.latitude.toFixed(4)}, ${photo.longitude?.toFixed(4)}` : null],
    ['Size', photo.width ? `${photo.width} × ${photo.height}` : null]
  ]

  return (
    <div>
      <p className="text-xs font-semibold text-gray-500 uppercase mb-2">EXIF</p>
      <dl className="space-y-0.5">
        {rows.filter(([, v]) => v != null).map(([label, value]) => (
          <div key={label} className="flex gap-2">
            <dt className="text-xs text-gray-500 w-14 flex-shrink-0">{label}</dt>
            <dd className="text-xs text-gray-300 truncate">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
