export type BoreholeType = 'borehole' | 'pit' | 'outcrop'; // скважина, шурф, обнажение

export interface LithologyItem {
  code: string;        // Например: "Q_III", "N1_s"
  name: string;        // Например: "Суглинок", "Известняк"
  colorHex: string;    // Заливка по ГОСТу
  patternType: 'dots' | 'dashes' | 'bricks' | 'crosses' | 'solid';
}

export interface StratigraphyLayer {
  id: string;          // UUIDv4
  boreholeId: string;
  depthFrom: number;   // Z_от (м)
  depthTo: number;     // Z_до (м)
  lithologyCode: string;
  description: string;
  updatedAt: string;   // ISO UTC timestamp
}

export interface Borehole {
  id: string;          // UUIDv4
  name: string;        // Например: "Скв. 14-Б"
  description: string; // Краткое описание для Callout и паспорта
  type: BoreholeType;
  latitude: number;    // WGS 84
  longitude: number;   // WGS 84
  totalDepth: number;  // Общая глубина (м)
  updatedAt: string;   // ISO UTC timestamp
  isSynced: boolean;
}