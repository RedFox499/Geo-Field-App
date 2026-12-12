import { getDb } from '../database';
import { LithologyItem } from '../../types/geology';

export const lithologyRepo = {
  getAll(): LithologyItem[] {
    const db = getDb();
    const res = db.executeSync('SELECT * FROM lithology_catalog ORDER BY name ASC;');
    const rows = res.rows ?? [];

    return rows.map((row) => ({
      code: String(row.code),
      name: String(row.name),
      colorHex: String(row.color_hex),
      patternType: String(row.pattern_type) as LithologyItem['patternType'],
    }));
  },
};