'use client';

import { Languages } from 'lucide-react';
import { TEACHING_LANGUAGES, teachingLanguage } from '@liveai/protocol';
import { useT } from '@/lib/i18n';

/** Segmented English / Hindi / Hinglish switch. `size="lg"` is the first-run version on the Start class screen. */
export function LanguageSwitch({ value, onChange, size = 'sm' }: { value: string; onChange: (code: string) => void; size?: 'sm' | 'lg' }) {
  const t = useT();
  const current = teachingLanguage(value).code;
  const lg = size === 'lg';
  return (
    <div
      role="radiogroup"
      aria-label={t('Teaching language')}
      title={t('Teaching language: the language the teacher speaks and writes in')}
      className={`flex items-center gap-1 rounded-full glass ${lg ? 'p-1.5' : 'p-0.5'}`}
    >
      {!lg && <Languages size={14} className="mx-1.5 text-[var(--muted)]" aria-hidden />}
      {TEACHING_LANGUAGES.map((l) => {
        const active = l.code === current;
        return (
          <button
            key={l.code}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(l.code)}
            title={l.family === 'hinglish' ? t('Hindi with English words, best for technical topics') : undefined}
            className={`rounded-full transition ${lg ? 'px-6 py-2 text-lg' : 'px-2.5 py-1 text-xs pointer-coarse:px-3 pointer-coarse:py-2'} ${
              active ? 'bg-[var(--accent)] font-medium text-black' : 'text-[var(--muted)] hover:text-[var(--text)]'
            }`}
          >
            {lg ? l.native : l.short}
          </button>
        );
      })}
    </div>
  );
}
