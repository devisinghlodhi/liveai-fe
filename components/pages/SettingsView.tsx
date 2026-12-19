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
  type ProviderHealth,
  type Settings,
  type SettingsPatch,
} from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { btnCls, Card, inputCls, Shell } from './Shell';

const SETTINGS_KEY = 'liveai.settings';

const PROVIDER_INFO: Record<(typeof LLM_PROVIDERS)[number], { name: string; hint: string }> = {
  'claude-agent-sdk': { name: 'Claude (your Claude Code login)', hint: 'Uses your subscription through the Claude Agent SDK. Run `claude` once and log in.' },
  'anthropic-api': { name: 'Claude API key', hint: 'Set TUTOR_ANTHROPIC_API_KEY in liveai-be/.env. Billed per token.' },
  'openai-compatible': { name: 'OpenAI-compatible', hint: 'OpenAI, Gemini, OpenRouter, Ollama or LM Studio. Key: OPENAI_COMPATIBLE_API_KEY in .env.' },
  mock: { name: 'Mock teacher', hint: 'Replays hand-written lessons. No model, no cost: for trying the app.' },
};

const TTS_INFO: Record<(typeof TTS_PROVIDERS)[number], string> = {
  browser: 'Browser voice (free, works offline, quality varies)',
  kokoro: 'Kokoro (local server, docker compose up kokoro)',
  openai: 'OpenAI TTS (OPENAI_API_KEY)',
  elevenlabs: 'ElevenLabs (ELEVENLABS_API_KEY)',
};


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
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  const [online, setOnline] = useState<boolean | null>(null);
  const [health, setHealth] = useState<ProviderHealth[] | null>(null);
  const [voices, setVoices] = useState<{ id: string; name: string; lang?: string }[]>([]);
  const [saved, setSaved] = useState<string | null>(null);
  const [newWord, setNewWord] = useState(['', '']);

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
        setS({ ...DEFAULT_SETTINGS, ...(await api.settings()) });
        setOnline(true);
        void checkHealth();
      } catch {
        setOnline(false);
      }
    };
    void load();
  }, [checkHealth]);

  // voices for the selected TTS provider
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
  }, [s.ttsProvider, online]);

  const save = async (patch: SettingsPatch) => {
    const next = { ...s, ...patch };
    const valid = settingsSchema.safeParse(next);
    if (!valid.success) return setSaved('Not saved: a value is out of range.');
    setS(valid.data);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(valid.data));
    if (online) {
      try {
        setS({ ...DEFAULT_SETTINGS, ...(await api.saveSettings(patch)) });
        setSaved('Saved');
      } catch (e) {
        setSaved(`Saved in this browser only: ${(e as Error).message}`);
      }
    } else setSaved('Saved in this browser (the API is offline)');
    setTimeout(() => setSaved(null), 2500);
  };

  const preview = () => {
    const u = new SpeechSynthesisUtterance('Hello! I am your teacher. Let us learn something new today.');
    u.rate = s.speed;
    u.lang = s.language.startsWith('hi') ? 'hi-IN' : s.language;
    const v = window.speechSynthesis.getVoices().find((x) => x.name === s.voice);
    if (v) u.voice = v;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  };

  const h = (id: string) => health?.find((x) => x.id === id);

  return (
    <Shell title="Settings" actions={saved && <span className="text-sm text-emerald-300">{saved}</span>}>
      {online === false && (
        <Card title="The tutor API is offline" hint="Settings are kept in this browser until the API is back. Start everything with pnpm dev from the project root.">
          <span />
        </Card>
      )}

      <Card
        title="Teacher (language model)"
        hint="Switching is one click; nothing else changes. The provider is used for the next question."
      >
        <div className="mb-3 flex justify-end">
          <button className={btnCls} onClick={() => void checkHealth()} disabled={!online}>
            <RefreshCw size={14} /> Check providers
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
                className={`rounded-xl border p-3 text-left transition ${active ? 'border-[var(--accent)] bg-[var(--panel-2)]' : 'border-[var(--line)] hover:border-[var(--muted)]'}`}
              >
                <div className="flex items-center gap-2">
                  <span className="font-medium">{PROVIDER_INFO[id].name}</span>
                  {active && <span className="ml-auto rounded-full bg-[var(--accent)] px-2 text-xs text-black">active</span>}
                </div>
                <p className="mt-1 text-xs text-[var(--muted)]">{PROVIDER_INFO[id].hint}</p>
                <p className="mt-2 flex items-center gap-1 text-xs">
                  {!online ? (
                    <span className="text-[var(--muted)]">API offline</span>
                  ) : !health ? (
                    <span className="text-[var(--muted)]">checking…</span>
                  ) : st?.ok ? (
                    <>
                      <CheckCircle2 size={13} className="text-emerald-400" /> <span className="text-emerald-300">{st.detail ?? 'ready'}</span>
                    </>
                  ) : (
                    <>
                      <CircleAlert size={13} className="text-amber-400" /> <span className="text-amber-300">{st?.detail ?? 'not available'}</span>
                    </>
                  )}
                </p>
              </button>
            );
          })}
        </div>

        {(s.llmProvider === 'claude-agent-sdk' || s.llmProvider === 'anthropic-api') && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Lesson model" hint="Writes whole lessons and redirects.">
              <input className={inputCls} value={s.lessonModel} onChange={(e) => setS({ ...s, lessonModel: e.target.value })} onBlur={() => void save({ lessonModel: s.lessonModel.trim() })} />
            </Field>
            <Field label="Quick model" hint="Answers interrupts fast. Leave empty to use the lesson model.">
              <input className={inputCls} value={s.quickModel} onChange={(e) => setS({ ...s, quickModel: e.target.value })} onBlur={() => void save({ quickModel: s.quickModel.trim() })} />
            </Field>
          </div>
        )}
        {s.llmProvider === 'openai-compatible' && (
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Base URL" hint="Ollama: http://127.0.0.1:11434/v1 · LM Studio: http://127.0.0.1:1234/v1">
              <input className={inputCls} value={s.openaiBaseUrl} onChange={(e) => setS({ ...s, openaiBaseUrl: e.target.value })} onBlur={() => void save({ openaiBaseUrl: s.openaiBaseUrl.trim() })} />
            </Field>
            <Field label="Model">
              <input className={inputCls} value={s.openaiModel} onChange={(e) => setS({ ...s, openaiModel: e.target.value })} onBlur={() => void save({ openaiModel: s.openaiModel.trim() })} />
            </Field>
          </div>
        )}
        {s.llmProvider === 'mock' && (
          <Field label={`Mock speed: ${s.mockDelayMs} ms per line`}>
            <input type="range" min={0} max={1500} step={50} value={s.mockDelayMs} onChange={(e) => setS({ ...s, mockDelayMs: Number(e.target.value) })} onPointerUp={() => void save({ mockDelayMs: s.mockDelayMs })} className="w-full" />
          </Field>
        )}
      </Card>

      <Card title="Voice" hint="If the server voice fails, the browser voice takes over, then captions only.">
        <Field label="Speech engine">
          <select className={inputCls} value={s.ttsProvider} onChange={(e) => void save({ ttsProvider: e.target.value as Settings['ttsProvider'] })}>
            {TTS_PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {TTS_INFO[p]}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Voice">
            {voices.length ? (
              <select className={inputCls} value={s.voice} onChange={(e) => void save({ voice: e.target.value })}>
                {!voices.some((v) => v.id === s.voice) && <option value={s.voice}>{s.voice || 'default'}</option>}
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
          <Field label="Hindi voice" hint="Used automatically for Devanagari text.">
            <input className={inputCls} value={s.hindiVoice} onChange={(e) => setS({ ...s, hindiVoice: e.target.value })} onBlur={() => void save({ hindiVoice: s.hindiVoice.trim() })} />
          </Field>
        </div>
        <Field label={`Speed: ${s.speed.toFixed(2)}×`}>
          <input type="range" min={0.75} max={1.5} step={0.05} value={s.speed} onChange={(e) => setS({ ...s, speed: Number(e.target.value) })} onPointerUp={() => void save({ speed: s.speed })} onKeyUp={() => void save({ speed: s.speed })} className="w-full" />
        </Field>
        {s.ttsProvider === 'browser' && (
          <button className={btnCls} onClick={preview}>
            <Volume2 size={14} /> Preview voice
          </button>
        )}
      </Card>

      <Card title="Learner">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Teaching language" hint="Also switchable from the top bar. Applies from the next question.">
            <select className={inputCls} value={teachingLanguage(s.language).code} onChange={(e) => void save({ language: e.target.value })}>
              {TEACHING_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label} · {l.native}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Level">
            <select className={inputCls} value={s.level} onChange={(e) => void save({ level: e.target.value as Settings['level'] })}>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Voice input">
            <select className={inputCls} value={s.sttProvider} onChange={(e) => void save({ sttProvider: e.target.value as Settings['sttProvider'] })}>
              {STT_PROVIDERS.map((p) => (
                <option key={p} value={p}>
                  {p === 'webspeech' ? 'Browser speech recognition' : p === 'whisper' ? 'Local whisper server' : 'Off (type only)'}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </Card>

      <Card title="Board">
        <div className="flex flex-wrap gap-6">
          <Field label="Theme">
            <select className={inputCls} value={s.theme} onChange={(e) => void save({ theme: e.target.value as Settings['theme'] })}>
              <option value="chalkboard">Chalkboard</option>
              <option value="whiteboard">Whiteboard</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.captions} onChange={(e) => void save({ captions: e.target.checked })} /> Captions
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={s.keepPlayingWhenHidden} onChange={(e) => void save({ keepPlayingWhenHidden: e.target.checked })} /> Keep playing in a background tab
          </label>
          <label className="flex items-center gap-2 text-sm" title="Courses: while a class plays, the next class is written in the background so it starts instantly. Uses one extra generation ahead.">
            <input type="checkbox" checked={s.prefetchNextClass} onChange={(e) => void save({ prefetchNextClass: e.target.checked })} /> Prepare the next course class in advance
          </label>
        </div>
      </Card>

      <Card title="Pronunciations" hint="How the teacher should say words that voices get wrong, for example kubectl → cube control.">
        <ul className="mb-3 space-y-2">
          {Object.entries(s.pronunciations).map(([w, say]) => (
            <li key={w} className="flex items-center gap-2 text-sm">
              <code className="rounded bg-[var(--app-bg)] px-2 py-1">{w}</code> → <span>{say}</span>
              <button
                className="ml-auto text-[var(--muted)] hover:text-red-300"
                aria-label={`Remove ${w}`}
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
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const [w, say] = [newWord[0].trim(), newWord[1].trim()];
            if (!w || !say) return;
            void save({ pronunciations: { ...s.pronunciations, [w]: say } });
            setNewWord(['', '']);
          }}
        >
          <input className={inputCls} placeholder="word" maxLength={60} value={newWord[0]} onChange={(e) => setNewWord([e.target.value, newWord[1]])} />
          <input className={inputCls} placeholder="say it as" maxLength={120} value={newWord[1]} onChange={(e) => setNewWord([newWord[0], e.target.value])} />
          <button className={btnCls} type="submit">
            <Plus size={14} /> Add
          </button>
        </form>
      </Card>
    </Shell>
  );
}
