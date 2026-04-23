import Database from 'better-sqlite3'

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);

    CREATE TABLE IF NOT EXISTS photos (
      id TEXT PRIMARY KEY,
      file_path TEXT UNIQUE NOT NULL,
      source TEXT NOT NULL,
      source_id TEXT,
      file_mtime INTEGER,
      file_size INTEGER,
      width INTEGER,
      height INTEGER,
      date_taken INTEGER,
      latitude REAL,
      longitude REAL,
      city TEXT,
      country TEXT,
      camera_make TEXT,
      camera_model TEXT,
      lens_model TEXT,
      aperture REAL,
      iso INTEGER,
      shutter_speed REAL,
      focal_length REAL,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      user_rating INTEGER NOT NULL DEFAULT 0,
      user_flag TEXT,
      thumb_path TEXT,
      clip_embedding BLOB,
      ai_caption TEXT,
      tags_json TEXT,
      quality_score REAL,
      quality_issues TEXT,
      trip_id TEXT,
      duplicate_group_id TEXT,
      indexed_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      start_date INTEGER,
      end_date INTEGER,
      latitude REAL,
      longitude REAL,
      city TEXT,
      country TEXT,
      photo_count INTEGER DEFAULT 0,
      cover_photo_id TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS geocode_cache (
      lat_lon TEXT PRIMARY KEY,
      city TEXT,
      country TEXT,
      cached_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS albums (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      source TEXT,
      source_id TEXT,
      rules_json TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS album_photos (
      album_id TEXT NOT NULL,
      photo_id TEXT NOT NULL,
      PRIMARY KEY (album_id, photo_id)
    );

    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      path TEXT NOT NULL,
      label TEXT NOT NULL,
      last_synced INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_photos_date ON photos(date_taken);
    CREATE INDEX IF NOT EXISTS idx_photos_source ON photos(source);
    CREATE INDEX IF NOT EXISTS idx_photos_rating ON photos(user_rating);
    CREATE INDEX IF NOT EXISTS idx_photos_flag ON photos(user_flag);
    CREATE INDEX IF NOT EXISTS idx_photos_favorite ON photos(is_favorite);
    CREATE INDEX IF NOT EXISTS idx_photos_location ON photos(latitude, longitude)
      WHERE latitude IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_photos_trip ON photos(trip_id);
    CREATE INDEX IF NOT EXISTS idx_photos_city ON photos(city);
    CREATE INDEX IF NOT EXISTS idx_photos_quality ON photos(quality_score);
    CREATE INDEX IF NOT EXISTS idx_photos_dupgroup ON photos(duplicate_group_id);
    CREATE INDEX IF NOT EXISTS idx_ap_photo ON album_photos(photo_id);

    CREATE VIRTUAL TABLE IF NOT EXISTS photos_fts USING fts5(
      id UNINDEXED,
      ai_caption,
      tags_json,
      camera_model,
      content=photos,
      content_rowid=rowid
    );
  `)

  const ver = db.prepare('SELECT version FROM schema_version').get() as { version: number } | undefined
  if (!ver) {
    db.prepare('INSERT INTO schema_version VALUES (2)').run()
    seedBuiltinAlbums(db)
  } else if (ver.version < 2) {
    // Migrate from v1 to v2: add missing columns
    const tableInfo = db.prepare("PRAGMA table_info(photos)").all() as { name: string }[]
    const columns = new Set(tableInfo.map((c) => c.name))

    const columnsToAdd = [
      { name: 'city', type: 'TEXT' },
      { name: 'country', type: 'TEXT' },
      { name: 'quality_score', type: 'REAL' },
      { name: 'quality_issues', type: 'TEXT' },
      { name: 'trip_id', type: 'TEXT' },
      { name: 'duplicate_group_id', type: 'TEXT' }
    ]

    for (const col of columnsToAdd) {
      if (!columns.has(col.name)) {
        db.exec(`ALTER TABLE photos ADD COLUMN ${col.name} ${col.type}`)
      }
    }

    // Add missing indexes
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_photos_trip ON photos(trip_id);
      CREATE INDEX IF NOT EXISTS idx_photos_city ON photos(city);
      CREATE INDEX IF NOT EXISTS idx_photos_quality ON photos(quality_score);
      CREATE INDEX IF NOT EXISTS idx_photos_dupgroup ON photos(duplicate_group_id);
    `)

    // Create missing tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS trips (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        start_date INTEGER,
        end_date INTEGER,
        latitude REAL,
        longitude REAL,
        city TEXT,
        country TEXT,
        photo_count INTEGER DEFAULT 0,
        cover_photo_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS geocode_cache (
        lat_lon TEXT PRIMARY KEY,
        city TEXT,
        country TEXT,
        cached_at INTEGER NOT NULL
      );
    `)

    db.prepare('UPDATE schema_version SET version = 2').run()
    seedBuiltinAlbums(db)
  }
}

function seedBuiltinAlbums(db: Database.Database): void {
  const now = Date.now()
  const albums = [
    { id: 'builtin-favorites', title: 'Favorites', kind: 'smart', rules_json: JSON.stringify([{ field: 'is_favorite', op: 'eq', value: 1 }]) },
    { id: 'builtin-picks', title: 'Picks', kind: 'smart', rules_json: JSON.stringify([{ field: 'user_flag', op: 'eq', value: 'pick' }]) },
    { id: 'builtin-rejects', title: 'Rejects', kind: 'smart', rules_json: JSON.stringify([{ field: 'user_flag', op: 'eq', value: 'reject' }]) },
    { id: 'builtin-unrated', title: 'Unrated', kind: 'smart', rules_json: JSON.stringify([{ field: 'user_rating', op: 'eq', value: 0 }]) },
    { id: 'builtin-gps', title: 'With Location', kind: 'smart', rules_json: JSON.stringify([{ field: 'latitude', op: 'not_null' }]) },
    { id: 'builtin-5star', title: '5 Stars', kind: 'smart', rules_json: JSON.stringify([{ field: 'user_rating', op: 'eq', value: 5 }]) },
    { id: 'builtin-duplicates', title: 'Duplicates', kind: 'smart', rules_json: JSON.stringify([{ field: 'duplicate_group_id', op: 'not_null' }]) },
    { id: 'builtin-blurry', title: 'Blurry / Low Quality', kind: 'smart', rules_json: JSON.stringify([{ field: 'quality_score', op: 'lt', value: 0.35 }]) },
    { id: 'builtin-best', title: 'Best Shots', kind: 'smart', rules_json: JSON.stringify([{ field: 'quality_score', op: 'gte', value: 0.8 }]) }
  ]
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO albums (id, title, kind, source, rules_json, created_at) VALUES (?, ?, ?, NULL, ?, ?)'
  )
  for (const a of albums) {
    stmt.run(a.id, a.title, a.kind, a.rules_json, now)
  }
}
