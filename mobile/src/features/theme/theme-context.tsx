import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform, View } from 'react-native';

import { applyThemeMode, colors, getActiveThemeMode, type ThemeMode } from '@/constants/theme';

const STORAGE_KEY = 'fimobook.theme-mode.v1';

interface ThemeContextValue {
  mode: ThemeMode;
  setMode(mode: ThemeMode): Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyNativeTheme(mode: ThemeMode) {
  applyThemeMode(mode);
  if (typeof Appearance.setColorScheme === 'function') Appearance.setColorScheme(mode);
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    document.documentElement.style.colorScheme = mode;
    let themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!themeColor) {
      themeColor = document.createElement('meta');
      themeColor.name = 'theme-color';
      document.head.appendChild(themeColor);
    }
    themeColor.content = colors.chrome;
  }
  void SystemUI.setBackgroundColorAsync(colors.background).catch(() => undefined);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [mode, setModeState] = useState<ThemeMode>(getActiveThemeMode());

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((stored) => {
        const nextMode: ThemeMode = stored === 'light' ? 'light' : 'dark';
        applyNativeTheme(nextMode);
        setModeState(nextMode);
      })
      .catch(() => applyNativeTheme('dark'))
      .finally(() => setHydrated(true));
  }, []);

  const value = useMemo<ThemeContextValue>(() => ({
    mode,
    async setMode(nextMode) {
      applyNativeTheme(nextMode);
      setModeState(nextMode);
      await AsyncStorage.setItem(STORAGE_KEY, nextMode).catch(() => undefined);
    },
  }), [mode]);

  if (!hydrated) return <View style={{ backgroundColor: colors.background, flex: 1 }} />;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
