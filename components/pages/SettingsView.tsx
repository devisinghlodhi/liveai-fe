'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Plus, RefreshCw, Trash2, Volume2 } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  LEVELS,
  LLM_PROVIDERS,
  settingsSchema,
  STT_PROVIDERS,
  TEACHING_LANGUAGES,
  teachingLanguage,
  TTS_PROVIDERS,
  type ApiKeyId,
  type ApiKeyStatus,
  type ProviderHealth,
  type Settings,
  type SettingsPatch,
  SPEED_MAX,
  SPEED_MIN,
} from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { ApiKeyField } from './ApiKeyField';
import { btnCls, Card, inputCls, Shell } from './Shell';
import { setUiLanguage, useT } from '@/lib/i18n';

const SETTINGS_KEY = 'liveai.settings';

const PROVIDER_INFO: Record<(typeof LLM_PROVIDERS)[number], { name: string; hint: string }> = {
  default: { name: 'Default (free)', hint: 'Ready to use, no key needed. To use another model, choose it here and add your own key.' },
  'claude-agent-sdk': { name: 'Claude (your Claude Code login)', hint: 'Uses your subscription through the Claude Agent SDK. Run `claude` once and log in.' },
  'anthropic-api': { name: 'Claude API key', hint: 'Claude with your own API key, added below. Billed per token.' },
  'openai-compatible': { name: 'OpenAI-compatible', hint: 'OpenAI, OpenRouter, Ollama or LM Studio: a base URL, a model and, if needed, a key.' },
  gemini: { name: 'Google Gemini', hint: 'Gemini with an API key from Google AI Studio. Billed per token; a free tier is available.' },
  mock: { name: 'Mock teacher', hint: 'Replays hand-written lessons. No model, no cost: for trying the app.' },
};

const TTS_INFO: Record<(typeof TTS_PROVIDERS)[number], string> = {
  browser: 'Browser voice (free, works offline, quality varies)',
  kokoro: 'Kokoro (local server, docker compose up kokoro)',
  openai: 'OpenAI TTS (needs an API key)',
  elevenlabs: 'ElevenLabs (needs an API key)',
};

/** Suggested Gemini models (the key's own list replaces these once it loads). */
const GEMINI_MODELS = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite'];


function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-[var(--muted)]">{hint}</span>}
    </label>
  );
}

