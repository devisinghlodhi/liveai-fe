'use client';

import { Languages } from 'lucide-react';
import { TEACHING_LANGUAGES, teachingLanguage } from '@liveai/protocol';

/** Segmented English / Hindi switch. `size="lg"` is the first-run version on the Start class screen. */
export function LanguageSwitch({ value, onChange, size = 'sm' }: { value: string; onChange: (code: string) => void; size?: 'sm' | 'lg' }) {
  const current = teachingLanguage(value).code;
  const lg = size === 'lg';
  return (
    <div
      role="radiogroup"
      aria-label="Teaching language"
      title="Teaching language"
      className={`flex items-center gap-1 rounded-full border border-[var(--line)] bg-[var(--panel)] ${lg ? 'p-1.5' : 'p-0.5'}`}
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
            className={`rounded-full transition ${lg ? 'px-6 py-2 text-lg' : 'px-2.5 py-1 text-xs'} ${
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
