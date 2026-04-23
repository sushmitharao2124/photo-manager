import React, { useState } from 'react'
import { useLibraryStore } from '../../store/useLibraryStore'
import { useSearchStore } from '../../store/useSearchStore'
import { SettingsModal } from '../Settings/SettingsModal'
import type { Album } from '../../../../shared/types'

const ICONS = {
  grid: '⊞',
  photos: '🖼',
  folder: '📁',
  album: '📒',
  star: '⭐',
  map: '🗺',
  settings: '⚙',
  plus: '＋',
  culling: '✂'
}

export function Sidebar(): React.ReactElement {
  const {
    albums, sources, currentAlbumId, currentSourceId, viewMode,
    setCurrentAlbum, setCurrentSource, setViewMode, setPhotos, setSources, setAlbums
  } = useLibraryStore()
  const { vllmConnected } = useSearchStore()
  const [showSettings, setShowSettings] = useState(false)
  const [importError, setImportError] = useState<string | null>(null)
  const [showPermissionGuide, setShowPermissionGuide] = useState(false)

  const builtinAlbums = albums.filter((a) => a.id.startsWith('builtin-'))
  const importedAlbums = albums.filter((a) => a.source === 'photos-library')
  const userAlbums = albums.filter((a) => a.source === 'user' || (!a.id.startsWith('builtin-') && a.source !== 'photos-library'))

  const navItem = (
    label: string,
    icon: string,
    onClick: () => void,
    active = false
  ): React.ReactElement => (
    <button
      key={label}
      onClick={onClick}
      className={`flex items-center gap-2 w-full px-3 py-1.5 rounded-md text-sm text-left transition-colors no-drag
        ${active ? 'bg-white/10 text-white' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
    >
      <span className="text-xs opacity-60">{icon}</span>
      {label}
    </button>
  )

  const handleAddSource = async (): Promise<void> => {
    const result = await window.photoAPI.addFolder()
    if (result) {
      const updated = await window.photoAPI.getSources()
      setSources(updated)
    }
  }

  const handleImportPhotos = async (): Promise<void> => {
    setImportError(null)
    setShowPermissionGuide(false)
    try {
      await window.photoAPI.importPhotosLibrary()
      const [updatedAlbums, updatedSources] = await Promise.all([
        window.photoAPI.getAlbums(),
        window.photoAPI.getSources()
      ])
      setAlbums(updatedAlbums)
      setSources(updatedSources)
    } catch (err) {
      const msg = String(err)
      setImportError(msg)
      if (msg.includes('permission') || msg.includes('unable to open') || msg.includes('Full Disk')) {
        setShowPermissionGuide(true)
      }
    }
  }

  const openFullDiskAccess = (): void => {
    window.photoAPI.openSystemPreferences?.('full-disk-access')
  }

  return (
    <aside className="w-52 flex-shrink-0 flex flex-col bg-surface-950 border-r border-white/5 select-none">
      {/* macOS traffic light spacer */}
      <div className="h-9 draggable" />

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-4 no-drag">
        {/* Views */}
        <section>
          <p className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wider">Library</p>
          {navItem('All Photos', ICONS.photos, () => { setCurrentAlbum(null); setCurrentSource(null); setViewMode('grid') }, !currentAlbumId && !currentSourceId && viewMode === 'grid')}
          {navItem('Map', ICONS.map, () => setViewMode('map'), viewMode === 'map')}
          {navItem('Culling', ICONS.culling, () => setViewMode('culling'), viewMode === 'culling')}
        </section>

        {/* Smart albums */}
        <section>
          <p className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wider">Smart</p>
          {builtinAlbums.map((a) =>
            navItem(a.title, ICONS.star, () => { setCurrentAlbum(a.id); setViewMode('grid') }, currentAlbumId === a.id)
          )}
        </section>

        {/* Sources */}
        <section>
          <div className="flex items-center justify-between px-3 py-1">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Sources</p>
            <button
              onClick={handleAddSource}
              className="text-xs text-gray-500 hover:text-white transition-colors"
              title="Add folder"
            >
              {ICONS.plus}
            </button>
          </div>
          {!sources.find((s) => s.kind === 'photos-library') && (
            <>
              <button
                onClick={handleImportPhotos}
                className="flex items-center gap-2 w-full px-3 py-1.5 rounded-md text-sm text-left text-blue-400 hover:bg-white/5 transition-colors"
              >
                <span className="text-xs">📷</span> Import Mac Photos
              </button>

              {showPermissionGuide && (
                <div className="mx-2 mt-1 p-2 bg-yellow-900/30 border border-yellow-600/30 rounded-md text-xs space-y-2">
                  <p className="text-yellow-300 font-semibold">Permission Required</p>
                  <p className="text-yellow-200/70">
                    This app needs <strong>Full Disk Access</strong> to read your Photos library.
                  </p>
                  <ol className="text-yellow-200/60 list-decimal list-inside space-y-1">
                    <li>Click "Open Privacy Settings" below</li>
                    <li>Click <strong>＋</strong>, then press <kbd className="bg-yellow-900/50 px-1 rounded">⌘⇧G</kbd></li>
                    <li>Paste this path and press Enter:<br/>
                      <code className="text-yellow-300 break-all select-text text-xs">/Users/pradeep/Documents/new/photo-manager/node_modules/electron/dist</code>
                    </li>
                    <li>Select <strong>Electron.app</strong> → Open</li>
                    <li>Toggle it <strong>ON</strong>, then restart this app</li>
                  </ol>
                  <button
                    onClick={openFullDiskAccess}
                    className="w-full py-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded text-xs transition-colors"
                  >
                    Open Privacy Settings →
                  </button>
                  <button
                    onClick={() => setShowPermissionGuide(false)}
                    className="w-full py-1 text-yellow-600 hover:text-yellow-400 text-xs"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {importError && !showPermissionGuide && (
                <p className="px-3 text-xs text-red-400 mt-1">{importError.split('\n')[0]}</p>
              )}
            </>
          )}
          {sources.map((src) =>
            navItem(
              src.label,
              src.kind === 'photos-library' ? '📷' : ICONS.folder,
              () => { setCurrentSource(src.id); setViewMode('grid') },
              currentSourceId === src.id
            )
          )}
        </section>

        {/* Imported albums from Photos.app */}
        {importedAlbums.length > 0 && (
          <section>
            <p className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wider">Photos Albums</p>
            {importedAlbums.map((a) =>
              navItem(a.title, ICONS.album, () => { setCurrentAlbum(a.id); setViewMode('grid') }, currentAlbumId === a.id)
            )}
          </section>
        )}

        {/* User albums */}
        {userAlbums.length > 0 && (
          <section>
            <p className="px-3 py-1 text-xs font-semibold text-gray-500 uppercase tracking-wider">My Albums</p>
            {userAlbums.map((a) =>
              navItem(a.title, ICONS.album, () => { setCurrentAlbum(a.id); setViewMode('grid') }, currentAlbumId === a.id)
            )}
          </section>
        )}
      </div>

      {/* Bottom status bar */}
      <div className="px-3 py-2 border-t border-white/5 flex items-center justify-between no-drag">
        <div className="flex items-center gap-1.5">
          <div className={`w-1.5 h-1.5 rounded-full ${vllmConnected ? 'bg-green-500' : 'bg-gray-600'}`} />
          <span className="text-xs text-gray-500">{vllmConnected ? 'AI ready' : 'AI off'}</span>
        </div>
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="text-gray-500 hover:text-white transition-colors text-xs"
          title="Settings"
        >
          {ICONS.settings}
        </button>
      </div>

      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </aside>
  )
}
