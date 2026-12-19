'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { useT } from '@/lib/i18n';

/** Shared frame for the secondary pages. */
export function Shell({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const t = useT();
  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-[var(--text)]">
      <header className="flex items-center gap-3 border-b border-[var(--line)] px-6 py-3">
        <Link href="/" className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]">
          <ArrowLeft size={16} /> {t('Home')}
        </Link>
        <h1 className="font-chalk text-3xl text-[var(--accent)]">{title}</h1>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">{children}</main>
    </div>
  );
}

export function Card({ title, children, hint }: { title: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <section className="mb-6 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
      <h2 className="mb-1 text-base font-semibold">{title}</h2>
      {hint && <p className="mb-4 text-sm text-[var(--muted)]">{hint}</p>}
      {children}
    </section>
  );
}

export const inputCls =
  'w-full rounded-lg border border-[var(--line)] bg-[var(--app-bg)] px-3 py-2 text-sm text-[var(--text)] outline-none focus:border-[var(--accent)]';
export const btnCls =
  'inline-flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50';
