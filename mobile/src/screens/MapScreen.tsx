import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { Modal, TextInput, Animated} from 'react-native';

import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import {
  Map as MapLibreMap,
  Camera,
  Marker,
  Layer,
  GeoJSONSource,

  UserLocation,
  type CameraRef,
} from '@maplibre/maplibre-react-native';

import { useTheme } from '../theme/ThemeContext';
import { RootStackParamList } from '../navigation/RootNavigator';
import { Borehole } from '../types/geology';
import { boreholeRepo } from '../db/repositories/boreholeRepo';
import { resolveMapStyle, ActiveMapSource } from '../map/mapStyle';
import { useTranslation } from 'react-i18next';
import { AppLanguage } from '../i18n';
import { authStorage } from '../api/authStorage';
import { AuthRequiredError } from '../api/apiClient';
import { syncPendingChanges } from '../services/syncService';
import { LoginModal } from '../components/LoginModal';

type NavProp = NativeStackNavigationProp<RootStackParamList, 'MainTabs'>;

const DEFAULT_CENTER: [number, number] = [76.9286, 43.2389];

export const MapScreen: React.FC = () => {

  const panelAnim = useRef(new Animated.Value(0)).current;

  const { colors } = useTheme();
  const navigation = useNavigation<NavProp>();
  const cameraRef = useRef<CameraRef>(null);

  const [mapSource, setMapSource] = useState<ActiveMapSource | null>(null);
  const [boreholes, setBoreholes] = useState<Borehole[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);

  const selectedBorehole = boreholes.find((borehole) => borehole.id === selectedId) ?? null;
  const [draftCoords, setDraftCoords] = useState<[number, number] | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');

  const [pendingCount, setPendingCount] = useState(0);
  const [loginVisible, setLoginVisible] = useState(false);
  const [syncing, setSyncing] = useState(false);


  const { t, i18n } = useTranslation();
  const currentLang = i18n.language as AppLanguage;

  const LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: 'kk', label: 'Қазақша' },
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  ];
  
  useEffect(() => {
    Animated.spring(panelAnim, {
      toValue: selectedBorehole ? 1 : 0,
      useNativeDriver: true,
      friction: 150,
      tension: 65,
    }).start();
  }, [Boolean(selectedBorehole)]);

  const fabTranslateY = panelAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -170],
  });

  const cardTranslateY = panelAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [40, 0],
  });

  const boreholesGeoJson = useMemo(() => {
    return {
      type: 'FeatureCollection' as const,
      features: boreholes.map((borehole) => ({
        type: 'Feature' as const,
        id: borehole.id,
        properties: {
          id: borehole.id,
          name: borehole.name,
        },
        geometry:{
          type: 'Point' as const,
          coordinates: [borehole.longitude, borehole.latitude],
        },
      })),
    };
  }, [boreholes]);

  const handleSourcePress = (event: any) => {
    event.stopPropagation?.();
    const clickedFeature = event?.nativeEvent?.features?.[0];
    const clickedId = clickedFeature?.properties?.id;

    if (!clickedId) {
      return
    }
    setSelectedId((prev) => (prev === clickedId ? null : clickedId))

  };


  const openCreateModal = (coords: [number, number]) => {
    setDraftCoords(coords);
    setNameInput(`Скв. ${boreholes.length + 1}`);
    setDescInput('');
  };

  const handleConfirmCreate = () => {
    if (!draftCoords) return;

    const [longitude, latitude] = draftCoords;

    const finalName = nameInput.trim() || `Скв. ${boreholes.length + 1}`;
    const finalDesc = descInput.trim();

    const created = boreholeRepo.create({
      name: finalName,
      description: finalDesc,
      latitude,
      longitude,
    })

    setBoreholes((prev) => [created, ...prev]);
    setPendingCount(boreholeRepo.getPendingSyncCount());
    setDraftCoords(null);
  };

  const handleOpenDetail = () => {
    if (!selectedBorehole) return;
    
    navigation.navigate('BoreholeDetail', { 
      boreholeId: selectedBorehole.id, 
      boreholeName: selectedBorehole.name
    });

  };

  useEffect(() => {
    resolveMapStyle(colors.mode).then(setMapSource);
  }, [colors.mode]);

  const loadBoreholes = useCallback(() => {
    const items = boreholeRepo.getAll();
    setBoreholes(items);
    setPendingCount(boreholeRepo.getPendingSyncCount());
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBoreholes();
    }, [loadBoreholes])
  );

  const getCurrentCoords = async (): Promise<[number, number] | null> => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert(
        t('map.alert.NoGPSTitle'),
        t('map.alert.NoGPSBody')
      );
      return null;
    }

    const loc = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });
    return [loc.coords.longitude, loc.coords.latitude];
  };

  const handleLocateMe = async () => {
    setGpsLoading(true);
    try {
      const coords = await getCurrentCoords();
      if (coords) {
        cameraRef.current?.flyTo({ center: coords, zoom: 15, duration: 800 });
      }
    } finally {
      setGpsLoading(false);
    }
  };

  const handleAddAtMyLocation = async () => {
    setGpsLoading(true);
    try {
      const coords = await getCurrentCoords();
      if (!coords) return;

      const nextIndex = boreholes.length + 1;
      openCreateModal(coords);

      cameraRef.current?.flyTo({ center: coords, zoom: 16, duration: 700 });
    } finally {
      setGpsLoading(false);
    }
  };

  const handleMapPress = (event: any) => {
    if (selectedId) {
      setSelectedId(null);
      return;
    }

    const lngLat: [number, number] | undefined = event?.nativeEvent?.lngLat;
    if (!lngLat) return;

    const [longitude, latitude] = lngLat;
    const nextIndex = boreholes.length + 1;

    openCreateModal(lngLat);
  };

  const handleSyncPress = async () => {
    if (syncing) return;

    if (!authStorage.getTokens()) {
      setLoginVisible(true);
      return;
    }

    setSyncing(true);
    try {
      const result = await syncPendingChanges();
      loadBoreholes();

      if (!result.pushed || !result.stats) {
        Alert.alert('Синхронизация', 'Нет несинхронизированных изменений');
      } else {
        const s = result.stats;
        Alert.alert(
          'Готово',
          `Скважин: +${s.boreholes_created} / ~${s.boreholes_updated} / -${s.boreholes_deleted}\n` +
          `Слоёв: +${s.layers_created} / ~${s.layers_updated} / -${s.layers_deleted}`
        );
      }
    } catch (e: unknown) {
      if (e instanceof AuthRequiredError) {
        setLoginVisible(true);
        return;
      }
      Alert.alert(
        'Ошибка синхронизации',
        e instanceof Error ? e.message : 'Неизвестная ошибка'
      );
    } finally {
      setSyncing(false);
    }
  };
  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {mapSource ? (
        <MapLibreMap
          style={styles.map}
          mapStyle={mapSource.style}
          onPress={handleMapPress}
          compass={true}
          compassPosition={{ top: 52, right: 16 }}
          attribution={false}
          logo={false}
        >
          <Camera
            ref={cameraRef}
            initialViewState={{
              center: DEFAULT_CENTER,
              zoom: 12,
            }}
          />

          <UserLocation accuracy={true} />

          <GeoJSONSource
            id="boreholes-source"
            data={boreholesGeoJson} 
            onPress={handleSourcePress}
          >
            
            <Layer
              id="boreholes-halo"
              type="circle"
              paint={{
                'circle-radius': [
                  'case',
                  ['==', ['get', 'id'], selectedId ?? ''],
                  14,
                  0,  
                ],
                'circle-color': colors.accent,
                'circle-opacity': 0.28,
              }}
            />

         
            <Layer
              id="boreholes-circles"
              type="circle"
              paint={{
                'circle-radius': 8,
                'circle-color': [
                  'case',
                  ['==', ['get', 'id'], selectedId ?? ''],
                  colors.accent,  
                  colors.surface, 
                ],
                'circle-stroke-width': 3,
                'circle-stroke-color': colors.accent,
              }}
            />

            
          </GeoJSONSource>
        </MapLibreMap>
      ) : (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.accent} />
        </View>
      )}

      {selectedBorehole && (
        <Animated.View
          style={[
            styles.bottomCard,
            {
              backgroundColor: colors.calloutBg,
              borderColor: colors.border,
              transform: [{ translateY: cardTranslateY }]
            },
          ]}
        >
          <View style={styles.bottomCardHeader}>
            <View style={styles.bottomCardTitleWrap}>
              <Text
                style={[styles.bottomCardTitle, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {selectedBorehole.name}
              </Text>
              <Text style={[styles.bottomCardCoords, { color: colors.textSecondary }]}>
                {selectedBorehole.latitude.toFixed(5)}, {selectedBorehole.longitude.toFixed(5)}
                {selectedBorehole.totalDepth > 0 ? ` ${t('borehole.depthTitle')} ${selectedBorehole.totalDepth} м` : ''}
              </Text>
            </View>

          
            <Pressable
              onPress={() => setSelectedId(null)}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceElevated }]}
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>

          {selectedBorehole.description ? (
            <Text
              style={[styles.bottomCardDesc, { color: colors.textSecondary }]}
              numberOfLines={2}
            >
              {selectedBorehole.description}
            </Text>
          ) : null}

          <Pressable
            onPress={handleOpenDetail} 
            style={[styles.openDetailBtn, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.openDetailText, { color: colors.accentText }]}>
              {t('map.openPassport')}
            </Text>
            <Ionicons name="arrow-forward" size={18} color={colors.accentText} />
          </Pressable>
        </Animated.View>
      )}
      

      

      {mapSource && (
        <View
          style={[
            styles.modeBadge,
            { backgroundColor: colors.tabBarBg, borderColor: colors.border },
          ]}
        >
          <View
            style={[
              styles.statusDot,
              { backgroundColor: mapSource.isOffline ? colors.success : colors.accent },
            ]}
          />
          <Text style={[styles.modeBadgeText, { color: colors.textPrimary }]}>
            {mapSource.isOffline ? t('map.mapstatusOffline') : t('map.mapstatusVector')} {t('map.points')} {boreholes.length}
          </Text>
        </View>
      )}

      <Animated.View style={[
        styles.fabColumn, 
        { transform: [{ translateY: fabTranslateY }] },
        ]}
      >
        <Pressable
          onPress={handleLocateMe}
          style={[
            styles.fabBtn,
            { backgroundColor: colors.tabBarBg, borderColor: colors.border },
          ]}
        >
          {gpsLoading ? (
            <ActivityIndicator size="small" color={colors.accent} />
          ) : (
            <Ionicons name="locate" size={22} color={colors.accent} />
          )}
        </Pressable>

        <Pressable
          onPress={handleAddAtMyLocation}
          style={[
            styles.fabPrimary,
            { backgroundColor: colors.accent },
          ]}
        >
          <Ionicons name="add" size={24} color={colors.accentText} />
          <Text style={[styles.fabPrimaryText, { color: colors.accentText }]}>GPS</Text>
        </Pressable>

        <Modal
          visible={draftCoords !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setDraftCoords(null)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('map.newPoint')}</Text>

              <TextInput
                value={nameInput}
                onChangeText={setNameInput}
                placeholder={t('map.placeholderPointName')}
                placeholderTextColor={colors.textSecondary}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
              />

              <TextInput
                value={descInput}
                onChangeText={setDescInput}
                placeholder={t('map.placeholderPointBody')}
                placeholderTextColor={colors.textSecondary}
                multiline
                style={[styles.input, styles.textArea, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
              />

              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setDraftCoords(null)}
                  style={[styles.modalBtn, { backgroundColor: colors.surfaceElevated }]}
                >
                  <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>{t('common.cancel')}</Text>
                </Pressable>

                <Pressable
                  onPress={handleConfirmCreate}
                  style={[styles.modalBtn, { backgroundColor: colors.accent }]}
                >
                  <Text style={{ color: colors.accentText, fontWeight: '700' }}>{t('common.save')}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </Animated.View>
      <Pressable
        style={[styles.syncButton, { backgroundColor: colors.accent }]}
        onPress={handleSyncPress}
        disabled={syncing}
      >
        {syncing ? (
          <ActivityIndicator size="small" color={colors.accentText} />
        ) : (
          <Text style={[styles.syncButtonText, { color: colors.accentText }]}>
            {pendingCount > 0 ? `Синхр. (${pendingCount})` : 'Синхр.'}
          </Text>
        )}
      </Pressable>

      <LoginModal
        visible={loginVisible}
        onClose={() => setLoginVisible(false)}
        onSuccess={() => {
          setLoginVisible(false);
          handleSyncPress();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  loader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  modeBadge: {
    position: 'absolute',
    top: 52,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 8,
  },
  modeBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  bottomCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 98, // Ровно над плавающим нижним таб-баром
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
  },
  bottomCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  bottomCardTitleWrap: {
    flex: 1,
  },
  bottomCardTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  bottomCardCoords: {
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomCardDesc: {
    fontSize: 13,
    marginTop: 8,
    lineHeight: 18,
  },
  openDetailBtn: {
    marginTop: 12,
    height: 42,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openDetailText: {
    fontSize: 14,
    fontWeight: '700',
  },
  calloutTextBlock: {
    flex: 1,
    paddingRight: 8,
  },
  calloutTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  calloutDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  arrowBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabColumn: {
    position: 'absolute',
    bottom: 105,
    right: 16,
    alignItems: 'center',
    gap: 12,
  },
  fabBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 5,
  },
  fabPrimary: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    gap: 4,
  },
  fabPrimaryText: {
    fontSize: 13,
    fontWeight: '800',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)', // Полупрозрачное затемнение фона
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    elevation: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 14,
  },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    marginBottom: 12,
  },
  textArea: {
    minHeight: 76,
    textAlignVertical: 'top', // Чтобы на Android текст начинался сверху, а не по центру поля
  },
  modalActions: {
    flexDirection: 'row', // Кнопки в один ряд
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
  },
  syncButton: {
    position: 'absolute',
    top: 96,
    left: 16,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    minWidth: 96,
    alignItems: 'center',
    elevation: 5,
  },
  syncButtonText: {
    fontWeight: '700',
    fontSize: 13,
  },
});