import React, { useState, useEffect } from 'react'
import { useExportStore } from '../../store/useExportStore'
import { useLibraryStore } from '../../store/useLibraryStore'

export function ExportDialog(): React.ReactElement {
  const { closeDialog, progress, setProgress, lastOptions, setLastOptions } = useExportStore()
  const { selectedIds } = useLibraryStore()

  const [format, setFormat] = useState<'jpeg' | 'png' | 'webp' | 'original'>(
    (lastOptions.format as 'jpeg') ?? 'jpeg'
  )
  const [quality, setQuality] = useState(lastOptions.quality ?? 90)
  const [maxDim, setMaxDim] = useState<number | undefined>(lastOptions.maxDimension)
  const [stripExif, setStripExif] = useState(lastOptions.stripExif ?? false)
  const [template, setTemplate] = useState(lastOptions.filenameTemplate ?? '{date}_{original}')
  const [destFolder, setDestFolder] = useState('')

  // AI criteria
  const [tripId, setTripId] = useState<string | undefined>()
  const [cityFilter, setCityFilter] = useState<string | undefined>()
  const [qualityMin, setQualityMin] = useState<number>(0)
  const [excludeDuplicates, setExcludeDuplicates] = useState(false)
  const [trips, setTrips] = useState<any[]>([])

  useEffect(() => {
    window.photoAPI.getTrips?.().then((t) => setTrips(t)).catch(() => setTrips([]))
  }, [])

  const handlePickFolder = async (): Promise<void> => {
    const folder = await window.photoAPI.chooseExportFolder()
    if (folder) setDestFolder(folder)
  }

  const handleExport = async (): Promise<void> => {
    if (!destFolder) return

    const opts = {
      photoIds: Array.from(selectedIds),
      format,
      quality,
      maxDimension: maxDim,
      stripExif,
      filenameTemplate: template,
      destFolder,
      tripId,
      cityFilter,
      qualityMin,
      excludeDuplicates
    }

    setLastOptions(opts)

    const unsub = window.photoAPI.onExportProgress((p) => setProgress(p))

    try {
      await window.photoAPI.exportPhotos(opts)
      closeDialog()
    } finally {
      unsub()
      setProgress(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) closeDialog() }}>
      <div className="bg-surface-900 border border-white/10 rounded-xl w-96 p-6 shadow-2xl">
        <div className="flex justify-between items-center mb-5">
          <h2 className="text-base font-semibold">Export {selectedIds.size} Photos</h2>
          <button onClick={closeDialog} className="text-gray-500 hover:text-white text-sm">✕</button>
        </div>

        <div className="space-y-4">
          {/* Format */}
          <div>
            <label className="block text-xs text-gray-400 mb-1">Format</label>
            <div className="flex gap-2">
              {(['jpeg', 'png', 'webp', 'original'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setFormat(f)}
                  className={`flex-1 py-1.5 text-xs rounded transition-colors
                    ${format === f ? 'bg-blue-600 text-white' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
                >
                  {f.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Quality */}
          {format !== 'original' && format !== 'png' && (
            <div>
              <label className="block text-xs text-gray-400 mb-1">Quality: {quality}%</label>
              <input
                type="range"
                min={10}
                max={100}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
                className="w-full"
              />
            </div>
          )}

          {/* Max dimension */}
          <div>
            <label className="block text-xs text-gray-400 mb-1">Max size (px, leave empty for original)</label>
            <input
              type="number"
              placeholder="e.g. 2048"
              value={maxDim ?? ''}
              onChange={(e) => setMaxDim(e.target.value ? Number(e.target.value) : undefined)}
              className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-sm text-white focus:outline-none focus:border-white/20"
            />
          </div>

          {/* Filename template */}
          <div>
            <label className="block text-xs text-gray-400 mb-1">
              Filename template — tokens: {'{date}'} {'{camera}'} {'{original}'} {'{index}'}
            </label>
            <input
              type="text"
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-sm text-white focus:outline-none"
            />
          </div>

          {/* AI Criteria */}
          <div className="border-t border-white/10 pt-3">
            <h3 className="text-xs text-gray-500 font-semibold mb-3">AI Filters (Optional)</h3>

            {/* Trip filter */}
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">Trip</label>
              <select
                value={tripId ?? ''}
                onChange={(e) => setTripId(e.target.value || undefined)}
                className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-sm text-white focus:outline-none"
              >
                <option value="">All trips</option>
                {trips.map((trip) => (
                  <option key={trip.id} value={trip.id}>{trip.title}</option>
                ))}
              </select>
            </div>

            {/* Quality threshold */}
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">Min quality: {(qualityMin * 100).toFixed(0)}%</label>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={qualityMin}
                onChange={(e) => setQualityMin(Number(e.target.value))}
                className="w-full"
              />
            </div>

            {/* City filter */}
            <div className="mb-3">
              <label className="block text-xs text-gray-400 mb-1">City (partial match)</label>
              <input
                type="text"
                placeholder="e.g. Paris"
                value={cityFilter ?? ''}
                onChange={(e) => setCityFilter(e.target.value || undefined)}
                className="w-full bg-white/5 border border-white/10 rounded px-3 py-1.5 text-sm text-white focus:outline-none"
              />
            </div>

            {/* Exclude duplicates */}
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={excludeDuplicates}
                onChange={(e) => setExcludeDuplicates(e.target.checked)}
                className="rounded"
              />
              <span className="text-xs text-gray-300">Exclude duplicates (keep best)</span>
            </label>
          </div>

          {/* Strip EXIF */}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={stripExif}
              onChange={(e) => setStripExif(e.target.checked)}
              className="rounded"
            />
            <span className="text-sm text-gray-300">Strip EXIF metadata</span>
          </label>

          {/* Destination */}
          <div>
            <label className="block text-xs text-gray-400 mb-1">Destination</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={destFolder}
                readOnly
                placeholder="Choose folder…"
                className="flex-1 bg-white/5 border border-white/10 rounded px-3 py-1.5 text-sm text-gray-400 cursor-pointer"
                onClick={handlePickFolder}
              />
              <button
                onClick={handlePickFolder}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded text-sm text-gray-300"
              >
                Browse
              </button>
            </div>
          </div>
        </div>

        {/* Progress */}
        {progress && (
          <div className="mt-4">
            <div className="h-1 bg-white/10 rounded">
              <div
                className="h-full bg-blue-500 rounded transition-all"
                style={{ width: `${(progress.done / Math.max(progress.total, 1)) * 100}%` }}
              />
            </div>
            <p className="text-xs text-gray-500 mt-1 text-center">{progress.done} / {progress.total}</p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 mt-6">
          <button
            onClick={closeDialog}
            className="flex-1 py-2 bg-white/5 hover:bg-white/10 rounded text-sm text-gray-300"
          >
            Cancel
          </button>
          <button
            onClick={handleExport}
            disabled={!destFolder || !!progress}
            className="flex-1 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded text-sm text-white font-medium"
          >
            {progress ? 'Exporting…' : 'Export'}
          </button>
        </div>
      </div>
    </div>
  )
}
