import { spawn, ChildProcess } from 'child_process'
import { BrowserWindow } from 'electron'

let ollamaProcess: ChildProcess | null = null

async function isOllamaRunning(): Promise<boolean> {
  try {
    const res = await fetch('http://localhost:11434/api/tags', {
      signal: AbortSignal.timeout(2000)
    })
    return res.ok
  } catch {
    return false
  }
}

async function waitForOllama(maxMs = 15000): Promise<boolean> {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    if (await isOllamaRunning()) return true
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

async function isPulled(model: string): Promise<boolean> {
  try {
    const res = await fetch('http://localhost:11434/api/tags', { signal: AbortSignal.timeout(3000) })
    const json = await res.json()
    return (json.models ?? []).some((m: { name: string }) => m.name === model || m.name.startsWith(model + ':'))
  } catch {
    return false
  }
}

async function pullModel(model: string, win: BrowserWindow): Promise<void> {
  return new Promise((resolve) => {
    const proc = spawn('ollama', ['pull', model], { stdio: 'pipe' })
    let lastPct = -1

    proc.stdout?.on('data', (chunk: Buffer) => {
      const line = chunk.toString()
      const match = line.match(/(\d+)%/)
      if (match) {
        const pct = parseInt(match[1])
        if (pct !== lastPct) {
          lastPct = pct
          win.webContents.send('ollama:pullProgress', { model, pct })
        }
      }
    })

    proc.on('close', () => resolve())
    proc.on('error', () => resolve())
  })
}

export async function startOllama(win: BrowserWindow): Promise<void> {
  const running = await isOllamaRunning()

  if (!running) {
    console.log('[Ollama] Starting ollama serve...')
    ollamaProcess = spawn('ollama', ['serve'], {
      detached: false,
      stdio: 'ignore'
    })
    ollamaProcess.unref()

    const started = await waitForOllama()
    if (!started) {
      console.error('[Ollama] Failed to start within 15s')
      return
    }
    console.log('[Ollama] Server ready')
  } else {
    console.log('[Ollama] Already running')
  }

  // Pull nomic-embed-text if not available
  const embedReady = await isPulled('nomic-embed-text')
  if (!embedReady) {
    console.log('[Ollama] Pulling nomic-embed-text...')
    win.webContents.send('ollama:pullProgress', { model: 'nomic-embed-text', pct: 0 })
    await pullModel('nomic-embed-text', win)
    console.log('[Ollama] nomic-embed-text ready')
  }

  win.webContents.send('ollama:ready')
}

export function stopOllama(): void {
  if (ollamaProcess) {
    ollamaProcess.kill()
    ollamaProcess = null
  }
}
