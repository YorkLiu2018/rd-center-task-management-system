import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { setRuntimeLocale, translateFor, type Locale } from '../i18n';

export type ThemeId = 'pine' | 'ocean' | 'sunset';

export interface ThemeDefinition {
  id: ThemeId;
  label: string;
  labelEn: string;
  swatch: [string, string, string];
}

export const THEMES: ThemeDefinition[] = [
  { id: 'pine', label: '松墨', labelEn: 'Pine Ink', swatch: ['#0e2825', '#1b6b63', '#f2c14e'] },
  { id: 'ocean', label: '海盐', labelEn: 'Sea Salt', swatch: ['#10243d', '#245aa0', '#f4b95a'] },
  { id: 'sunset', label: '暖砂', labelEn: 'Warm Sand', swatch: ['#2e2118', '#a34e1c', '#f2c14e'] },
];

const THEME_KEY = 'rdcenter.theme';
const LOCALE_KEY = 'rdcenter.locale';

function storageAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function readStoredTheme(): ThemeId {
  if (!storageAvailable()) return 'pine';
  const value = window.localStorage.getItem(THEME_KEY);
  return value === 'ocean' || value === 'sunset' || value === 'pine' ? value : 'pine';
}

export function readStoredLocale(): Locale {
  if (!storageAvailable()) return 'zh';
  return window.localStorage.getItem(LOCALE_KEY) === 'en' ? 'en' : 'zh';
}

/** 在首屏渲染前把皮肤 / 语言应用到 DOM，避免闪烁。 */
export function applyInitialPreferences(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = readStoredTheme();
  const locale = readStoredLocale();
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
  setRuntimeLocale(locale);
}

interface PreferencesContextValue {
  theme: ThemeId;
  locale: Locale;
  t: (zh: string, vars?: Record<string, string | number>) => string;
  setTheme: (theme: ThemeId) => void;
  setLocale: (locale: Locale) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => readStoredTheme());
  const [locale, setLocaleState] = useState<Locale>(() => {
    const initial = readStoredLocale();
    setRuntimeLocale(initial);
    return initial;
  });

  useEffect(() => {
    if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
    if (storageAvailable()) window.localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    setRuntimeLocale(locale);
    if (typeof document !== 'undefined') document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    if (storageAvailable()) window.localStorage.setItem(LOCALE_KEY, locale);
  }, [locale]);

  const setTheme = useCallback((next: ThemeId) => {
    setRuntimeLocale(readStoredLocale());
    setThemeState(next);
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setRuntimeLocale(next);
    setLocaleState(next);
  }, []);

  const t = useCallback(
    (zh: string, vars?: Record<string, string | number>) => translateFor(locale, zh, vars),
    [locale],
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({ theme, locale, t, setTheme, setLocale }),
    [theme, locale, t, setTheme, setLocale],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesContextValue {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences 必须在 PreferencesProvider 内使用');
  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useI18n() {
  const { t, locale } = usePreferences();
  return { t, locale };
}
