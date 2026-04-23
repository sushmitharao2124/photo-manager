import React, { useEffect, useCallback, useState } from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'

const FLAG_LABELS: Record<string, string> = { pick: 'Pick', reject: 'Reject' }
const FLAG_BG: Record<string, string> = { pick: 'bg-green-500/20 border-green-500/30', reject: 'bg-red-500/20 border-red-500/30' }

export function CullingView(): React.ReactElement {
  const { photos, total, sortBy, sortDir, setPhotos, setLoading } = useLibraryStore()
  const [currentIndex, setCurrentIndex] = useState(0)
  const [localRating, setLocalRating] = useState(0)
  const [localFlag, setLocalFlag] = useState<string | null>(null)

  const photo = photos[currentIndex] ?? null

  useEffect(() => {
    setLoading(true)
    window.photoAPI.queryPhotos({
      limit: 1000,
      offset: 0,
      sortBy: sortBy as import('../../../../shared/types').PhotoQueryOptions['sortBy'],
      sortDir: sortDir as import('../../../../shared/types').PhotoQueryOptions['sortDir']
    }).then(({ photos: p, total: t }) => {
      setPhotos(p, t)
      setCurrentIndex(0)
      setLoading(false)
    })
  }, [])

  useEffect(() => {
    if (photo) {
      setLocalRating(photo.user_rating)
      setLocalFlag(photo.user_flag ?? null)
    }
  }, [photo?.id])

  const navigate = useCallback((dir: 1 | -1) => {
    setCurrentIndex((i) => Math.max(0, Math.min(photos.length - 1, i + dir)))
  }, [photos.length])

  const setRating = useCallback((r: number) => {
    if (!photo) return
    const val = photo.user_rating === r ? 0 : r
    setLocalRating(val)
    window.photoAPI.updateRating(photo.id, val)
    navigate(1)
  }, [photo, navigate])

  const setFlag = useCallback((f: string | null) => {
    if (!photo) return
    const val = localFlag === f ? null : f
    setLocalFlag(val)
    window.photoAPI.updateFlag(photo.id, val)
    navigate(1)
  }, [photo, localFlag, navigate])

  const handleKey = useCallback((e: KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { navigate(1); return }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { navigate(-1); return }
    if (e.key >= '1' && e.key <= '5') { setRating(parseInt(e.key)); return }
    if (e.key === '0') { setRating(0); return }
    if (e.key === 'p' || e.key === 'P') { setFlag('pick'); return }
    if (e.key === 'x' || e.key === 'X') { setFlag('reject'); return }
    if (e.key === 'u' || e.key === 'U') { setFlag(null) }
  }, [navigate, setRating, setFlag])

  useEffect(() => {
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [handleKey])

  if (!photo) return (
    <div className="flex items-center justify-center h-full text-gray-500">No photos to cull</div>
  )

  const fileSrc = `http://localhost:9876/api/file?path=${encodeURIComponent(photo.file_path)}`

  return (
    <div className={`flex flex-col h-full ${localFlag ? FLAG_BG[localFlag] + ' border' : ''}`}>
      {/* Image */}
      <div className="flex-1 flex items-center justify-center bg-black relative overflow-hidden">
        <button
          onClick={() => navigate(-1)}
          disabled={currentIndex === 0}
          className="absolute left-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-4xl disabled:opacity-10 z-10"
        >
          ‹
        </button>

        <img
          key={photo.id}
          src={fileSrc}
          alt=""
          className="max-w-full max-h-full object-contain"
          style={{ maxHeight: 'calc(100vh - 140px)' }}
        />

        <button
          onClick={() => navigate(1)}
          disabled={currentIndex === photos.length - 1}
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white/40 hover:text-white text-4xl disabled:opacity-10 z-10"
        >
          ›
        </button>

        {/* Position */}
        <div className="absolute top-3 right-4 text-xs text-white/30">
          {currentIndex + 1} / {photos.length}
        </div>

        {/* Flag overlay */}
        {localFlag && (
          <div className={`absolute top-3 left-4 px-2 py-0.5 rounded text-xs font-bold
            ${localFlag === 'pick' ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}>
            {FLAG_LABELS[localFlag]}
          </div>
        )}
      </div>

      {/* Controls */}
      <div className="h-20 bg-surface-950 border-t border-white/5 flex items-center justify-center gap-8 px-8">
        {/* Star rating */}
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((r) => (
            <button
              key={r}
              onClick={() => setRating(r)}
              className={`text-2xl transition-colors ${r <= localRating ? 'text-yellow-400' : 'text-gray-700 hover:text-gray-500'}`}
            >
              ★
            </button>
          ))}
        </div>

        {/* Flag buttons */}
        <div className="flex gap-2">
          <button
            onClick={() => setFlag('pick')}
            className={`px-4 py-2 rounded text-sm font-medium transition-colors
              ${localFlag === 'pick' ? 'bg-green-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-green-600/20 hover:text-green-400'}`}
          >
            Pick (P)
          </button>
          <button
            onClick={() => setFlag('reject')}
            className={`px-4 py-2 rounded text-sm font-medium transition-colors
              ${localFlag === 'reject' ? 'bg-red-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-red-600/20 hover:text-red-400'}`}
          >
            Reject (X)
          </button>
          {localFlag && (
            <button
              onClick={() => setFlag(null)}
              className="px-3 py-2 rounded text-sm text-gray-500 hover:text-white bg-white/5 hover:bg-white/10"
            >
              Clear (U)
            </button>
          )}
        </div>

        {/* Info */}
        <div className="text-xs text-gray-500 min-w-40">
          {photo.camera_model && <p>{photo.camera_model}</p>}
          {photo.date_taken && <p>{new Date(photo.date_taken).toLocaleDateString()}</p>}
          {photo.aperture != null && (
            <p>f/{photo.aperture} · ISO {photo.iso} · 1/{Math.round(1 / (photo.shutter_speed ?? 1))}s</p>
          )}
        </div>
      </div>
    </div>
  )
}
