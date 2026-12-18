import React from 'react';
import { View, Text, StyleSheet, Switch, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { useTranslation } from 'react-i18next';
import { AppLanguage } from '../i18n';

export const SettingsScreen: React.FC = () => {
  const { colors, toggleTheme } = useTheme();
  const isDark = colors.mode === 'dark';
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language as AppLanguage;

  const LANGUAGES: { code: AppLanguage; label: string }[] = [
  { code: 'kk', label: 'Қазақша' },
  { code: 'ru', label: 'Русский' },
  { code: 'en', label: 'English' },
  ];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.header, { color: colors.textPrimary }]}>{t('settings.title')}</Text>

      {/* Блок оформления */}
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={styles.row}>
          <View style={styles.rowLeft}>
            <Ionicons name={isDark ? 'moon' : 'sunny'} size={22} color={colors.accent} />
            <View style={styles.labelGroup}>
              <Text style={[styles.title, { color: colors.textPrimary }]}>{t('settings.darkThemeTitle')}</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {isDark ? t('settings.darkThemeTrue') : t('settings.darkThemeFalse')}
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
              <Text style={[styles.title, { color: colors.textPrimary }]}>{t('settings.syncTitle')}</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {t('settings.syncStatus')}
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
              <Text style={[styles.title, { color: colors.textPrimary }]}>{t('settings.accountTitle')}</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {t('settings.accountLogin')}
              </Text>
            </View>
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textSecondary} />
        </Pressable>
      </View>

      <Text style={{ color: colors.textPrimary, fontSize: 16, fontWeight: '600', marginBottom: 8 }}>
        {t('settings.language')}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {LANGUAGES.map((lang) => {
          const isActive = currentLang === lang.code;
          return (
            <Pressable
              key={lang.code}
              onPress={() => i18n.changeLanguage(lang.code)}
              style={{
                flex: 1,
                paddingVertical: 10,
                borderRadius: 10,
                alignItems: 'center',
                borderWidth: 1,
                borderColor: isActive ? colors.accent : colors.border,
                backgroundColor: isActive ? colors.accent : colors.surface,
              }}
            >
              <Text style={{ color: isActive ? '#ffffff' : colors.textPrimary, fontWeight: '600' }}>
                {lang.label}
              </Text>
            </Pressable>
          );
        })}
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