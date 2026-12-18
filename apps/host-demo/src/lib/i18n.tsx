'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from '@/i18n/en.json';
import hi from '@/i18n/hi.json';

export type Lang = 'en' | 'hi';
type Key = keyof typeof en;
const TABLES: Record<Lang, Record<string, string>> = { en, hi };
const STORE_KEY = 'khelo:lang';

interface I18n {
  lang: Lang;
  setLang(l: Lang): void;
  t(key: Key, vars?: Record<string, string | number>): string;
}

const Ctx = createContext<I18n | null>(null);

export function fmt(n: number) {
  return n.toLocaleString('en-US');
}

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // 静态导出的 HTML 是英文；挂载后再切到用户的语言，避免水合不一致
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(STORE_KEY);
    } catch {
      /* 忽略 */
    }
    const guess = saved ?? (navigator.language.toLowerCase().startsWith('hi') ? 'hi' : 'en');
    if (guess === 'hi') setLangState('hi');
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORE_KEY, l);
    } catch {
      /* 忽略 */
    }
  }, []);

  const value = useMemo<I18n>(
    () => ({
      lang,
      setLang,
      t(key, vars) {
        const s = TABLES[lang][key] ?? en[key] ?? key;
        return vars
          ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
          : s;
      },
    }),
    [lang, setLang],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n must be used inside I18nProvider');
  return v;
}
