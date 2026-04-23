import { execFileSync } from 'child_process'
import path from 'path'
import os from 'os'
import fs from 'fs'

export function detectPhotosLibraryPath(): string {
  const defaultPath = path.join(os.homedir(), 'Pictures', 'Photos Library.photoslibrary')

  try {
    const plistPath = path.join(
      os.homedir(),
      'Library/Containers/com.apple.Photos/Data/Library/Preferences/com.apple.Photos.plist'
    )
    if (!fs.existsSync(plistPath)) return defaultPath

    const json = execFileSync('plutil', ['-convert', 'json', '-o', '-', plistPath], {
      encoding: 'utf8',
      timeout: 5000
    })
    const prefs = JSON.parse(json)

    const libPath =
      prefs.iPhotoLibraryPath ??
      prefs.RootDirectory ??
      prefs['IPXDefaultLibraryLocationBookmarkKey']

    if (libPath && fs.existsSync(libPath)) return libPath
  } catch {
    // fall through to default
  }

  return defaultPath
}

export function getPhotosDbPath(libraryPath: string): string {
  return path.join(libraryPath, 'database', 'Photos.sqlite')
}

export function getOriginalFilePath(libraryPath: string, directory: string, filename: string): string {
  return path.join(libraryPath, 'originals', directory, filename)
}

export function getThumbDir(): string {
  // Caller should use app.getPath('userData') + '/thumbnails'
  return 'thumbnails'
}

export function shardedThumbPath(userDataPath: string, photoId: string): string {
  const prefix = photoId.substring(0, 2).toLowerCase()
  return path.join(userDataPath, 'thumbnails', prefix, `${photoId}.jpg`)
}
