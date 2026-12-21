import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Canvas, Rect, Line, Circle, Group, vec } from '@shopify/react-native-skia';
import { StratigraphyLayer, LithologyItem } from '../types/geology';
import { useTheme } from '../theme/ThemeContext';
import { useTranslation } from 'react-i18next';
import { AppLanguage } from '../i18n';
import { getLithologyName } from '../db/repositories/lithologyRepo';

interface Props {
  layers: StratigraphyLayer[];
  catalogMap: Record<string, LithologyItem>;
  totalDepth: number;
}



// Геометрические константы колонки в пикселях
const COLUMN_WIDTH = 96;
const MIN_CANVAS_HEIGHT = 180;
const MAX_CANVAS_HEIGHT = 420;
const PIXELS_PER_METER = 28; 
const TOP_PADDING = 12;
const BOTTOM_PADDING = 16;

// Описатель одного рассчитанного прямоугольника слоя на холсте
interface RenderedLayer {
  id: string;
  y: number;
  height: number;
  depthFrom: number;
  depthTo: number;
  colorHex: string;
  patternType: LithologyItem['patternType'];
  code: string;
  name: string;
}


const renderPattern = (item: RenderedLayer) => {
    if (item.patternType == 'solid') { return null; }
    const elements: React.ReactNode[] = [];
    for (let py = item.y + 6; py <= item.y + item.height - 4; py += 10)
        for (let px = 8; px <= COLUMN_WIDTH - 8; px += 14)
            if (item.patternType === 'dots')
                elements.push(<Circle 
                    key={`${item.id}-${px}-${py}`}
                    cx={px}
                    cy={py}
                    r={1.3}
                    color="rgba(15,23,42,0.45"
                />)
            else if (item.patternType === 'dashes')
                elements.push(<Line 
                    key={`${item.id}-${px}-${py}`}
                    p1 = {vec(px,py)}
                    p2 = {vec(px + 7, py)}
                    strokeWidth={1.3}
                    color="rgba(15, 23, 42, 0.45)"
                />)
    return elements;
}



export const StratigraphyColumn: React.FC<Props> = ({
  layers,
  catalogMap,
  totalDepth,
}) => {

  const { t, i18n } = useTranslation();
  const currentLang = i18n.language as AppLanguage;

  const LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: 'kk', label: 'Қазақша' },
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  ];

  const { colors } = useTheme();

  const rawHeight = totalDepth * PIXELS_PER_METER;
  const drawableHeight = Math.min(MAX_CANVAS_HEIGHT, Math.max(MIN_CANVAS_HEIGHT, rawHeight));
  const canvasHeight = drawableHeight + TOP_PADDING + BOTTOM_PADDING
  const scale = totalDepth > 0 ? drawableHeight / totalDepth : PIXELS_PER_METER;


  const renderedLayers: RenderedLayer[] = useMemo(() => {
    return layers.map((layer) => {
        const y = TOP_PADDING + layer.depthFrom * scale;
        const height = (layer.depthTo - layer.depthFrom) * scale;
        const lith = catalogMap[layer.lithologyCode];

        return {
            id: layer.id,
            y,
            height,
            depthFrom: layer.depthFrom,
            depthTo: layer.depthTo,
            colorHex: lith?.colorHex ?? '#94a3b8',
            patternType: lith?.patternType ?? 'solid',
            code: layer.lithologyCode,
            name: getLithologyName(lith, i18n.language) || layer.lithologyCode,
        };
    });
  }, [layers, catalogMap, scale]);

 
  

  if (layers.length === 0 || totalDepth <= 0) {
    return null;
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {t('statigraphyColumn.title')}
        </Text>
        <Text style={[styles.scaleText, { color: colors.textSecondary }]}>
          {t('statigraphyColumn.depth')}: {totalDepth.toFixed(2)} м
        </Text>
      </View>

      <View style={styles.diagramRow}>
        {/* Левая шкала глубин (нативный Text поверх координат Y) */}
        <View style={[styles.depthAxis, { height: canvasHeight }]}>
          {/* Отметка устья 0.0 м */}
          <Text
            style={[
              styles.axisLabel,
              { color: colors.textSecondary, top: TOP_PADDING - 7 },
            ]}
          >
            0.0 м
          </Text>

          {/* Отметки подошвы каждого слоя */}
          {renderedLayers.map((item) => (
            <Text
              key={`depth-${item.id}`}
              style={[
                styles.axisLabel,
                { color: colors.textSecondary, top: item.y + item.height - 7 },
              ]}
            >
              {item.depthTo.toFixed(1)} м
            </Text>
          ))}
        </View>

        {/* Центральный GPU-холст Skia */}
        <Canvas style={{ width: COLUMN_WIDTH, height: canvasHeight }}>
          {renderedLayers.map((item) => (
            <Group key={item.id}>
              {/* 1. Фоновая заливка породы */}
              <Rect
                x={0}
                y={item.y}
                width={COLUMN_WIDTH}
                height={item.height}
                color={item.colorHex}
              />

              {renderPattern(item)}

              {/* 3. Чёткая рамка вокруг интервала */}
              <Rect
                x={0.5}
                y={item.y}
                width={COLUMN_WIDTH - 1}
                height={item.height}
                color="#1e293b"
                style="stroke"
                strokeWidth={1.2}
              />
            </Group>
          ))}
        </Canvas>

        {/* Правая колонка с индексами пород */}
        <View style={[styles.labelsAxis, { height: canvasHeight }]}>
          {renderedLayers.map((item) => {
            // Прячем подпись, если слой слишком тонкий (< 16px), чтобы текст не слипался
            if (item.height < 16) return null;

            return (
              <View
                key={`lbl-${item.id}`}
                style={[
                  styles.layerTag,
                  { top: item.y + item.height / 2 - 9 },
                ]}
              >
                <Text
                  style={[styles.layerCodeText, { color: colors.textPrimary }]}
                  numberOfLines={1}
                >
                  {item.name}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  scaleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  diagramRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  depthAxis: {
    width: 58,
    position: 'relative',
    marginRight: 8,
  },
  axisLabel: {
    position: 'absolute',
    right: 0,
    fontSize: 11,
    fontWeight: '600',
  },
  labelsAxis: {
    flex: 1,
    position: 'relative',
    marginLeft: 10,
  },
  layerTag: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  layerCodeText: {
    fontSize: 12,
    fontWeight: '600',
  },
});