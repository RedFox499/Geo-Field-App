import * as Crypto from 'expo-crypto';
import { getDb } from '../database';
import { Borehole, BoreholeType, StratigraphyLayer } from '../../types/geology';

export interface CreateBoreholeInput {
  name: string;
  description?: string;
  type?: BoreholeType;
  latitude: number;
  longitude: number;
  totalDepth?: number;
}

export const boreholeRepo = {
  getAll(): Borehole[] {
    const db = getDb();
    const res = db.executeSync('SELECT * FROM boreholes ORDER BY updated_at DESC;');
    const rows = res.rows ?? [];

    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ''),
      type: String(row.type) as BoreholeType,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      totalDepth: Number(row.total_depth),
      updatedAt: String(row.updated_at),
      isSynced: Number(row.is_synced) === 1,
    }));
  },

  getById(id: string): Borehole | null {
    const db = getDb();
    const res = db.executeSync('SELECT * FROM boreholes WHERE id = ? LIMIT 1;', [id]);
    const row = res.rows?.[0];
    if (!row) return null;

    return {
      id: String(row.id),
      name: String(row.name),
      description: String(row.description ?? ''),
      type: String(row.type) as BoreholeType,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude),
      totalDepth: Number(row.total_depth),
      updatedAt: String(row.updated_at),
      isSynced: Number(row.is_synced) === 1,
    };
  },

  create(input: CreateBoreholeInput): Borehole {
    const db = getDb();
    const id = Crypto.randomUUID();
    const now = new Date().toISOString();

    const newBorehole: Borehole = {
      id,
      name: input.name,
      description: input.description ?? '',
      type: input.type ?? 'borehole',
      latitude: input.latitude,
      longitude: input.longitude,
      totalDepth: input.totalDepth ?? 0,
      updatedAt: now,
      isSynced: false,
    };

    // Атомарная запись в таблицу скважин и в очередь синхронизации
    db.executeSync('BEGIN TRANSACTION;');
    try {
      db.executeSync(
        `INSERT INTO boreholes (id, name, description, type, latitude, longitude, total_depth, updated_at, is_synced)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0);`,
        [
          newBorehole.id,
          newBorehole.name,
          newBorehole.description,
          newBorehole.type,
          newBorehole.latitude,
          newBorehole.longitude,
          newBorehole.totalDepth,
          newBorehole.updatedAt,
        ]
      );

      db.executeSync(
        `INSERT INTO sync_queue (entity_type, entity_id, action, payload, status, created_at)
         VALUES ('borehole', ?, 'CREATE', ?, 'pending', ?);`,
        [newBorehole.id, JSON.stringify(newBorehole), now]
      );

      db.executeSync('COMMIT;');
    } catch (e) {
      db.executeSync('ROLLBACK;');
      throw e;
    }

    return newBorehole;
  },

  getLayers(boreholeId: string): StratigraphyLayer[] {
    const db = getDb();
    const res = db.executeSync(
      'SELECT * FROM stratigraphy_layers WHERE borehole_id = ? ORDER BY depth_from ASC;',
      [boreholeId]
    );
    const rows = res.rows ?? [];

    return rows.map((row) => ({
      id: String(row.id),
      boreholeId: String(row.borehole_id),
      depthFrom: Number(row.depth_from),
      depthTo: Number(row.depth_to),
      lithologyCode: String(row.lithology_code),
      description: String(row.description ?? ''),
      updatedAt: String(row.updated_at),
    }));
  },

  addLayer(input: Omit<StratigraphyLayer, 'id' | 'updatedAt'>): StratigraphyLayer {
    const db = getDb();
    const id = Crypto.randomUUID();
    const now = new Date().toISOString();

    const layer: StratigraphyLayer = {
      ...input,
      id,
      updatedAt: now,
    };

    db.executeSync('BEGIN TRANSACTION;');
    try {
      db.executeSync(
        `INSERT INTO stratigraphy_layers (id, borehole_id, depth_from, depth_to, lithology_code, description, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?);`,
        [
          layer.id,
          layer.boreholeId,
          layer.depthFrom,
          layer.depthTo,
          layer.lithologyCode,
          layer.description,
          layer.updatedAt,
        ]
      );

      // Обновляем общую глубину скважины, если новый слой глубже текущего забоя
      db.executeSync(
        `UPDATE boreholes
         SET total_depth = MAX(total_depth, ?), updated_at = ?, is_synced = 0
         WHERE id = ?;`,
        [layer.depthTo, now, layer.boreholeId]
      );

      db.executeSync(
        `INSERT INTO sync_queue (entity_type, entity_id, action, payload, status, created_at)
         VALUES ('layer', ?, 'CREATE', ?, 'pending', ?);`,
        [layer.id, JSON.stringify(layer), now]
      );

      db.executeSync('COMMIT;');
    } catch (e) {
      db.executeSync('ROLLBACK;');
      throw e;
    }

    return layer;
  },

  getPendingSyncCount(): number {
    const db = getDb();
    const res = db.executeSync("SELECT COUNT(*) as cnt FROM sync_queue WHERE status = 'pending';");
    return Number(res.rows?.[0]?.cnt ?? 0);
  },
};