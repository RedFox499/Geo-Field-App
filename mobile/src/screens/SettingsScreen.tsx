import React from 'react';
import { View, Text, StyleSheet, Switch, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';

export const SettingsScreen: React.FC = () => {
  const { colors, toggleTheme } = useTheme();
  const isDark = colors.mode === 'dark';
  
  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.header, { color: colors.textPrimary }]}>Настройки</Text>

      {/* Блок оформления */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.row}>
          <View style={styles.rowLeft}>
            <Ionicons name={isDark ? 'moon' : 'sunny'} size={22} color={colors.accent} />
            <View style={styles.labelGroup}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Тёмная тема</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {isDark ? 'Включена (по умолчанию)' : 'Светлая схема для яркого солнца'}
              </Text>
            </View>
          </View>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: '#94A3B8', true: colors.accent }}
          />
        </View>
      </View>

     
      {/* Блок синхронизации и профиля (заглушки под Этапы 4-5) */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable style={styles.row}>
          <View style={styles.rowLeft}>
            <Ionicons name="cloud-upload-outline" size={22} color={colors.accent} />
            <View style={styles.labelGroup}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Синхронизация с сервером</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Оффлайн-режим • Ожидает настройки API
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </Pressable>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />

        <Pressable style={styles.row}>
          <View style={styles.rowLeft}>
            <Ionicons name="person-circle-outline" size={22} color={colors.accent} />
            <View style={styles.labelGroup}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Учётная запись геолога</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                Вход в систему (JWT)
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, paddingHorizontal: 16 },
  header: { fontSize: 26, fontWeight: '800', marginTop: 12, marginBottom: 20 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    marginBottom: 16,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  labelGroup: { marginLeft: 12, flex: 1 },
  title: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 13, marginTop: 2 },
  divider: { height: 1, marginVertical: 14 },
});