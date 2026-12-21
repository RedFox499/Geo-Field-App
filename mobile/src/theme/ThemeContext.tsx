import React, { createContext, useContext, useState } from 'react';

export type ThemeMode = 'dark' | 'light';

export interface ThemeColors {
  mode: ThemeMode;
  background: string;
  surface: string;
  surfaceElevated: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  pinColor: string;
  pinCoreColor: string;
  accentText: string;
  border: string;
  tabBarBg: string;
  calloutBg: string;
  danger: string;
  success: string;
}

const darkColors: ThemeColors = {
  mode: 'dark',
  background: '#000000',
  surface: '#111111',
  surfaceElevated: '#242F3D',
  textPrimary: '#F3F6F9',
  textSecondary: '#ffffff',
  accent: '#eb4aa2',      
  pinColor: "#ffffff",
  pinCoreColor: '#b3e1f3',
  accentText: '#081018',
  border: '#363738',
  tabBarBg: '#222222',
  calloutBg: '#222222',
  danger: '#F87171',
  success: '#34D399',
};

const lightColors: ThemeColors = {
  mode: 'light',
  background: '#F4F6F8',
  surface: '#FFFFFF',
  surfaceElevated: '#EBF0F5',
  textPrimary: '#111827',
  textSecondary: '#5A6877',
  accent: '#0284C7',
  pinColor: "#ffffff",
  pinCoreColor: '#a5dae4',
  accentText: '#FFFFFF',
  border: '#6a6c6e',
  tabBarBg: 'rgba(255, 255, 255, 0.95)',
  calloutBg: 'rgba(255, 255, 255, 0.97)',
  danger: '#DC2626',
  success: '#059669',
};

interface ThemeContextValue {
  colors: ThemeColors;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>('dark'); // Тёмная тема по умолчанию

  const toggleTheme = () => setMode((prev) => (prev === 'dark' ? 'light' : 'dark'));
  const colors = mode === 'dark' ? darkColors : lightColors;

  return (
    <ThemeContext.Provider value={{ colors, toggleTheme, setThemeMode: setMode }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextValue => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme должен использоваться внутри ThemeProvider');
  return ctx;
};