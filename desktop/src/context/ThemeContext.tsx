import React, { createContext, useContext, useState, useEffect, useMemo, ReactNode } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  onSurface: string;
  onSurfaceVariant: string;
  outlineVariant: string;
  outline: string;
  primary: string;
  onPrimary: string;
  error: string;
  errorContainer: string;
  onErrorContainer: string;
}

interface ThemeContextType {
  themeMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  toggleTheme: () => void;
  setThemeMode: (mode: ThemeMode) => void;
}

const THEME_STORAGE_KEY = '@vito_theme_mode';

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(THEME_STORAGE_KEY) as ThemeMode;
      if (saved === 'light' || saved === 'dark' || saved === 'system') {
        return saved;
      }
    }
    return 'system';
  });

  const [systemIsDark, setSystemIsDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined' || themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemIsDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemIsDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeMode]);

  const isDark = themeMode === 'system' ? systemIsDark : themeMode === 'dark';

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      if (isDark) {
        root.classList.add('dark');
        root.classList.remove('light');
        root.dataset.theme = 'dark';
        root.style.colorScheme = 'dark';
      } else {
        root.classList.remove('dark');
        root.classList.add('light');
        root.dataset.theme = 'light';
        root.style.colorScheme = 'light';
      }
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_STORAGE_KEY, themeMode);
    }
  }, [isDark, themeMode]);

  const setThemeMode = (mode: ThemeMode) => {
    setThemeModeState(mode);
  };

  const toggleTheme = () => {
    setThemeModeState(isDark ? 'light' : 'dark');
  };

  const colors: ThemeColors = useMemo(() => {
    if (isDark) {
      return {
        bg: '#000000',
        surface: '#0a0a0a',
        surfaceContainer: '#171717',
        surfaceContainerHigh: '#232325',
        onSurface: '#f5f5f7',
        onSurfaceVariant: '#b8b8be',
        outlineVariant: 'rgba(255, 255, 255, 0.10)',
        outline: '#5c5c63',
        primary: '#f5f5f7',
        onPrimary: '#111113',
        error: '#ff5468',
        errorContainer: '#3a1219',
        onErrorContainer: '#fecdd3',
      };
    } else {
      return {
        bg: '#efefef',
        surface: '#ffffff',
        surfaceContainer: '#f4f4f5',
        surfaceContainerHigh: '#eeeef0',
        onSurface: '#111113',
        onSurfaceVariant: '#55555c',
        outlineVariant: '#dcdce0',
        outline: '#76767e',
        primary: '#111113',
        onPrimary: '#ffffff',
        error: '#ff2d46',
        errorContainer: '#ffe8ec',
        onErrorContainer: '#9f1239',
      };
    }
  }, [isDark]);

  return (
    <ThemeContext.Provider
      value={{
        themeMode,
        isDark,
        colors,
        toggleTheme,
        setThemeMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme deve ser utilizado dentro de um ThemeProvider');
  }
  return ctx;
};
