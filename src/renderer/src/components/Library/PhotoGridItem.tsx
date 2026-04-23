import React from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'
import type { Photo } from '../../../../shared/types'

const STARS = ['', '★', '★★', '★★★', '★★★★', '★★★★★']
const FLAG_COLOR = { pick: 'bg-green-500', reject: 'bg-red-500' }

// Use the local HTTP API server — bypasses the photo:// protocol entirely
const API = 'http://localhost:9876'

function thumbUrl(photo: Photo): string {
  return `${API}/api/thumb/${photo.id}`
}

interface Props {
  photo: Photo
}

export function PhotoGridItem({ photo }: Props): React.ReactElement {
  const { selectedIds, selectPhoto, setActivePhoto } = useLibraryStore()
  const isSelected = selectedIds.has(photo.id)
  const src = thumbUrl(photo)

  return (
    <div
      className={`relative w-full h-full rounded overflow-hidden cursor-pointer group
        ${isSelected ? 'ring-2 ring-blue-500 ring-offset-1 ring-offset-surface-900' : ''}`}
      onClick={(e) => selectPhoto(photo.id, e.metaKey || e.shiftKey)}
      onDoubleClick={() => setActivePhoto(photo.id)}
    >
      {/* Image */}
      <div className="w-full h-full bg-surface-800">
        <img
          src={src}
          alt=""
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>

      {/* Overlays */}
      {photo.user_flag && (
        <div className={`absolute top-1 left-1 w-2 h-2 rounded-full ${FLAG_COLOR[photo.user_flag] ?? ''}`} />
      )}

      {photo.user_rating > 0 && (
        <div className="absolute bottom-1 left-1 text-yellow-400 text-xs leading-none">
          {STARS[photo.user_rating]}
        </div>
      )}

      {photo.is_favorite === 1 && (
        <div className="absolute top-1 right-1 text-red-500 text-xs">♥</div>
      )}

      {/* Hover info */}
      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-end p-1.5 pointer-events-none">
        {photo.camera_model && (
          <p className="text-xs text-white/70 truncate">{photo.camera_model}</p>
        )}
        {photo.date_taken && (
          <p className="text-xs text-white/50">
            {new Date(photo.date_taken).toLocaleDateString()}
          </p>
        )}
      </div>
    </div>
  )
}
