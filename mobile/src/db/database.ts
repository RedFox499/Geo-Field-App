import { open, DB } from '@op-engineering/op-sqlite';

let dbInstance: DB | null = null;

export const getDb = (): DB => {
  if (!dbInstance) {
    dbInstance = open({ name: 'geology_field.sqlite' });
  }
  return dbInstance;
};

export const initDatabase = (): void => {
  const db = getDb();

  // Включаем проверку внешних ключей в SQLite
  db.executeSync('PRAGMA foreign_keys = ON;');

  // 1. Справочник литологии (породы по ГОСТу)
  db.executeSync(`
    CREATE TABLE IF NOT EXISTS lithology_catalog (
      code TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      color_hex TEXT NOT NULL,
      pattern_type TEXT NOT NULL
    );
  `);

  // 2. Выработки / Скважины
  db.executeSync(`
    CREATE TABLE IF NOT EXISTS boreholes (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      type TEXT NOT NULL DEFAULT 'borehole',
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      total_depth REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      is_synced INTEGER NOT NULL DEFAULT 0
    );
  `);

  // 3. Стратиграфические слои (интервалы глубин)
  db.executeSync(`
    CREATE TABLE IF NOT EXISTS stratigraphy_layers (
      id TEXT PRIMARY KEY NOT NULL,
      borehole_id TEXT NOT NULL,
      depth_from REAL NOT NULL,
      depth_to REAL NOT NULL,
      lithology_code TEXT NOT NULL,
      description TEXT DEFAULT '',
      updated_at TEXT NOT NULL,
      FOREIGN KEY (borehole_id) REFERENCES boreholes(id) ON DELETE CASCADE,
      FOREIGN KEY (lithology_code) REFERENCES lithology_catalog(code)
    );
  `);

  // 4. Очередь оффлайн-синхронизации (Outbox)
  db.executeSync(`
    CREATE TABLE IF NOT EXISTS sync_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity_type TEXT NOT NULL,   -- 'borehole' | 'layer'
      entity_id TEXT NOT NULL,     -- UUID записи
      action TEXT NOT NULL,        -- 'CREATE' | 'UPDATE' | 'DELETE'
      payload TEXT NOT NULL,       -- JSON-снимок объекта на момент изменения
      status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'synced' | 'error'
      created_at TEXT NOT NULL
    );
  `);

  seedDefaultLithology(db);
};

// Наполняем базовый справочник пород, если таблица пустая
const seedDefaultLithology = (db: DB): void => {
  const res = db.executeSync('SELECT COUNT(*) as cnt FROM lithology_catalog;');
  const count = Number(res.rows?.[0]?.cnt ?? 0);
  if (count > 0) return;

  const defaultRocks = [
    ['Q_soil', 'Почвенно-растительный слой', '#5D4037', 'solid'],
    ['Q_loam', 'Суглинок', '#D7A86E', 'dashes'],
    ['Q_clay', 'Глина', '#8D6E63', 'dashes'],
    ['Q_sand', 'Песок кварцевый', '#FDE047', 'dots'],
    ['C_lmst', 'Известняк', '#93C5FD', 'bricks'],
    ['PR_grn', 'Гранит', '#FDA4AF', 'crosses'],
  ];

  for (const [code, name, colorHex, patternType] of defaultRocks) {
    db.executeSync(
      'INSERT INTO lithology_catalog (code, name, color_hex, pattern_type) VALUES (?, ?, ?, ?);',
      [code, name, colorHex, patternType]
    );
  }
};