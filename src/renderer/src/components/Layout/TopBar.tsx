import React, { useState, useRef } from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'
import { useSearchStore } from '../../store/useSearchStore'
import { useExportStore } from '../../store/useExportStore'

interface TopBarProps {
  showAIPanel?: boolean
  onToggleAIPanel?: () => void
}

export function TopBar(props: TopBarProps): React.ReactElement {
  const {
    viewMode, setViewMode, selectedIds, indexProgress,
    sortBy, sortDir, setSort
  } = useLibraryStore()
  const { query, setQuery, setSearching, setResultIds, vllmConnected, searchMode, setSearchMode } = useSearchStore()
  const { openDialog } = useExportStore()
  const [inputValue, setInputValue] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleSearch = async (value: string): Promise<void> => {
    setInputValue(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)

    if (!value.trim()) {
      setQuery('')
      setResultIds(null)
      return
    }

    debounceRef.current = setTimeout(async () => {
      setQuery(value)
      setSearching(true)

      try {
        if (searchMode === 'semantic' && vllmConnected) {
          const { ids } = await window.photoAPI.semanticSearch(value, 200)
          setResultIds(ids)
        } else {
          const { photos } = await window.photoAPI.textSearch(value, 500, 0)
          setResultIds(photos.map((p) => p.id))
        }
      } finally {
        setSearching(false)
      }
    }, 400)
  }

  return (
    <header className="h-11 flex items-center gap-3 px-4 bg-surface-900 border-b border-white/5 flex-shrink-0 draggable">
      {/* Traffic light spacer on left side of topbar */}
      <div className="w-16 flex-shrink-0" />

      {/* Search */}
      <div className="flex-1 max-w-xl flex items-center gap-2 no-drag">
        <div className="flex-1 relative">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => handleSearch(e.target.value)}
            placeholder={vllmConnected && searchMode === 'semantic' ? 'AI search: "sunset at the beach"…' : 'Search captions, tags…'}
            className="w-full bg-white/5 border border-white/10 rounded-md px-3 py-1.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-white/20 focus:bg-white/8"
          />
          {query && (
            <button
              onClick={() => { setInputValue(''); handleSearch('') }}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-500 hover:text-white text-xs"
            >
              ✕
            </button>
          )}
        </div>

        {/* Search mode toggle */}
        {vllmConnected && (
          <div className="flex text-xs bg-white/5 rounded-md overflow-hidden border border-white/10">
            {(['text', 'semantic'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setSearchMode(m)}
                className={`px-2 py-1 transition-colors ${searchMode === m ? 'bg-white/15 text-white' : 'text-gray-500 hover:text-white'}`}
              >
                {m === 'semantic' ? 'AI' : 'Text'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 no-drag ml-auto">
        {/* Sort */}
        <select
          value={`${sortBy}:${sortDir}`}
          onChange={(e) => {
            const [by, dir] = e.target.value.split(':') as [typeof sortBy, typeof sortDir]
            setSort(by, dir)
          }}
          className="bg-white/5 border border-white/10 rounded-md px-2 py-1 text-xs text-gray-300 focus:outline-none"
        >
          <option value="date_taken:DESC">Newest first</option>
          <option value="date_taken:ASC">Oldest first</option>
          <option value="user_rating:DESC">Highest rated</option>
          <option value="file_path:ASC">Filename A→Z</option>
        </select>

        {/* View mode */}
        <div className="flex text-xs bg-white/5 rounded-md overflow-hidden border border-white/10">
          {(['grid', 'culling', 'map'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setViewMode(m)}
              title={m}
              className={`px-2.5 py-1 transition-colors ${viewMode === m ? 'bg-white/15 text-white' : 'text-gray-500 hover:text-white'}`}
            >
              {m === 'grid' ? '⊞' : m === 'culling' ? '✂' : '🗺'}
            </button>
          ))}
        </div>

        {/* AI Panel */}
        <button
          onClick={props.onToggleAIPanel}
          className={`px-2.5 py-1 rounded-md text-xs transition-colors ${props.showAIPanel ? 'bg-purple-600 text-white' : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'}`}
          title="AI Analysis Panel"
        >
          ✨
        </button>

        {/* Export */}
        {selectedIds.size > 0 && (
          <button
            onClick={openDialog}
            className="px-3 py-1 bg-blue-600 hover:bg-blue-700 rounded-md text-xs text-white transition-colors"
          >
            Export {selectedIds.size}
          </button>
        )}
      </div>

      {/* Index progress */}
      {indexProgress && (
        <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-surface-800">
          <div
            className="h-full bg-blue-500 transition-all"
            style={{ width: `${(indexProgress.processed / Math.max(indexProgress.total, 1)) * 100}%` }}
          />
        </div>
      )}
    </header>
  )
}
