'use client';

import { useState } from 'react';
import { CheckCircle2, CircleAlert, KeyRound, Loader2, Trash2 } from 'lucide-react';
import type { ApiKeyId, ApiKeyStatus } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { useT } from '@/lib/i18n';
import { btnCls, inputCls } from './Shell';

/**
 * Paste, test and remove one API key. The key goes to the tutor API, which stores it encrypted for this browser's learner;
 * it is never sent back, so the field shows only where the key in use comes from and its last four characters.
 */
export function ApiKeyField({
  id,
  label,
  status,
  getKeyUrl,
  optional,
  onChange,
}: {
  id: ApiKeyId;
  label: string;
  status?: ApiKeyStatus;
  /** where to create a key */
  getKeyUrl?: string;
  /** local servers (Ollama, LM Studio) need no key */
  optional?: boolean;
  onChange: (s: ApiKeyStatus) => void;
}) {
  const t = useT();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | null>(null);
  const [result, setResult] = useState<{ ok: boolean; detail?: string; warning?: boolean } | null>(null);

  const test = async () => {
    setBusy('test');
    try {
      setResult(await api.testApiKey(id));
    } catch (e) {
      setResult({ ok: false, detail: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    const v = value.trim();
    if (!v) return;
    setBusy('save');
    setResult(null);
    try {
      onChange(await api.saveApiKey(id, v));
      setValue('');
    } catch (e) {
      setResult({ ok: false, detail: (e as Error).message });
      setBusy(null);
      return;
    }
    await test();
  };

  const remove = async () => {
    setBusy('remove');
    setResult(null);
    try {
      onChange(await api.removeApiKey(id));
    } catch (e) {
      setResult({ ok: false, detail: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const source = status?.source;
  return (
    <div className="mb-4">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <KeyRound size={14} className="text-[var(--muted)]" /> {label}
          {optional && <span className="font-normal text-[var(--muted)]">{t('(optional)')}</span>}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-xs ${source ? 'bg-emerald-400/10 text-emerald-300' : 'bg-white/5 text-[var(--muted)]'}`}
          title={source === 'env' ? t('Read from liveai-be/.env. A key saved here takes its place.') : undefined}
        >
          {source === 'settings' ? t('Saved · ends in {last4}', { last4: status?.last4 ?? '' }) : source === 'env' ? t('From .env · ends in {last4}', { last4: status?.last4 ?? '' }) : t('Not set')}
        </span>
      </div>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {/* a hidden username keeps password managers from guessing which account this "password" belongs to */}
        <input type="text" name="username" autoComplete="username" value={id} readOnly hidden />
        <input
          className={`${inputCls} min-w-[14rem] flex-1`}
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          placeholder={source ? t('Paste a new key to replace it') : t('Paste your key')}
          value={value}
          maxLength={500}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className={btnCls} type="submit" disabled={!value.trim() || !!busy}>
          {busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : null} {t('Save')}
        </button>
        <button className={btnCls} type="button" onClick={() => void test()} disabled={!source || !!busy}>
          {busy === 'test' ? <Loader2 size={14} className="animate-spin" /> : null} {t('Test')}
        </button>
        {source === 'settings' && (
          <button className={btnCls} type="button" onClick={() => void remove()} disabled={!!busy} aria-label={t('Remove the saved key')} title={t('Remove the saved key')}>
            <Trash2 size={14} />
          </button>
        )}
      </form>
      {result && (
        <p className={`mt-1.5 flex items-start gap-1 text-xs ${result.ok && !result.warning ? 'text-emerald-300' : 'text-amber-300'}`}>
          {result.ok ? <CheckCircle2 size={13} className="mt-px shrink-0" /> : <CircleAlert size={13} className="mt-px shrink-0" />}
          <span>{result.detail ? t(result.detail) : result.ok ? t('The key works') : t('not available')}</span>
        </p>
      )}
      <p className="mt-1 text-xs text-[var(--muted)]">
        {t('Only for this browser. Stored encrypted and never shown again.')}{' '}
        {getKeyUrl && (
          <a className="underline decoration-dotted underline-offset-2 hover:text-[var(--text)]" href={getKeyUrl} target="_blank" rel="noreferrer noopener">
            {t('Get a key')}
          </a>
        )}
      </p>
    </div>
  );
}
