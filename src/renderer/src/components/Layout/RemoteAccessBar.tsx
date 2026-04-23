import React, { useState, useEffect } from 'react'

export function RemoteAccessBar(): React.ReactElement | null {
  const [url, setUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (!window.photoAPI?.onServerUrl) return
    const unsub = window.photoAPI.onServerUrl((u) => setUrl(u))
    return unsub
  }, [])

  if (!url || dismissed) return null

  const copy = () => {
    navigator.clipboard.writeText(url)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="flex items-center gap-3 px-4 py-2 bg-blue-900/40 border-b border-blue-500/20 text-sm no-drag">
      <span className="text-blue-400 text-xs">🌐 Remote access:</span>
      <code className="text-blue-300 font-mono text-xs bg-blue-900/40 px-2 py-0.5 rounded select-text">
        {url}
      </code>
      <button
        onClick={copy}
        className="text-xs text-blue-400 hover:text-white transition-colors"
      >
        {copied ? '✓ Copied' : 'Copy'}
      </button>
      <span className="text-blue-600 text-xs ml-1">Open this URL on any device on your network</span>
      <button
        onClick={() => setDismissed(true)}
        className="ml-auto text-blue-600 hover:text-blue-300 text-xs"
      >
        ✕
      </button>
    </div>
  )
}
