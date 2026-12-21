import { getDb } from '../database';
import { LithologyItem } from '../../types/geology';

export const getLithologyName = (
  lith: LithologyItem | null | undefined,
  lang: string = 'ru'
): string => {

  if (!lith) return '';
  if (lang.startsWith('en')) return lith.nameEn || lith.nameRu;
  if (lang.startsWith('kk')) return lith.nameKk || lith.nameRu;
  return lith.nameRu;
};

export const lithologyRepo = {
  getAll(): LithologyItem[] {
    const db = getDb();
    const res = db.executeSync('SELECT * FROM lithology_catalog ORDER BY name_en ASC;');
    const rows = res.rows ?? [];

    return rows.map((row) => ({
      code: String(row.code),
      nameRu: String(row.name_ru ?? ''),
      nameEn: String(row.name_en ?? ''),
      nameKk: String(row.name_kk ?? ''),
      colorHex: String(row.color_hex),
      patternType: String(row.pattern_type) as LithologyItem['patternType'],
    }));
  },
};
