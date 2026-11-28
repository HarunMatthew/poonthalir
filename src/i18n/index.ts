import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import ta from './locales/ta.json';
import hi from './locales/hi.json';

export type AppLanguage = 'en' | 'ta' | 'hi';

export const LANG_STORAGE_KEY = 'poonthalir_lang';

function detectInitialLanguage(): AppLanguage {
  try {
    const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (saved === 'en' || saved === 'ta' || saved === 'hi') {
      return saved;
    }
    const navLang = (navigator.language || '').toLowerCase();
    if (navLang.startsWith('ta')) return 'ta';
    if (navLang.startsWith('hi')) return 'hi';
  } catch {
    // Ignore storage restriction
  }
  return 'en';
}

const initialLng = detectInitialLanguage();

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    ta: { translation: ta },
    hi: { translation: hi },
  },
  lng: initialLng,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
  },
});

export function changeAppLanguage(lang: AppLanguage) {
  try {
    window.localStorage.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // Ignore storage restriction
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
  }
  return i18n.changeLanguage(lang);
}

if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng;
}

export default i18n;

