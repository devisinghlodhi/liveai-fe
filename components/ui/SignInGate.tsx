'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { SIGN_IN_EVENT, signIn } from '@/lib/net/api';
import { useT } from '@/lib/i18n';
import { btnCls, inputCls } from '../pages/Shell';

/** Asks for the site's password when the API wants one (online only; on your own computer there is none). */
export function SignInGate() {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(SIGN_IN_EVENT, show);
    return () => window.removeEventListener(SIGN_IN_EVENT, show);
  }, []);
  if (!open) return null;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn(password);
      window.location.reload(); // every page loads again, now signed in
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--app-bg)] p-4" role="dialog" aria-modal="true" aria-label={t('Sign in')}>
      <form
        className="w-full max-w-sm rounded-3xl border border-[var(--line)] p-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h1 className="mb-1 flex items-center gap-2 text-lg font-semibold">
          <KeyRound size={18} /> {t('Sign in')}
        </h1>
        <p className="mb-4 text-sm text-[var(--muted)]">{t('Enter the password for this site.')}</p>
        <input type="text" name="username" autoComplete="username" value="learner" readOnly hidden />
        <input className={inputCls} type="password" autoComplete="current-password" autoFocus aria-label={t('Password')} placeholder={t('Password')} value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="mt-2 text-sm text-amber-300">{error}</p>}
        <button className={`${btnCls} mt-4`} type="submit" disabled={busy || !password}>
          {busy && <Loader2 size={14} className="animate-spin" />} {t('Sign in')}
        </button>
      </form>
    </div>
  );
}
