'use client';

import { useSyncExternalStore } from 'react';
import { HI } from './i18n.hi';

/**
 * The app language (menus, buttons, messages). Separate from the teaching language, which only decides
 * what the AI writes and says. English text is the key; a missing translation falls back to English.
 */
export type UiLanguage = 'en' | 'hi';

const KEY = 'liveai.uiLanguage';
const listeners = new Set<() => void>();
let current: UiLanguage | null = null;

function read(): UiLanguage {
  if (current) return current;
  if (typeof window === 'undefined') return 'en';
  try {
    current = localStorage.getItem(KEY) === 'hi' ? 'hi' : 'en';
  } catch {
    current = 'en';
  }
  return current;
}

export function getUiLanguage(): UiLanguage {
  return read();
}

/** Switch the app language now (and remember it in this browser). Saving it on the server is the caller's job. */
export function setUiLanguage(lang: UiLanguage | undefined | null) {
  const next: UiLanguage = lang === 'hi' ? 'hi' : 'en';
  if (next === read()) return;
  current = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Translate outside React (controller messages). `{name}` placeholders are filled from `vars`. */
export function tr(en: string, vars?: Record<string, string | number>, lang: UiLanguage = read()): string {
  let s = lang === 'hi' ? (HI[en] ?? en) : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

/** The current app language; re-renders when it changes. The server render is English. */
export function useUiLanguage(): UiLanguage {
  return useSyncExternalStore(subscribe, read, () => 'en');
}

/** `const t = useT(); t('Library')`. */
export function useT() {
  const lang = useUiLanguage();
  return (en: string, vars?: Record<string, string | number>) => tr(en, vars, lang);
}
