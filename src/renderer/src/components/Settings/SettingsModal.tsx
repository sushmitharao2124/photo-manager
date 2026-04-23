import React, { useState, useEffect } from 'react'
import { useSearchStore } from '../../store/useSearchStore'

interface Props {
  onClose: () => void
}

export function SettingsModal({ onClose }: Props): React.ReactElement {
  const { vllmConnected } = useSearchStore()
  const [baseUrl, setBaseUrl] = useState('http://localhost:11434')
  const [embModel, setEmbModel] = useState('nomic-embed-text')
  const [visModel, setVisModel] = useState('gemma4:26b')
  const [cacheSize, setCacheSize] = useState(0)
  const [dbSize, setDbSize] = useState(0)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.photoAPI.getVllmConfig?.().then((cfg) => {
      if (cfg) {
        setBaseUrl(cfg.baseUrl || baseUrl)
        setEmbModel(cfg.embeddingModel || embModel)
        setVisModel(cfg.visionModel || visModel)
      }
    }).catch(() => {})
    window.photoAPI.getCacheSize?.().then((s) => setCacheSize(s ?? 0)).catch(() => {})
    window.photoAPI.getDbSize?.().then((s) => setDbSize(s ?? 0)).catch(() => {})
  }, [])

  const handleSave = async (): Promise<void> => {
    await window.photoAPI.setVllmConfig?.({ baseUrl, embeddingModel: embModel, visionModel: visModel })
    setSaved(true)
    setTimeout(() => setSaved(false), 2000)
  }

  const handleClearCache = async (): Promise<void> => {
    await window.photoAPI.clearCache?.()
    window.photoAPI.getCacheSize?.().then((s) => setCacheSize(s ?? 0)).catch(() => {})
  }

  const fmt = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60" onClick={onClose}>
      <div
        className="bg-surface-900 border border-white/10 rounded-xl w-[480px] max-h-[80vh] overflow-y-auto p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-white font-semibold text-lg">Settings</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* AI / vLLM */}
        <section className="mb-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">AI Server (vLLM)</p>
          <div className="flex items-center gap-2 mb-3">
            <div className={`w-2 h-2 rounded-full ${vllmConnected ? 'bg-green-500' : 'bg-gray-600'}`} />
            <span className="text-xs text-gray-400">{vllmConnected ? 'Connected' : 'Not connected'}</span>
          </div>
          <label className="block text-xs text-gray-400 mb-1">Server URL</label>
          <input
            className="w-full bg-surface-800 border border-white/10 rounded px-3 py-1.5 text-sm text-white mb-2 focus:outline-none focus:border-blue-500"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="http://localhost:8000"
          />
          <label className="block text-xs text-gray-400 mb-1">Embedding Model</label>
          <input
            className="w-full bg-surface-800 border border-white/10 rounded px-3 py-1.5 text-sm text-white mb-2 focus:outline-none focus:border-blue-500"
            value={embModel}
            onChange={(e) => setEmbModel(e.target.value)}
          />
          <label className="block text-xs text-gray-400 mb-1">Vision Model</label>
          <input
            className="w-full bg-surface-800 border border-white/10 rounded px-3 py-1.5 text-sm text-white mb-3 focus:outline-none focus:border-blue-500"
            value={visModel}
            onChange={(e) => setVisModel(e.target.value)}
          />
          <button
            onClick={handleSave}
            className="px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-sm rounded transition-colors"
          >
            {saved ? 'Saved!' : 'Save'}
          </button>
        </section>

        {/* Storage */}
        <section className="mb-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Storage</p>
          <div className="flex justify-between text-sm text-gray-300 mb-1">
            <span>Thumbnail cache</span><span>{fmt(cacheSize)}</span>
          </div>
          <div className="flex justify-between text-sm text-gray-300 mb-3">
            <span>Index database</span><span>{fmt(dbSize)}</span>
          </div>
          <button
            onClick={handleClearCache}
            className="px-4 py-1.5 bg-surface-700 hover:bg-surface-600 text-white text-sm rounded transition-colors"
          >
            Clear thumbnail cache
          </button>
        </section>
      </div>
    </div>
  )
}
