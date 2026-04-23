export interface Photo {
  id: string
  file_path: string
  source: 'photos-library' | 'folder'
  source_id: string | null
  file_mtime: number
  file_size: number
  width: number | null
  height: number | null
  date_taken: number | null
  latitude: number | null
  longitude: number | null
  camera_make: string | null
  camera_model: string | null
  lens_model: string | null
  aperture: number | null
  iso: number | null
  shutter_speed: number | null
  focal_length: number | null
  is_favorite: number
  user_rating: number
  user_flag: 'pick' | 'reject' | null
  thumb_path: string | null
  ai_caption: string | null
  tags_json: string | null
  indexed_at: number
}

export interface Album {
  id: string
  title: string
  kind: 'smart' | 'regular' | 'import'
  source: 'photos-library' | 'user' | null
  source_id: string | null
  rules_json: string | null
  created_at: number
  photo_count?: number
}

export interface SmartAlbumRule {
  field: 'date_taken' | 'camera_model' | 'user_rating' | 'user_flag' | 'latitude' | 'is_favorite' | 'ai_caption'
  op: 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'contains' | 'is_null' | 'not_null'
  value?: string | number
}

export interface PhotoQueryOptions {
  albumId?: string
  search?: string
  dateFrom?: number
  dateTo?: number
  ratingMin?: number
  flag?: 'pick' | 'reject'
  isFavorite?: boolean
  hasGPS?: boolean
  cameraModel?: string
  source?: string
  sourcePath?: string
  limit: number
  offset: number
  sortBy: 'date_taken' | 'user_rating' | 'file_path' | 'indexed_at'
  sortDir: 'ASC' | 'DESC'
}

export interface IndexProgress {
  phase: 'metadata' | 'thumbnails' | 'embeddings'
  processed: number
  total: number
  currentFile?: string
}

export interface ExportOptions {
  photoIds: string[]
  format: 'jpeg' | 'png' | 'webp' | 'original'
  quality: number
  maxDimension?: number
  stripExif: boolean
  filenameTemplate: string
  destFolder: string
  tripId?: string
  cityFilter?: string
  qualityMin?: number
  excludeDuplicates?: boolean
}

export interface VllmStatus {
  connected: boolean
  model: string | null
  error: string | null
}

export interface Source {
  id: string
  kind: 'photos-library' | 'folder'
  path: string
  label: string
  photo_count: number
  last_synced: number | null
}
