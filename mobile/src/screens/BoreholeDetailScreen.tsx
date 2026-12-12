import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { RootStackParamList } from '../navigation/RootNavigator';
import { useTheme } from '../theme/ThemeContext';

type DetailRouteProp = RouteProp<RootStackParamList, 'BoreholeDetail'>;

export const BoreholeDetailScreen: React.FC = () => {
  const { colors } = useTheme();
  const route = useRoute<DetailRouteProp>();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.title, { color: colors.textPrimary }]}>
        {route.params.boreholeName}
      </Text>
      <Text style={[styles.sub, { color: colors.textSecondary }]}>
        ID: {route.params.boreholeId}
      </Text>
      <Text style={[styles.note, { color: colors.textSecondary }]}>
        Здесь будут паспорт выработки, интервалы глубин и 2D-колонка Skia (Этап 2).
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20 },
  title: { fontSize: 22, fontWeight: '700' },
  sub: { fontSize: 13, marginTop: 4 },
  note: { fontSize: 15, marginTop: 20, lineHeight: 22 },
});