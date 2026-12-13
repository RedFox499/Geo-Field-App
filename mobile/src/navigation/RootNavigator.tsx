import React from 'react';
import { StyleSheet, Platform } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../theme/ThemeContext';
import { MapScreen } from '../screens/MapScreen';
import { SettingsScreen } from '../screens/SettingsScreen';
import { BoreholeDetailScreen } from '../screens/BoreholeDetailScreen';

export type RootStackParamList = {
  MainTabs: undefined;
  BoreholeDetail: { boreholeId: string; boreholeName: string };
};

export type MainTabParamList = {
  MapTab: undefined;
  SettingsTab: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const FloatingTabs: React.FC = () => {
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarItemStyle: {
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: 4,
        },
        tabBarStyle: [
            styles.floatingTabBar,
            {
                backgroundColor: colors.tabBarBg,
                borderColor: colors.border,
            },
        ],
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '400',
          marginBottom: 4,
        },
        
        tabBarIcon: ({ focused, color, size }) => {
          const iconName =
            route.name === 'MapTab'
              ? focused ? 'map' : 'map-outline'
              : focused ? 'settings' : 'settings-outline';
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="MapTab"
        component={MapScreen}
        options={{ tabBarLabel: 'Карта' }}
      />
      <Tab.Screen
        name="SettingsTab"
        component={SettingsScreen}
        options={{ tabBarLabel: 'Настройки' }}
      />
    </Tab.Navigator>
  );
};

export const RootNavigator: React.FC = () => {
  const { colors } = useTheme();

  return (
    <NavigationContainer>
      <Stack.Navigator
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.textPrimary,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen
          name="MainTabs"
          component={FloatingTabs}
          options={{ headerShown: false }}
        />
        <Stack.Screen
          name="BoreholeDetail"
          component={BoreholeDetailScreen}
          options={({ route }) => ({
            headerShown: false,
            title: route.params.boreholeName,
          })}
        />
      </Stack.Navigator>
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
    floatingTabBar: {
    position: 'absolute',
    bottom: 24,
    width: 210,                        
    left: '50%',
    transform: [{ translateX: 90 }],
    height: 60,
    borderRadius: 30,             
    borderWidth: 1,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 10,
    },  
});