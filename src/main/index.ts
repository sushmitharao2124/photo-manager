import { app, BrowserWindow, protocol, shell } from 'electron'
import path from 'path'
import fs from 'fs'
import { registerIpcHandlers } from './ipc/handlers'
import { getDb } from './db/queries'
import { startApiServer, getLocalIP } from './server/api'
import { startOllama, stopOllama } from './services/ollama-spawner'

const MIME_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  tiff: 'image/tiff',
  tif: 'image/tiff',
  bmp: 'image/bmp',
  avif: 'image/avif'
}

// Register custom photo:// protocol BEFORE app is ready
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'photo',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    titleBarStyle: 'hiddenInset',
    backgroundColor: '#141414',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  // Cmd+Alt+I toggles DevTools
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.meta && input.alt && input.key === 'i') {
      win.webContents.toggleDevTools()
    }
  })

  return win
}

app.whenReady().then(() => {
  // Initialize DB
  getDb()

  // Handle photo:// protocol for serving local image files
  protocol.handle('photo', async (request) => {
    const url = new URL(request.url)
    const filePath = decodeURIComponent(url.pathname)

    try {
      const data = fs.readFileSync(filePath)
      const ext = path.extname(filePath).toLowerCase().slice(1)
      const contentType = MIME_TYPES[ext] ?? 'image/jpeg'
      return new Response(data, { headers: { 'Content-Type': contentType } })
    } catch {
      // Return transparent 1x1 PNG placeholder
      const placeholder = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
        'base64'
      )
      return new Response(placeholder, { headers: { 'Content-Type': 'image/png' } })
    }
  })

  const win = createWindow()
  registerIpcHandlers(win)

  // Start Ollama and pull required models in the background
  win.webContents.once('did-finish-load', () => {
    startOllama(win).catch((e) => console.error('[Ollama] startup error:', e))
  })

  // Start HTTP API server for remote browser access
  const rendererDist = path.join(__dirname, '../renderer')
  const port = startApiServer(rendererDist, 9876)
  // Send the remote URL to the renderer so it can display it
  win.webContents.once('did-finish-load', () => {
    win.webContents.send('server:url', `http://${getLocalIP()}:${port}`)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  stopOllama()
  if (process.platform !== 'darwin') app.quit()
})
