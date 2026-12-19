'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n';

/** Shared frame for the secondary pages. */
export function Shell({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const t = useT();
  return (
    <div className="min-h-screen text-[var(--text)]">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color-mix(in_srgb,var(--app-bg)_70%,transparent)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-6 py-3">
          <Link href="/" className="btn-ghost px-2.5 py-1.5 text-sm">
            <ArrowLeft size={16} /> {t('Home')}
          </Link>
          <h1 className="font-chalk text-3xl leading-none text-[var(--accent)]">{title}</h1>
          <div className="ml-auto flex items-center gap-2">{actions}</div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">{children}</main>
    </div>
  );
}

export function Card({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl glass p-5">
      <h2 className="mb-1 text-[15px] font-semibold tracking-tight">{title}</h2>
      {hint && <p className="mb-4 text-sm text-[var(--muted)]">{hint}</p>}
      {children}
    </section>
  );
}

export const inputCls =
  'w-full rounded-xl border border-[var(--line)] bg-black/30 px-3 py-2 text-sm text-[var(--text)] outline-none transition focus:border-[color-mix(in_srgb,var(--ai-2)_60%,transparent)] focus:shadow-[var(--glow-sm)]';
export const btnCls =
  'inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-white/[0.03] px-3 py-1.5 text-sm transition hover:border-[var(--line-strong)] hover:bg-white/[0.06] hover:text-[var(--text)] disabled:opacity-50';
