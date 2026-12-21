export type BoreholeType = 'borehole' | 'pit' | 'outcrop'; // скважина, шурф, обнажение

export interface LithologyItem {
  code: string;       
  nameRu: string;  
  nameEn: string;
  nameKk: string;   
  colorHex: string;    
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
  name: string;       
  description: string; 
  type: BoreholeType;
  latitude: number;    // WGS 84
  longitude: number;   // WGS 84
  totalDepth: number;  // Общая глубина (м)
  updatedAt: string;   // ISO UTC timestamp
  isSynced: boolean;
}