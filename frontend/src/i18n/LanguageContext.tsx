import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  STATUS_LABELS,
  TRANSLATIONS,
  type Language,
  type TranslationBundle,
} from './translations';

const STORAGE_KEY = 'ecc_chain_lang';

let activeLanguageRef: Language = 'id';

export function getActiveLanguage(): Language {
  return activeLanguageRef;
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  t: TranslationBundle;
  translateStatus: (status: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export const LanguageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'en' || saved === 'id') {
        activeLanguageRef = saved;
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    activeLanguageRef = 'id';
    return 'id';
  });

  const setLang = (next: Language) => {
    activeLanguageRef = next;
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    document.documentElement.lang = lang;
    document.title =
      lang === 'id'
        ? 'Blockchain Ringan ECC — Terminal ECDSA & SHA-256'
        : 'ECC Lightweight Blockchain — ECDSA & SHA-256 Terminal';
  }, [lang]);

  const translateStatus = (status: string): string => {
    const upper = status.toUpperCase();
    return STATUS_LABELS[lang][upper] ?? status.replace(/_/g, ' ');
  };

  return (
    <LanguageContext.Provider
      value={{
        lang,
        setLang,
        t: TRANSLATIONS[lang],
        translateStatus,
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
};

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return ctx;
}
