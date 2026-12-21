import * as Crypto from 'expo-crypto';
import { getDb } from '../database';
import { Borehole, BoreholeType, StratigraphyLayer, LithologyItem } from '../../types/geology';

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

  delete(id: string) : void {
    const db = getDb();
    const now = new Date().toISOString();

    db.executeSync('BEGIN TRANSACTION;');
    try {
      db.executeSync('DELETE FROM stratigraphy_layers WHERE borehole_id = ?;', 
      [id]);

      db.executeSync(`DELETE FROM boreholes WHERE id = ?;`, [id])

      db.executeSync(
      `INSERT INTO sync_queue (entity_type, entity_id, action, payload, status, created_at)
        VALUES ('borehole', ?, 'DELETE', ?, 'pending', ?);`,
      [id, JSON.stringify({id}), now]);

      db.executeSync('COMMIT');
    } catch(e) {
      db.executeSync('ROLLBACK');
      throw e;
    }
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

  getCatalog(): LithologyItem[] {
    const db = getDb();
    const res = db.executeSync('SELECT * FROM lithology_catalog ORDER BY name_en ASC;');
    const rows = res.rows ?? [];
    return rows.map((row) => ({
        code: String(row.code),
        nameEn: String(row.name_en),
        nameRu: String(row.name_ru),
        nameKk: String(row.name_kk),
        colorHex: String(row.color_hex),
        patternType: row.pattern_type as LithologyItem['patternType']
    }))

  },

  update(id: string, input: { name: string; description: string }): void {
    const db = getDb();
    const now = new Date().toISOString();

    db.executeSync('BEGIN TRANSACTION;');
    try {
      db.executeSync(
        `UPDATE boreholes SET name = ?, description = ?, is_synced = 0, updated_at = ? WHERE id = ?`,
        [input.name, input.description, now ,id]
      );

      db.executeSync(
       `INSERT INTO sync_queue (entity_type, entity_id, action, payload, status, created_at)
         VALUES ('borehole', ?, 'UPDATE', ?, 'pending', ?);`,
        [id, JSON.stringify({id, name: input.name, description: input.description, updatedAt: now}), now]
      );

      db.executeSync('COMMIT');
    } catch(e) {
      db.executeSync('ROLLBACK');
      throw e;
    }
  },

  deleteLayer(layerId: string, boreholeId: string): void {
    const db = getDb();
    const updatedAt = new Date().toISOString();

    db.executeSync('BEGIN TRANSACTION;');
    try {
      db.executeSync('DELETE FROM stratigraphy_layers WHERE id = ?', 
        [layerId]);
      db.executeSync(`
        UPDATE boreholes 
        SET total_depth = COALESCE((SELECT MAX(depth_to) 
        FROM stratigraphy_layers 
        WHERE borehole_id = ?), 0), 
          updated_at = ?, 
          is_synced = 0 
        WHERE id = ?;`,
        [boreholeId, updatedAt, boreholeId]);
      
      db.executeSync(
        `INSERT INTO sync_queue (entity_type, entity_id, action, payload, status, created_at)
         VALUES ('layer', ?, 'DELETE', ?, 'pending', ?);`,
        [layerId, JSON.stringify({id: layerId, boreholeId}), updatedAt]);

      db.executeSync('COMMIT')
    } catch(e) {
      db.executeSync('ROLLBACK');
      throw e;
    }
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