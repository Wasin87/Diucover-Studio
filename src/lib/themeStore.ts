import { useCallback, useEffect, useSyncExternalStore } from 'react';

type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'diu_theme';
const listeners = new Set<() => void>();

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'dark') return 'dark';
    if (saved === 'light') return 'light';
  } catch {
    // ignore storage errors
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

let currentTheme: ThemeMode = readInitialTheme();

function applyThemeToDom(mode: ThemeMode) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', mode === 'dark' ? '#000000' : '#166534');
  }
}

applyThemeToDom(currentTheme);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot(): ThemeMode {
  return currentTheme;
}

export function setThemeMode(mode: ThemeMode) {
  currentTheme = mode;
  applyThemeToDom(mode);
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }
  listeners.forEach((fn) => fn());
}

export function useTheme() {
  const theme = useSyncExternalStore<ThemeMode>(subscribe, getSnapshot, () => 'light');
  const isDark = theme === 'dark';

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setThemeMode(currentTheme === 'dark' ? 'light' : 'dark');
  }, []);

  const setLightMode = useCallback(() => setThemeMode('light'), []);
  const setDarkMode = useCallback(() => setThemeMode('dark'), []);

  return { isDark, theme, toggleTheme, setLightMode, setDarkMode };
}
