import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  Pressable,
  Modal,
  useWindowDimensions,
  Alert,
  Animated,
  Keyboard,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../theme/ThemeContext';
import { RootStackParamList } from '../navigation/RootNavigator';
import { Borehole, StratigraphyLayer, LithologyItem } from '../types/geology';
import { boreholeRepo } from '../db/repositories/boreholeRepo';
import { StratigraphyColumn } from '../components/StratigraphyColumn'
import { useTranslation } from 'react-i18next';
import { AppLanguage } from '../i18n';
import { getLithologyName } from '../db/repositories/lithologyRepo';
import { center } from '@shopify/react-native-skia';

type DetailRouteProp = RouteProp<RootStackParamList, 'BoreholeDetail'>;

export const BoreholeDetailScreen: React.FC = () => {
  const { colors } = useTheme();
  const route = useRoute<DetailRouteProp>();
  const navigation = useNavigation();
  const { boreholeId } = route.params;

  // Основные данные экрана
  const [borehole, setBorehole] = useState<Borehole | null>(null);
  const [layers, setLayers] = useState<StratigraphyLayer[]>([]);
  const [catalog, setCatalog] = useState<LithologyItem[]>([]);

  // Поля редактирования паспорта скважины
  const [nameInput, setNameInput] = useState('');
  const [descInput, setDescInput] = useState('');

  // Состояние модалки нового слоя
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [depthFromInput, setDepthFromInput] = useState('0');
  const [depthToInput, setDepthToInput] = useState('');
  const [selectedLithCode, setSelectedLithCode] = useState('');
  const [layerDescInput, setLayerDescInput] = useState('');

  // Меню трёх точек справа сверху
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const { width } = useWindowDimensions();
  const pagerRef = useRef<ScrollView>(null);
  const [activeTab, setActiveTab] = useState(0);
  const tabs = ['Паспорт', `Слои (${layers.length})`, 'Колонка'];

  const goToTab = (index: number) => {
    Keyboard.dismiss();
    setActiveTab(index);
    pagerRef.current?.scrollTo({ x: index * width, animated: true });
  };

  const scrollX = useRef(new Animated.Value(0)).current;
  const tabWidth = width / tabs.length;

  const indicatorTranslateX = scrollX.interpolate({
    inputRange: [0, width * (tabs.length - 1)],
    outputRange: [0, tabWidth * (tabs.length - 1)],
    extrapolate: 'clamp',
  });
  const handleTabScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index !== activeTab) {
      Keyboard.dismiss();
      setActiveTab(index);
    }
  };
  const { t, i18n } = useTranslation();

  // Словарь быстрого поиска породы по коду: { 'SAND': LithologyItem, ... }
  const catalogMap = useMemo(() => {
    const map: Record<string, LithologyItem> = {};
    catalog.forEach((item) => {
      map[item.code] = item;
    });
    return map;
  }, [catalog]);


  const loadData = () => {
    let findBorehole = boreholeRepo.getById(boreholeId);
    if (!findBorehole) { return };
    setBorehole(findBorehole);
    setNameInput(findBorehole.name);
    setDescInput(findBorehole.description);
    setLayers(boreholeRepo.getLayers(boreholeId));
    const items = boreholeRepo.getCatalog();
    setCatalog(items);
    if (items.length > 0) { setSelectedLithCode(items[0].code)};
  };

  useEffect( () => {

    loadData()

  }, [boreholeId]);

  const handleSavePassport = () => {
    if (!borehole) { return };

    let trimmedName = nameInput.trim();
    if (!trimmedName) {
      Alert.alert(t('borehole.trimmedNameAlertTitle'), t('borehole.trimmedNameAlertDesc'));
      return;
    };
    boreholeRepo.update(borehole.id, {name: trimmedName, description: descInput.trim()});
    loadData();
    
    Alert.alert(t('common.saved'), t('borehole.alert.saveSuccess'));
  };

  const openAddLayerModal = () => {

    const lastLayerDepth = layers.length > 0 ? layers[layers.length - 1].depthTo : 0;

    setDepthFromInput(String(lastLayerDepth));

    setDepthToInput('');
    setLayerDescInput('');
    setIsAddModalOpen(true);
  };

  const handleCreateLayer = () => {
    let zFrom = parseFloat(depthFromInput.replace(',', '.'));
    let zTo = parseFloat(depthToInput.replace(',', '.'));

    if (Number.isNaN(zFrom) || Number.isNaN(zTo) || zFrom < 0) {
      Alert.alert(t('common.error'), t('borehole.alert.numberNotCorrect'));
      return
    };
    if (zTo <= zFrom) {
      Alert.alert(t('common.error'), t('borehole.alert.bottomDepthError'));
      return
    };
    if (!selectedLithCode) {
      Alert.alert(t('common.error'), t('borehole.alert.lithNotChosen'));
      return
    }
    const hasOverlap = layers.some((l) => zFrom < l.depthTo && zTo > l.depthFrom );  
    if (hasOverlap) {
      Alert.alert(t('common.error'), t('borehole.alert.layerOverlap'));
      return
    }
    boreholeRepo.addLayer({boreholeId, depthFrom: zFrom, depthTo: zTo, lithologyCode: selectedLithCode, description: layerDescInput.trim()})
    setIsAddModalOpen(false);
    loadData();
  };

  const handleDeleteLayer = (layerId: string) => {
    Alert.alert(t('borehole.deleteLayerConfirmTitle'), t('borehole.deleteLayerConfirmBody'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.delete'), style: 'destructive', onPress: () => { boreholeRepo.deleteLayer(layerId, boreholeId); loadData(); } }])
  };

  const handleDeleteBorehole = () => {
    setIsMenuOpen(false);
    if (!borehole) { return };
    Alert.alert(t('borehole.deleteLayerConfirmTitle'), t('borehole.deleteBoreholeConfirmBody'), [{ text: t('common.cancel'), style: 'cancel' }, { text: t('common.delete'), style: 'destructive', onPress: () => { boreholeRepo.delete(boreholeId); navigation.goBack() } }])
  };


  if (!borehole) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Text style={{ color: colors.textSecondary }}>{t('common.loading')}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Верхняя панель навигации */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <View style={styles.headerInfo}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
            {borehole.name}
          </Text>
          <Text style={[styles.headerSub, { color: colors.textSecondary }]}>
            {borehole.latitude.toFixed(5)}, {borehole.longitude.toFixed(5)} {t('borehole.depthTitle')} {borehole.totalDepth} м
          </Text>
        </View>
        <Pressable
          onPress={() => setIsMenuOpen(true)}
          style={styles.menuBtn}
          hitSlop={8} // Увеличивает область нажатия пальцем вокруг иконки на 8px
        >
          <Ionicons name="ellipsis-vertical" size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* вкладки */ }
      <View style={[styles.tabBar, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        {tabs.map((label, index) => {
          const isActive = activeTab === index;
          return (
            <Pressable
              key={index}
              onPress={() => goToTab(index)}
              style={styles.tabItem}
            >
              <Text
                style={[
                  styles.tabLabel,
                  { color: isActive ? colors.accent : colors.textSecondary },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}

        <Animated.View
          style={[
            styles.tabIndicator,
            {
              width: tabWidth,
              backgroundColor: colors.accent,
              transform: [{ translateX: indicatorTranslateX }],
            },
          ]}
        />
      </View>

      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={1}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: true }
        )}
        onMomentumScrollEnd={handleTabScrollEnd}
        onScrollBeginDrag={Keyboard.dismiss}
        style={styles.pager}
      >
        {/* Вкладка 1: Паспорт выработки */}
        <ScrollView
          style={{ width }}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{t('borehole.passportTitle')}</Text>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.boreholeName')}</Text>
            <TextInput
              value={nameInput}
              onChangeText={setNameInput}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.boreholeDesc')}</Text>
            <TextInput
              value={descInput}
              onChangeText={setDescInput}
              multiline
              placeholder={t('borehole.placeholderDesc')}
              placeholderTextColor={colors.textSecondary}
              style={[styles.input, styles.textArea, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
            />

            <Pressable
              onPress={handleSavePassport}
              style={[styles.savePassportBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
            >
              <Ionicons name="checkmark-circle-outline" size={18} color={colors.accent} />
              <Text style={[styles.savePassportText, { color: colors.accent }]}>{t('borehole.savePassport')}</Text>
            </Pressable>
          </View>

        </ScrollView>
        
        <ScrollView style={{ width }} contentContainerStyle={styles.scrollContent}>
           {/* Блок 2: Стратиграфические интервалы */}
            <View style={styles.layersHeader}>
              
              <Text style={[styles.sectionTitle, { color: colors.textPrimary, marginBottom: 0 }]}>
                
                {t('borehole.layersTitle')} ({layers.length})
              </Text>
              <Pressable
                onPress={openAddLayerModal}
                style={[styles.addLayerBtn, { backgroundColor: colors.accent }]}
              >
                <Ionicons name="add" size={18} color={colors.accentText} />
                <Text style={[styles.addLayerBtnText, { color: colors.accentText }]}>{t('borehole.addLayer')}</Text>
              </Pressable>
            </View>

            {layers.length === 0 ? (
              <View style={[styles.emptyBox, { borderColor: colors.border }]}>
                <Text style={{ color: colors.textSecondary, textAlign: 'center' }}>
                  {t('borehole.emptyLayers')}
                </Text>
              </View>
            ) : (
              layers.map((layer) => {
                const lith = catalogMap[layer.lithologyCode];

                const thickness = (layer.depthTo - layer.depthFrom).toFixed(2);

                return (
                  <View
                    key={layer.id}
                    style={[styles.layerCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <View
                      style={[
                        styles.lithColorBar,
                        { backgroundColor: lith?.colorHex ?? colors.accent },
                      ]}
                    />
                    <View style={styles.layerBody}>
                      <View style={styles.layerTopRow}>
                        <Text style={[styles.depthBadge, { color: colors.accent }]}>
                          {layer.depthFrom.toFixed(2)} — {layer.depthTo.toFixed(2)} м
                        </Text>
                        <Text style={[styles.thicknessText, { color: colors.textSecondary }]}>
                          {t('borehole.layerThickness')} {thickness} м
                        </Text>
                      </View>

                      <Text style={[styles.lithTitle, { color: colors.textPrimary }]}>
                        {lith ? `${getLithologyName(lith, i18n.language)} (${lith.code})` : layer.lithologyCode}
                      </Text>

                      {layer.description ? (
                        <Text style={[styles.layerDesc, { color: colors.textSecondary }]}>
                          {layer.description}
                        </Text>
                      ) : null}
                    </View>

                    <Pressable onPress={() => handleDeleteLayer(layer.id)} style={styles.deleteBtn}>
                      <Ionicons name="trash-outline" size={20} color="#ef4444" />
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>

          <ScrollView style={{ width }} contentContainerStyle={styles.scrollContent}>
            <StratigraphyColumn
              layers={layers}
              catalogMap={catalogMap}
              totalDepth={borehole.totalDepth}
            />
          </ScrollView>
      </Animated.ScrollView>

  
        
       

      {/* Модальное окно добавления нового слоя */}
      <Modal
        visible={isAddModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setIsAddModalOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{t('borehole.newLayer')}</Text>

            <View style={styles.depthRow}>
              <View style={styles.depthCol}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.zFromTitle')}</Text>
                <TextInput
                  value={depthFromInput}
                  onChangeText={setDepthFromInput}
                  keyboardType="decimal-pad"
                  style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
              <View style={styles.depthCol}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.zToTitle')}</Text>
                <TextInput
                  value={depthToInput}
                  onChangeText={setDepthToInput}
                  keyboardType="decimal-pad"
                  placeholder={t('borehole.placeholderZTo')}
                  placeholderTextColor={colors.textSecondary}
                  style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
                />
              </View>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.lithologyTitle')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsRow}>
              {catalog.map((item) => {
                const active = item.code === selectedLithCode;
                return (
                  <Pressable
                    key={item.code}
                    onPress={() => setSelectedLithCode(item.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.accent : colors.background,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View style={[styles.chipDot, { backgroundColor: item.colorHex }]} />
                    <Text
                      style={{
                        color: active ? colors.accentText : colors.textPrimary,
                        fontWeight: '600',
                        fontSize: 13,
                      }}
                    >
                      {getLithologyName(item, i18n.language)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { color: colors.textSecondary }]}>{t('borehole.lithologicalDesc')}</Text>
            <TextInput
              value={layerDescInput}
              onChangeText={setLayerDescInput}
              placeholder={t('borehole.placeholderNewLayerDesc')}
              placeholderTextColor={colors.textSecondary}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.background }]}
            />

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setIsAddModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: colors.surfaceElevated }]}
              >
                <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>{t('common.cancel')}</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateLayer}
                style={[styles.modalBtn, { backgroundColor: colors.accent }]}
              >
                <Text style={{ color: colors.accentText, fontWeight: '700' }}>{t('common.add')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={isMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIsMenuOpen(false)}
      >
        {/* Прозрачный фон на весь экран: тап мимо меню закрывает его */}
        <Pressable style={styles.menuBackdrop} onPress={() => setIsMenuOpen(false)}>
          <View
            style={[
              styles.dropdownMenu,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <Pressable
              onPress={handleDeleteBorehole}
              style={styles.dropdownItem}
            >
              <Ionicons name="trash-outline" size={18} color="#ef4444" />
              <Text style={styles.dropdownDeleteText}>{t('borehole.deleteBorehole')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
    tabIndicator: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 2,
  },
    tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  pager: {
    flex: 1,
  },
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    paddingTop: 50,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: { padding: 4 },
  headerInfo: { flex: 1 },
  headerTitle: { fontSize: 18, fontWeight: '700' },
  headerSub: { fontSize: 12, marginTop: 2 },
  scrollContent: { padding: 16, paddingBottom: 40, gap: 16 },
  card: { borderRadius: 16, borderWidth: 1, padding: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '600', marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    marginBottom: 12,
  },
  textArea: { minHeight: 68, textAlignVertical: 'top' },
  savePassportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  savePassportText: { fontSize: 14, fontWeight: '700' },
  layersHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  addLayerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  addLayerBtnText: { fontSize: 13, fontWeight: '700' },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 14,
    padding: 20,
  },
  layerCard: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    alignItems: 'center',
  },
  lithColorBar: { width: 10, alignSelf: 'stretch' },
  layerBody: { flex: 1, padding: 12 },
  layerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  depthBadge: { fontSize: 14, fontWeight: '800' },
  thicknessText: { fontSize: 12 },
  lithTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  layerDesc: { fontSize: 13, marginTop: 3 },
  deleteBtn: { padding: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 20,
  },
  modalTitle: { fontSize: 18, fontWeight: '700', marginBottom: 14 },
  depthRow: { flexDirection: 'row', gap: 12 },
  depthCol: { flex: 1 },
  chipsRow: { flexDirection: 'row', marginBottom: 14 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  chipDot: { width: 10, height: 10, borderRadius: 5 },
  modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  modalBtn: { paddingVertical: 11, paddingHorizontal: 18, borderRadius: 12 },
  menuBtn: {
    padding: 6,
  },
  menuBackdrop: {
    flex: 1,
  },
  dropdownMenu: {
    position: 'absolute',
    top: 92,
    right: 16,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 4,
    minWidth: 190,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  dropdownDeleteText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '600',
  },
});