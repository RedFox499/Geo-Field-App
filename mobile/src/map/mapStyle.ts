import { File, Paths } from 'expo-file-system';
import type { StyleSpecification } from '@maplibre/maplibre-react-native';

export const OFFLINE_MBTILES_FILENAME = 'field_area.mbtiles';

export interface ActiveMapSource {
  isOffline: boolean;
  style: string | StyleSpecification;
}

export const resolveMapStyle = async (
  themeMode: 'dark' | 'light'
): Promise<ActiveMapSource> => {
  const mbtilesFile = new File(Paths.document, OFFLINE_MBTILES_FILENAME);

  if (mbtilesFile.exists) {
    const rawPath = mbtilesFile.uri.replace('file://', '');

    return {
      isOffline: true,
      style: {
        version: 8,
        name: 'Offline MBTiles',
        sources: {
          'offline-source': {
            type: 'raster',
            url: `mbtiles://${rawPath}`,
            tileSize: 256,
          },
        },
        layers: [
          {
            id: 'offline-raster-layer',
            type: 'raster',
            source: 'offline-source',
          },
        ],
      },
    };
  }

  const onlineUrl =
    themeMode === 'dark'
      ? 'https://tiles.openfreemap.org/styles/dark'
      : 'https://tiles.openfreemap.org/styles/liberty';

  return {
    isOffline: false,
    style: onlineUrl,
  };
};