export default function SettingsView() {
  const t = useT();
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [online, setOnline] = useState<boolean | null>(null);
  const [health, setHealth] = useState<ProviderHealth[] | null>(null);
  const [voices, setVoices] = useState<{ id: string; name: string; lang?: string }[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [newWord, setNewWord] = useState(['', '']);
  const [keys, setKeys] = useState<ApiKeyStatus[]>([]);
  const [geminiModels, setGeminiModels] = useState<string[]>([]);
  const keyOf = (id: ApiKeyId) => keys.find((k) => k.id === id);

  const checkHealth = useCallback(async () => {
    setHealth(null);
    setHealth(await api.providersHealth().catch(() => []));
  }, []);

  useEffect(() => {
    const load = async () => {
      try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        const local = raw ? settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) }) : null;
        if (local?.success) setS(local.data);
      } catch {
        /* ignore */
      }
      try {
        await api.health();
        const server = { ...DEFAULT_SETTINGS, ...(await api.settings()) };
        setS(server);
        setUiLanguage(server.uiLanguage);
        setOnline(true);
        void checkHealth();
        setKeys(await api.apiKeys().catch(() => []));
      } catch {
        setOnline(false);
      }
    };
    void load();
  }, [checkHealth]);

  // voices for the selected TTS provider (reloaded when its key changes)
  const ttsKey = keyOf(s.ttsProvider === 'openai' ? 'openai' : 'elevenlabs')?.last4;
  useEffect(() => {
    let off = false;
    const load = async () => {
      if (s.ttsProvider === 'browser') {
        const read = () => !off && setVoices(window.speechSynthesis?.getVoices().map((v) => ({ id: v.name, name: v.name, lang: v.lang })) ?? []);
        read();
        window.speechSynthesis?.addEventListener?.('voiceschanged', read, { once: true });
      } else if (online) {
        const list = await api.voices(s.ttsProvider).catch(() => []);
        if (!off) setVoices(list);
      }
    };
    void load();
    return () => {
      off = true;
    };
  }, [s.ttsProvider, online, ttsKey]);

  // the models this Gemini key can use
  const geminiKey = keyOf('gemini')?.last4;
  useEffect(() => {
    if (!online || s.llmProvider !== 'gemini' || !geminiKey) return;
    let off = false;
    void api.geminiModels().then((m) => !off && setGeminiModels(m), () => {});
    return () => {
      off = true;
    };
  }, [online, s.llmProvider, geminiKey]);

  /** A key was saved or removed: keep its status and re-check the providers. */
  const keyChanged = (k: ApiKeyStatus) => {
    setKeys((list) => [...list.filter((x) => x.id !== k.id), k]);
    void checkHealth();
  };

  const save = async (patch: SettingsPatch) => {
    const next = { ...s, ...patch };
    const valid = settingsSchema.safeParse(next);
    if (!valid.success) return setSaved(t('Not saved: a value is out of range.'));
    setS(valid.data);
    if (patch.uiLanguage) setUiLanguage(patch.uiLanguage);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(valid.data));
    if (online) {
      try {
        setS({ ...DEFAULT_SETTINGS, ...(await api.saveSettings(patch)) });
        setSaved(t('Saved'));
      } catch (e) {
        setSaved(t('Saved in this browser only: {error}', { error: (e as Error).message }));
      }
    } else setSaved(t('Saved in this browser (the API is offline)'));
    setTimeout(() => setSaved(null), 2500);
  };

  const preview = () => {
    const u = new SpeechSynthesisUtterance('Hello! I am your teacher. Let us learn something new today.');
    u.rate = s.speed;
    const speech = teachingLanguage(s.language).speech;
    u.lang = speech === 'hi-Latn' ? 'en-IN' : speech;
    const v = window.speechSynthesis.getVoices().find((x) => x.name === s.voice);
    if (v) u.voice = v;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const h = (id: string) => health?.find((x) => x.id === id);

  return (
    <Shell title={t('Settings')} actions={saved && <span className="text-sm text-emerald-300">{saved}</span>}>
      {online === false && (
        <Card title={t('The tutor API is offline')} hint={t('Settings are kept in this browser until the API is back. Start everything with pnpm dev from the project root.')}>
          <span />
        </Card>
      )}

      <Card title={t('Language')} hint={t('The app language is for menus, buttons and messages. The teaching language is what the teacher speaks and writes: lessons, courses, sections and classes.')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('App language')} hint={t('Menus, buttons and messages of this app.')}>
            <select className={inputCls} value={s.uiLanguage} onChange={(e) => void save({ uiLanguage: e.target.value as Settings['uiLanguage'] })}>
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </Field>
          <Field label={t('Teaching language')} hint={t('What the teacher speaks and writes. Also switchable from the top bar; applies from the next question.')}>
            <select className={inputCls} value={teachingLanguage(s.language).code} onChange={(e) => void save({ language: e.target.value })}>
              {TEACHING_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label === l.native ? l.label : `${l.label} · ${l.native}`}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card title={t('Teacher (language model)')} hint={t('Switching is one click; nothing else changes. The provider is used for the next question.')}>
        <div className="mb-3 flex justify-end">
          <button className={btnCls} onClick={() => void checkHealth()} disabled={!online}>
            <RefreshCw size={14} /> {t('Check providers')}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {LLM_PROVIDERS.map((id) => {
            const st = h(id);
            const active = s.llmProvider === id;
            return (
              <button
                key={id}
                onClick={() => void save({ llmProvider: id })}
                className={`rounded-2xl border p-3 text-left transition duration-200 ${active ? 'border-[color-mix(in_srgb,var(--accent)_70%,transparent)] bg-[color-mix(in_srgb,var(--accent)_7%,transparent)] shadow-[0_0_30px_-12px_var(--accent)]' : 'border-[var(--line)] hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:bg-white/[0.03]'}`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{t(PROVIDER_INFO[id].name)}</span>
                  {active && <span className="ml-auto rounded-full bg-[var(--accent)] px-2 text-xs font-medium text-black shadow-[var(--glow-accent)]">{t('active')}</span>}
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">{t(PROVIDER_INFO[id].hint)}</p>
                <p className="mt-2 flex items-center gap-1 text-xs">
                  {!online ? (
                    <span className="text-[var(--muted)]">{t('API offline')}</span>
                  ) : !health ? (
                    <span className="text-[var(--muted)]">{t('checking…')}</span>
                  ) : st?.ok ? (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-400" /> <span className="text-emerald-300">{t(st.detail ?? 'ready')}</span>
                    </>
                  ) : (
                    <>
                      <CircleAlert size={13} className="text-amber-400" /> <span className="text-amber-300">{t(st?.detail ?? 'not available')}</span>
                    </>
                  )}
                </p>
              </button>
            );
          })}
        </div>

        {s.llmProvider === 'anthropic-api' && online && (
          <div className="mt-5">
            <ApiKeyField id="anthropic" label={t('Claude API key')} status={keyOf('anthropic')} getKeyUrl="https://console.anthropic.com/settings/keys" onChange={keyChanged} />
          </div>
        )}
        {(s.llmProvider === 'claude-agent-sdk' || s.llmProvider === 'anthropic-api') && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label={t('Lesson model')} hint={t('Writes whole lessons and redirects.')}>
              <input className={inputCls} value={s.lessonModel} onChange={(e) => setS({ ...s, lessonModel: e.target.value })} onBlur={() => void save({ lessonModel: s.lessonModel.trim() })} />
            </Field>
            <Field label={t('Quick model')} hint={t('Answers interrupts fast. Leave empty to use the lesson model.')}>
              <input className={inputCls} value={s.quickModel} onChange={(e) => setS({ ...s, quickModel: e.target.value })} onBlur={() => void save({ quickModel: s.quickModel.trim() })} />
            </Field>
          </div>
        )}
        {s.llmProvider === 'openai-compatible' && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label={t('Base URL')} hint="Ollama: http://127.0.0.1:11434/v1 · LM Studio: http://127.0.0.1:1234/v1">
              <input className={inputCls} value={s.openaiBaseUrl} onChange={(e) => setS({ ...s, openaiBaseUrl: e.target.value })} onBlur={() => void save({ openaiBaseUrl: s.openaiBaseUrl.trim() })} />
            </Field>
            <Field label={t('Model')}>
              <input className={inputCls} value={s.openaiModel} onChange={(e) => setS({ ...s, openaiModel: e.target.value })} onBlur={() => void save({ openaiModel: s.openaiModel.trim() })} />
            </Field>
            {online && (
              <div className="sm:col-span-2">
                <ApiKeyField id="openai-compatible" label={t('API key')} optional status={keyOf('openai-compatible')} onChange={keyChanged} />
              </div>
            )}
          </div>
        )}
        {s.llmProvider === 'gemini' && (
          <div className="mt-5">
            {online && <ApiKeyField id="gemini" label={t('Gemini API key')} status={keyOf('gemini')} getKeyUrl="https://aistudio.google.com/app/apikey" onChange={keyChanged} />}
            <Field label={t('Model')} hint={t('Flash models are fast and cheap; Pro models write better lessons but slower. If the model is busy, Gemini 3.5 Flash-Lite answers instead.')}>
              <input className={inputCls} list="gemini-models" value={s.geminiModel} onChange={(e) => setS({ ...s, geminiModel: e.target.value })} onBlur={() => void save({ geminiModel: s.geminiModel.trim() })} />
              <datalist id="gemini-models">
                {(geminiModels.length ? geminiModels : GEMINI_MODELS).map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Field>
          </div>
        )}
        {s.llmProvider === 'mock' && (
          <Field label={t('Mock speed: {ms} ms per line', { ms: s.mockDelayMs })}>
            <input type="range" min={0} max={1500} step={50} value={s.mockDelayMs} onChange={(e) => setS({ ...s, mockDelayMs: Number(e.target.value) })} onPointerUp={() => void save({ mockDelayMs: s.mockDelayMs })} className="w-full" />
          </Field>
        )}
      </Card>

      <Card title={t('Voice')} hint={t('If the server voice fails, the browser voice takes over, then captions only.')}>
        <Field label={t('Speech engine')}>
          <select className={inputCls} value={s.ttsProvider} onChange={(e) => void save({ ttsProvider: e.target.value as Settings['ttsProvider'] })}>
            {TTS_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {t(TTS_INFO[p])}
              </option>
            ))}
          </select>
        </Field>
        {online && s.ttsProvider === 'openai' && <ApiKeyField id="openai" label={t('OpenAI API key')} status={keyOf('openai')} getKeyUrl="https://platform.openai.com/api-keys" onChange={keyChanged} />}
        {online && s.ttsProvider === 'elevenlabs' && <ApiKeyField id="elevenlabs" label={t('ElevenLabs API key')} status={keyOf('elevenlabs')} getKeyUrl="https://elevenlabs.io/app/settings/api-keys" onChange={keyChanged} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Voice')}>
            {voices.length ? (
              <select className={inputCls} value={s.voice} onChange={(e) => void save({ voice: e.target.value })}>
                {!voices.some((v) => v.id === s.voice) && <option value={s.voice}>{s.ttsProvider === 'browser' ? s.voice || t('default') : t('Default voice')}</option>}
                {voices.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.lang ? ` (${v.lang})` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input className={inputCls} value={s.voice} onChange={(e) => setS({ ...s, voice: e.target.value })} onBlur={() => void save({ voice: s.voice.trim() })} />
            )}
          </Field>
          <Field label={t('Hindi voice')} hint={t('Used automatically for Devanagari text.')}>
            {voices.length && s.ttsProvider !== 'browser' ? (
              <select className={inputCls} value={s.hindiVoice} onChange={(e) => void save({ hindiVoice: e.target.value })}>
                {!voices.some((v) => v.id === s.hindiVoice) && <option value={s.hindiVoice}>{t('Default voice')}</option>}
                {[...voices]
                  .sort((a, b) => Number(b.lang === 'hi') - Number(a.lang === 'hi'))
                  .map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                      {v.lang ? ` (${v.lang})` : ''}
                    </option>
                  ))}
              </select>
            ) : (
              <input className={inputCls} value={s.hindiVoice} onChange={(e) => setS({ ...s, hindiVoice: e.target.value })} onBlur={() => void save({ hindiVoice: s.hindiVoice.trim() })} />
            )}
          </Field>
        </div>
        <Field label={t('Speed: {x}×', { x: s.speed.toFixed(2) })}>
          <input type="range" min={SPEED_MIN} max={SPEED_MAX} step={0.25} value={s.speed} onChange={(e) => setS({ ...s, speed: Number(e.target.value) })} onPointerUp={() => void save({ speed: s.speed })} onKeyUp={() => void save({ speed: s.speed })} className="w-full" />
        </Field>
        {s.ttsProvider === 'browser' && (
          <button className={btnCls} onClick={preview}>
            <Volume2 size={14} /> {t('Preview voice')}
          </button>
        )}
      </Card>

      <Card title={t('Learner')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Level')}>
            <select className={inputCls} value={s.level} onChange={(e) => void save({ level: e.target.value as Settings['level'] })}>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {t(l)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Voice input')}>
            <select className={inputCls} value={s.sttProvider} onChange={(e) => void save({ sttProvider: e.target.value as Settings['sttProvider'] })}>
              {STT_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p === 'webspeech' ? t('Browser speech recognition') : p === 'whisper' ? t('Local whisper server') : t('Off (type only)')}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card title={t('Board')}>
        <div className="flex flex-wrap gap-6">
          <Field label={t('Theme')}>
            <select className={inputCls} value={s.theme} onChange={(e) => void save({ theme: e.target.value as Settings['theme'] })}>
              <option value="chalkboard">{t('Chalkboard')}</option>
              <option value="whiteboard">{t('Whiteboard')}</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.captions} onChange={(e) => void save({ captions: e.target.checked })} /> {t('Captions')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.keepPlayingWhenHidden} onChange={(e) => void save({ keepPlayingWhenHidden: e.target.checked })} /> {t('Keep playing in a background tab')}
          </label>
          <label className="flex items-center gap-2 text-sm" title={t('Courses: while a class plays, the next class is written in the background so it starts instantly. Uses one extra generation ahead.')}>
            <input type="checkbox" checked={s.prefetchNextClass} onChange={(e) => void save({ prefetchNextClass: e.target.checked })} /> {t('Prepare the next course class in advance')}
          </label>
        </div>
      </Card>

      <Card title={t('Pronunciations')} hint={t('How the teacher should say words that voices get wrong, for example kubectl → cube control.')}>
        <ul className="mb-3 space-y-2">
          {Object.entries(s.pronunciations).map(([w, say]) => (
            <li key={w} className="flex items-center gap-2 text-sm">
              <code className="rounded bg-[var(--app-bg)] px-2 py-1">{w}</code> → <span>{say}</span>
              <button
                className="ml-auto text-[var(--muted)] hover:text-red-300 pointer-coarse:p-3"
                aria-label={t('Remove {title}', { title: w })}
                onClick={() => {
                  const next = { ...s.pronunciations };
                  delete next[w];
                  void save({ pronunciations: next });
                }}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2 max-sm:flex-col"
          onSubmit={(e) => {
            e.preventDefault();
            const [w, say] = [newWord[0].trim(), newWord[1].trim()];
            if (!w || !say) return;
            void save({ pronunciations: { ...s.pronunciations, [w]: say } });
            setNewWord(['', '']);
          }}
        >
          <input className={inputCls} placeholder={t('word')} maxLength={60} value={newWord[0]} onChange={(e) => setNewWord([e.target.value, newWord[1]])} />
          <input className={inputCls} placeholder={t('say it as')} maxLength={120} value={newWord[1]} onChange={(e) => setNewWord([newWord[0], e.target.value])} />
          <button className={btnCls} type="submit">
            <Plus size={14} /> {t('Add')}
          </button>
        </form>
      </Card>
    </Shell>
  );
}
