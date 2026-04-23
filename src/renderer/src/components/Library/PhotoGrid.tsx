import React, { useEffect, useRef, useCallback, useState } from 'react'
import { FixedSizeGrid as Grid } from 'react-window'
import { useLibraryStore } from '../../store/useLibraryStore'
import { useSearchStore } from '../../store/useSearchStore'
import { PhotoGridItem } from './PhotoGridItem'
import type { Photo } from '../../../../shared/types'

const THUMB_SIZE = 200
const GAP = 2
const PAGE_SIZE = 200

export function PhotoGrid(): React.ReactElement {
  const {
    photos, total, loading, currentAlbumId, currentSourceId, sortBy, sortDir,
    sources, setPhotos, appendPhotos, setLoading, clearSelection
  } = useLibraryStore()
  const { resultIds, query } = useSearchStore()
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
  const offsetRef = useRef(0)
  const isLoadingMore = useRef(false)

  const colCount = Math.max(1, Math.floor((containerSize.width || 1200) / (THUMB_SIZE + GAP)))
  const rowCount = Math.ceil(photos.length / colCount)

  // Resize observer
  useEffect(() => {
    if (!containerRef.current) return
    const el = containerRef.current
    const { width, height } = el.getBoundingClientRect()
    if (width > 0) setContainerSize({ width, height })
    const ro = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect
      setContainerSize({ width: w, height: h })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const loadPhotos = useCallback(async (reset = false): Promise<void> => {
    if (isLoadingMore.current) return
    isLoadingMore.current = true
    setLoading(true)

    try {
      const offset = reset ? 0 : offsetRef.current

      if (resultIds !== null) {
        // Search results: load by ids
        const chunk = resultIds.slice(offset, offset + PAGE_SIZE)
        const fetched = await window.photoAPI.getPhotosByIds(chunk)
        if (reset) setPhotos(fetched, resultIds.length)
        else appendPhotos(fetched)
        offsetRef.current = offset + fetched.length
      } else {
        const currentSource = currentSourceId ? sources.find((s) => s.id === currentSourceId) : null
        const opts = {
          albumId: currentAlbumId ?? undefined,
          source: currentSource?.kind === 'photos-library' ? 'photos-library' : undefined,
          sourcePath: currentSource?.kind === 'folder' ? currentSource.path : undefined,
          limit: PAGE_SIZE,
          offset,
          sortBy: sortBy as import('../../../../shared/types').PhotoQueryOptions['sortBy'],
          sortDir: sortDir as import('../../../../shared/types').PhotoQueryOptions['sortDir']
        }
        const { photos: fetched, total: t } = await window.photoAPI.queryPhotos(opts)
        if (reset) setPhotos(fetched, t)
        else appendPhotos(fetched)
        offsetRef.current = offset + fetched.length
      }
    } finally {
      isLoadingMore.current = false
      setLoading(false)
    }
  }, [currentAlbumId, currentSourceId, sortBy, sortDir, resultIds, sources])

  // Reload on filters change
  useEffect(() => {
    offsetRef.current = 0
    clearSelection()
    loadPhotos(true)
  }, [currentAlbumId, currentSourceId, sortBy, sortDir, resultIds])

  const onScroll = useCallback(({ scrollTop, scrollHeight, clientHeight }: { scrollTop: number; scrollHeight: number; clientHeight: number }) => {
    if (scrollTop + clientHeight >= scrollHeight - 400 && photos.length < total) {
      loadPhotos(false)
    }
  }, [photos.length, total, loadPhotos])

  const cellRenderer = useCallback(({ columnIndex, rowIndex, style }: { columnIndex: number; rowIndex: number; style: React.CSSProperties }) => {
    const index = rowIndex * colCount + columnIndex
    if (index >= photos.length) return null
    const photo = photos[index]

    return (
      <div style={{ ...style, padding: GAP / 2 }}>
        <PhotoGridItem photo={photo} />
      </div>
    )
  }, [photos, colCount])

  if (!loading && photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-500 gap-3">
        <p className="text-4xl">📷</p>
        <p className="text-sm">
          {query ? 'No results found' : 'No photos yet — add a source from the sidebar'}
        </p>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="w-full h-full">
      <Grid
        columnCount={colCount}
        columnWidth={THUMB_SIZE + GAP}
        height={containerSize.height || 600}
        rowCount={rowCount}
        rowHeight={THUMB_SIZE + GAP}
        width={containerSize.width || 1200}
        onScroll={onScroll as unknown as () => void}
        overscanRowCount={3}
      >
        {cellRenderer}
      </Grid>

      {loading && photos.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="text-gray-400 text-sm animate-pulse">Loading…</div>
        </div>
      )}
    </div>
  )
}
