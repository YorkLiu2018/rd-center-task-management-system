import { Languages } from 'lucide-react';
import { THEMES, usePreferences } from '../preferences/PreferencesContext';

export function ThemeSwitcher() {
  const { theme, setTheme, t, locale } = usePreferences();
  return (
    <div className="theme-switcher" role="group" aria-label={t('切换皮肤')}>
      {THEMES.map((item) => {
        const label = locale === 'en' ? item.labelEn : item.label;
        return (
          <button
            key={item.id}
            type="button"
            className={`theme-swatch ${theme === item.id ? 'is-active' : ''}`}
            onClick={() => setTheme(item.id)}
            title={`${label}`}
            aria-label={`${t('切换皮肤')}：${label}`}
            aria-pressed={theme === item.id}
          >
            <span
              className="theme-swatch-dot"
              style={{
                background: `linear-gradient(135deg, ${item.swatch[0]} 0 50%, ${item.swatch[1]} 50% 100%)`,
                boxShadow: `inset 0 -4px 0 0 ${item.swatch[2]}`,
              }}
            />
          </button>
        );
      })}
    </div>
  );
}

export function LanguageSwitcher({ showIcon = true }: { showIcon?: boolean }) {
  const { locale, setLocale, t } = usePreferences();
  const next = locale === 'zh' ? 'en' : 'zh';
  return (
    <button
      type="button"
      className="lang-switch"
      onClick={() => setLocale(next)}
      title={t('切换语言')}
      aria-label={t('切换语言')}
    >
      {showIcon && <Languages size={14} aria-hidden="true" />}
      <span>{locale === 'zh' ? 'EN' : '中文'}</span>
    </button>
  );
}

export function PreferenceControls() {
  return (
    <div className="pref-controls">
      <ThemeSwitcher />
      <LanguageSwitcher />
    </div>
  );
}
