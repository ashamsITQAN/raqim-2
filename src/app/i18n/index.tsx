import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ar } from './ar';
import { en, type Messages } from './en';

export type Language = 'en' | 'ar';

const messages: Record<Language, Messages> = { en, ar };
const STORAGE_KEY = 'raqim.language';

interface I18n {
  language: Language;
  t: Messages;
  setLanguage: (language: Language) => void;
}

const Context = createContext<I18n | null>(null);

function initialLanguage(): Language {
  // index.html set this before the first paint, from what was kept or from the browser's language.
  return document.documentElement.lang === 'ar' ? 'ar' : 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(initialLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice then lasts for this visit only.
    }
  }, []);

  const value = useMemo(() => ({ language, t: messages[language], setLanguage }), [language, setLanguage]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(Context);
  if (!value) throw new Error('useI18n is used outside I18nProvider.');
  return value;
}
