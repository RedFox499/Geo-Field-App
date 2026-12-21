import { getDb } from '../db/database';
import { apiFetch } from '../api/apiClient';

interface QueueRow {
  id: number;
  entity_type: 'borehole' | 'layer';
  entity_id: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: string;
}

interface BoreholePayload {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  total_depth: number;
  created_at: string;
  updated_at: string;
}

interface LayerPayload {
  id: string;
  borehole: string;
  lithology: string;
  depth_from: number;
  depth_to: number;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface SyncStats {
  boreholes_created: number;
  boreholes_updated: number;
  boreholes_skipped: number;
  boreholes_deleted: number;
  layers_created: number;
  layers_updated: number;
  layers_skipped: number;
  layers_deleted: number;
}

export interface SyncResult {
  pushed: boolean;
  stats: SyncStats | null;
}

let isSyncRunning = false;

const mapBoreholeRow = (row: Record<string, unknown>): BoreholePayload => {
  const updatedAt = String(row.updated_at);
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description ?? ''),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    total_depth: Number(row.total_depth ?? 0),
    created_at: updatedAt,
    updated_at: updatedAt,
  };
};

const mapLayerRow = (row: Record<string, unknown>): LayerPayload => {
  const updatedAt = String(row.updated_at);
  return {
    id: String(row.id),
    borehole: String(row.borehole_id),
    lithology: String(row.lithology_code),
    depth_from: Number(row.depth_from),
    depth_to: Number(row.depth_to),
    description: String(row.description ?? ''),
    created_at: updatedAt,
    updated_at: updatedAt,
  };
};

const markQueueSynced = (queueIds: number[]): void => {
  if (queueIds.length === 0) return;
  const db = getDb();
  const placeholders = queueIds.map(() => '?').join(', ');
  db.executeSync(
    `UPDATE sync_queue SET status = 'synced' WHERE id IN (${placeholders});`,
    queueIds
  );
};

export const syncPendingChanges = async (): Promise<SyncResult> => {
  if (isSyncRunning) {
    return { pushed: false, stats: null };
  }

  isSyncRunning = true;
  try {
    const db = getDb();
    const res = db.executeSync(
      `SELECT id, entity_type, entity_id, action, payload
       FROM sync_queue
       WHERE status = 'pending'
       ORDER BY id ASC;`
    );
    const pendingRows = (res.rows ?? []) as unknown as QueueRow[];

    if (pendingRows.length === 0) {
      return { pushed: false, stats: null };
    }

    const queueIds = pendingRows.map((r) => Number(r.id));

    // Схлопываем очередь: по каждому UUID остаётся только последнее действие
    const latestBoreholeAction = new Map<string, QueueRow>();
    const latestLayerAction = new Map<string, QueueRow>();

    for (const row of pendingRows) {
      if (row.entity_type === 'borehole') {
        latestBoreholeAction.set(String(row.entity_id), row);
      } else if (row.entity_type === 'layer') {
        latestLayerAction.set(String(row.entity_id), row);
      }
    }

    const boreholesMap = new Map<string, BoreholePayload>();
    const layers: LayerPayload[] = [];
    const deletedBoreholeIds = new Set<string>();
    const deletedLayerIds: string[] = [];

    const includeParentBorehole = (boreholeId: string): void => {
      if (deletedBoreholeIds.has(boreholeId) || boreholesMap.has(boreholeId)) return;
      const bhRes = db.executeSync('SELECT * FROM boreholes WHERE id = ? LIMIT 1;', [boreholeId]);
      const bhRow = bhRes.rows?.[0];
      if (bhRow) {
        boreholesMap.set(boreholeId, mapBoreholeRow(bhRow));
      }
    };

    // 1. Обрабатываем скважины
    for (const [id, entry] of latestBoreholeAction.entries()) {
      if (entry.action === 'DELETE') {
        deletedBoreholeIds.add(id);
      } else {
        includeParentBorehole(id);
      }
    }

    // 2. Обрабатываем слои
    for (const [id, entry] of latestLayerAction.entries()) {
      if (entry.action === 'DELETE') {
        deletedLayerIds.push(id);
        try {
          const parsed = JSON.parse(entry.payload) as { boreholeId?: string };
          if (parsed.boreholeId) {
            includeParentBorehole(parsed.boreholeId);
          }
        } catch {
          // игнорируем битый payload, ID слоя всё равно удалим
        }
      } else {
        const layerRes = db.executeSync(
          'SELECT * FROM stratigraphy_layers WHERE id = ? LIMIT 1;',
          [id]
        );
        const layerRow = layerRes.rows?.[0];
        if (!layerRow) continue; // слой уже удалён локально (например, каскадно со скважиной)

        const boreholeId = String(layerRow.borehole_id);
        if (deletedBoreholeIds.has(boreholeId)) continue;

        includeParentBorehole(boreholeId);
        layers.push(mapLayerRow(layerRow));
      }
    }

    const boreholes = Array.from(boreholesMap.values());
    const deletedBoreholeList = Array.from(deletedBoreholeIds);

    // Если остались только «осиротевшие» записи без реальных изменений — закрываем локально
    if (
      boreholes.length === 0 &&
      layers.length === 0 &&
      deletedBoreholeList.length === 0 &&
      deletedLayerIds.length === 0
    ) {
      markQueueSynced(queueIds);
      return { pushed: false, stats: null };
    }

    const response = await apiFetch('/api/v1/sync/push/', {
      method: 'POST',
      body: JSON.stringify({
        boreholes,
        layers,
        deleted_borehole_ids: deletedBoreholeList,
        deleted_layer_ids: deletedLayerIds,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Ошибка синхронизации (${response.status}): ${errText}`);
    }

    const stats = (await response.json()) as SyncStats;

    db.executeSync('BEGIN TRANSACTION;');
    try {
      markQueueSynced(queueIds);
      // Помечаем скважины как синхронизированные, только если их не правили во время запроса
      for (const bh of boreholes) {
        db.executeSync(
          'UPDATE boreholes SET is_synced = 1 WHERE id = ? AND updated_at = ?;',
          [bh.id, bh.updated_at]
        );
      }
      db.executeSync('COMMIT;');
    } catch (e) {
      db.executeSync('ROLLBACK;');
      throw e;
    }

    return { pushed: true, stats };
  } finally {
    isSyncRunning = false;
  }
};
