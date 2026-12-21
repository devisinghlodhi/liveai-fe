'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Keyboard,
  Mic,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { CheckItem, Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import { dismissNotice, useTutor, type Notice } from '@/lib/store';
import { useT } from '@/lib/i18n';
import { fractionAt } from '@/lib/ui/rect';
import { useTouch } from '@/lib/ui/viewport';
import { boardWords } from '../stage/util';

/* ---------------------------------------------------------------- captions */

/** `inline`: under the board on an upright phone; `small`: over the board on a sideways one. */
export function Captions({ player, show, size = 'normal' }: { player: EngineSnapshot; show: boolean; size?: 'normal' | 'small' | 'inline' }) {
  const cap = player.caption;
  const [, force] = useState(0);
  const active = player.status === 'playing' && !!cap;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    const loop = () => {
      force((n) => n + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [active]);
  let text = cap?.text ?? '';
  if (player.status === 'thinking' && player.thinkingSince && Date.now() - player.thinkingSince > 8000) text = 'Still thinking…';
  if (!show || !words0(text)) return null;
  const words = text.split(/\s+/).filter(Boolean);
  // active word estimated by position: good enough, exact timing isn't required
  const progress = cap && active ? Math.min(1, (Date.now() - cap.startedAt) / Math.max(1, cap.durationMs)) : 1;
  const current = Math.floor(progress * words.length);
  return (
    <div className={`flex justify-center ${size === 'normal' ? 'px-6' : 'px-4'}`} aria-live="polite" aria-atomic="true">
      <p
        className={
          size === 'inline'
            ? 'text-center text-[15px] leading-snug'
            : `rounded-2xl border border-white/10 bg-black/55 text-center leading-snug shadow-[0_10px_40px_-12px_rgba(0,0,0,0.8)] backdrop-blur-md ${size === 'small' ? 'max-w-[86%] px-3 py-1 text-sm' : 'max-w-4xl px-5 py-2 text-lg'}`
        }
      >
        {words.map((w, i) => (
          // karaoke: said words are bright, the word being said glows, the rest waits dimmed
          <span
            key={i}
            className={`transition-colors duration-150 ${i === current && active ? 'caption-now' : i < current || !active ? 'text-white' : 'text-white/45'}`}
          >
            {w}{' '}
          </span>
        ))}
      </p>
    </div>
  );
}

const words0 = (t: string) => t.trim().length > 0;

/* --------------------------------------------------------------- input bar */

/**
 * The learner's question draft, shared by the dock's mic and keyboard buttons and its text row (they sit in
 * different places in the dock, so the state lives here rather than in one component).
 */
export function useAsk(opts: { onSend: (text: string) => void; onNew: (text: string) => void; onOpen: () => void }) {
  const voice = useTutor((s) => s.voice);
  const status = useTutor((s) => s.player.status);
  const [text, setText] = useState('');
  // a low-confidence transcript lands in the text row for editing
  useEffect(() => {
    if (voice.editable) {
      setText(voice.editable);
      opts.onOpen();
    }
  }, [voice.editable]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = (asNew = false) => {
    const t = text.trim();
    if (!t) return;
    setText('');
    if (asNew) opts.onNew(t);
    else opts.onSend(t);
  };
  return { text, setText, send, voice, status, listening: voice.active || status === 'listening', open: opts.onOpen };
}
export type Ask = ReturnType<typeof useAsk>;

/** Tap and talk, or hold while talking. */
export function MicButton({ ask, onPttDown, onPttUp }: { ask: Ask; onPttDown: () => void; onPttUp: () => void }) {
  const t = useT();
  return (
    <button
      aria-label={ask.listening ? t('Finish speaking') : t('Tap or hold to talk')}
      title={ask.voice.supported ? t('Tap and talk, or hold while you talk (or hold Space)') : t('Voice input is unavailable here; type instead')}
      disabled={!ask.voice.supported}
      onPointerDown={(e) => {
        e.preventDefault();
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        onPttDown();
      }}
      onPointerUp={onPttUp}
      onPointerCancel={onPttUp}
      onContextMenu={(e) => e.preventDefault()} // a long press is talking, not a menu
      className={`relative flex h-10 w-10 shrink-0 touch-none select-none [-webkit-touch-callout:none] items-center justify-center rounded-full transition ${ask.listening ? 'bg-red-500 text-white' : 'bg-white/10 text-[var(--text)] hover:bg-white/20'} disabled:opacity-40`}
    >
      <Mic size={18} />
      {ask.listening && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/40" />}
    </button>
  );
}

/** Opens the text row (a dot shows when a typed question is waiting there). */
export function KeyboardButton({ ask, active }: { ask: Ask; active: boolean }) {
  const t = useT();
  const draft = !!ask.text.trim();
  return (
    <button
      aria-label={t('Type a question (/)')}
      title={t('Type a question (/)')}
      aria-pressed={active}
      onClick={ask.open}
      className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full hover:bg-white/10 ${active || draft ? 'text-[var(--accent)]' : 'text-[var(--text)]'} ${active ? 'bg-white/10' : ''}`}
    >
      <Keyboard size={18} />
      {draft && !active && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--accent)]" title={t('You have an unsent question')} />}
    </button>
  );
}

/** The text row: always mounted (so `/` can focus it and a draft survives), shown by the dock when open. */
export function AskField({ ask, inputRef, canNew, tabbable, onClose }: { ask: Ask; inputRef: RefObject<HTMLInputElement | null>; canNew: boolean; tabbable: boolean; onClose: () => void }) {
  const t = useT();
  const touch = useTouch();
  const { text, listening } = ask;
  return (
    <div className="flex items-center gap-1.5 rounded-full bg-black/25 p-1 transition-shadow has-[input:focus-visible]:shadow-[var(--glow-sm)]">
      <input
        ref={inputRef}
        tabIndex={tabbable ? 0 : -1}
        value={listening ? ask.voice.partial || t('Listening…') : text}
        readOnly={listening}
        onChange={(e) => ask.setText(e.target.value)}
        onFocus={ask.open}
        onBlur={() => !text.trim() && onClose()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') ask.send(e.shiftKey);
          e.stopPropagation();
        }}
        placeholder={ask.status === 'checking' ? t('Type your answer…') : touch ? t('Ask anything…') : t('Ask anything… (hold Space to talk)')}
        enterKeyHint="send"
        onKeyUp={(e) => {
          if (e.key === 'Escape') {
            e.currentTarget.blur();
            onClose();
          }
        }}
        className={`bare-field h-10 min-w-0 flex-1 bg-transparent px-3 text-[15px] outline-none pointer-coarse:text-base placeholder:text-[var(--muted)] ${listening ? 'italic text-[var(--muted)]' : ''}`}
      />
      {canNew && text.trim() && (
        <button tabIndex={tabbable ? 0 : -1} onClick={() => ask.send(true)} title={t('Start a new lesson on this (Shift+Enter)')} className="h-10 shrink-0 rounded-full px-3 text-sm text-[var(--muted)] hover:bg-white/10">
          {t('New lesson')}
        </button>
      )}
      <button tabIndex={tabbable ? 0 : -1} aria-label={t('Send')} onClick={() => ask.send()} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-black disabled:opacity-40" disabled={!text.trim() || listening}>
        <Send size={16} />
      </button>
    </div>
  );
}

/* ---------------------------------------------------------------- scrubber */

/** Timeline of scenes and steps, with markers for asides. Click to seek. */
export function Scrubber({ timeline, player, onSeek }: { timeline: Timeline; player: EngineSnapshot; onSeek: (index: number) => void }) {
  const t = useT();
  const items = timeline.items;
  if (!items.length) return <div className="h-6" />;
  const current = player.track === 'main' ? player.pos.index : (player.mainPos?.index ?? 0);
  const asideAt = new Map<string, number>();
  for (const a of timeline.asides) {
    const step = a.start.returnTo?.step;
    if (step) asideAt.set(step, (asideAt.get(step) ?? 0) + 1);
  }
  return (
    <div className="flex h-6 items-center gap-[3px]" role="slider" aria-label={t('Lesson position')} aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={current}>
      {items.map((it, i) => {
        const sceneStart = it.kind === 'step' && it.sceneStart && i > 0;
        const asides = it.kind === 'step' ? (asideAt.get(it.step.id) ?? 0) : 0;
        const title = it.kind === 'step' ? `${it.scene?.title ?? ''} · ${it.step.c}` : it.kind;
        return (
          <button
            key={it.key}
            title={title}
            onClick={() => onSeek(i)}
            className={`relative h-2 flex-1 rounded-full transition-all hover:h-3 ${sceneStart ? 'ml-2' : ''} ${i < current ? 'bg-[var(--accent)]' : i === current ? 'bg-[var(--text)]' : 'bg-[var(--line)]'} ${it.kind === 'check' ? 'max-w-3 !bg-sky-400/70' : ''}`}
          >
            {asides > 0 && <span className="absolute -top-2 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-pink-400" title={t('A question was asked here')} />}
          </button>
        );
      })}
      {timeline.items[timeline.items.length - 1]?.kind !== 'end' && <span className="ml-1 h-2 w-10 shimmer rounded-full bg-[var(--line)]" title={t('Still generating')} />}
    </div>
  );
}

/** A progress bar to drag with a finger: the step bars of the desktop scrubber are too thin to hit. */
export function SeekBar({ timeline, player, onSeek }: { timeline: Timeline; player: EngineSnapshot; onSeek: (index: number) => void }) {
  const t = useT();
  const bar = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const items = timeline.items;
  const last = Math.max(1, items.length - 1);
  const current = player.track === 'main' ? player.pos.index : (player.mainPos?.index ?? 0);
  const at = drag ?? Math.min(current, last);
  const pick = (e: PointerEvent) => Math.round(fractionAt(bar.current!, e.clientX, e.clientY) * last);
  const onKey = (e: KeyboardEvent) => {
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : null;
    if (to === null) return;
    e.preventDefault();
    onSeek(Math.min(last, Math.max(0, to)));
  };
  return (
    <div
      className="relative flex h-8 cursor-pointer touch-none items-center"
      role="slider"
      tabIndex={0}
      aria-label={t('Lesson position')}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={at}
      onKeyDown={onKey}
      onPointerDown={(e) => {
        if (!items.length) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDrag(pick(e));
      }}
      onPointerMove={(e) => drag !== null && setDrag(pick(e))}
      onPointerUp={(e) => {
        if (drag === null) return;
        setDrag(null);
        onSeek(pick(e));
      }}
      onPointerCancel={() => setDrag(null)}
    >
      <div ref={bar} className="relative h-1.5 w-full rounded-full bg-white/12">
        <div className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]" style={{ width: `${(at / last) * 100}%` }} />
        {items.map((it, i) => it.kind === 'step' && it.sceneStart && i > 0 && <span key={it.key} className="absolute inset-y-0 w-0.5 bg-[var(--app-bg)]" style={{ left: `${(i / last) * 100}%` }} aria-hidden />)}
        <span className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] shadow transition-transform ${drag !== null ? 'scale-125' : ''}`} style={{ left: `${(at / last) * 100}%` }} aria-hidden />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ check card */

/** Part of the class, so its words follow the lesson's teaching language (not the app language). */
export function CheckCard({ check, result, language, onAnswer, onSkip, compact }: { /** in screen pixels beside the board, not on it: phones shrink the board too much to read or tap */ compact?: boolean; check: CheckItem; result: EngineSnapshot['checkResult']; language?: string | null; onAnswer: (a: string) => void; onSkip: () => void }) {
  const [typed, setTyped] = useState('');
  const w = boardWords(language);
  const c = check.check;
  return (
    <motion.div
      className={`${compact ? 'relative w-full max-w-xl rounded-2xl p-4' : 'absolute inset-x-0 bottom-[190px] mx-auto w-[980px] rounded-3xl p-8'} border-2 bg-[color-mix(in_srgb,var(--board)_92%,black)] text-[var(--ink)] shadow-2xl backdrop-blur-md transition-[border-color,box-shadow] duration-500 ${
        result ? (result.correct ? 'border-[var(--c3)] shadow-[0_0_60px_-10px_var(--c3)]' : 'border-[var(--c2)]') : 'border-[color-mix(in_srgb,var(--c1)_70%,transparent)] shadow-[0_0_50px_-18px_var(--c1)]'
      }`}
      initial={{ y: 40, opacity: 0, scale: 0.98 }}
      animate={result && !result.correct ? { y: 0, opacity: 1, scale: 1, x: [0, -14, 12, -8, 5, 0] } : { y: 0, opacity: 1, scale: 1, x: 0 }}
      exit={{ y: 40, opacity: 0, scale: 0.98 }}
      transition={{ type: 'spring', stiffness: 380, damping: 30, x: { duration: 0.45 } }}
    >
      {result?.correct && !compact && <Sparkles />}
      <div className={`font-chalk text-[var(--c1)] ${compact ? 'text-xl' : 'mb-1 text-[30px]'}`}>{w.quickCheck}</div>
      <div className={`font-hand leading-tight ${compact ? 'mb-3 text-lg' : 'mb-5 text-[36px]'}`}>{c.question}</div>
      {!result ? (
        <div className={`flex flex-wrap items-center ${compact ? 'gap-2' : 'gap-3'}`}>
          {c.options?.map((o, i) => (
            <button key={o} onClick={() => onAnswer(o)} className={`font-hand border-2 border-[var(--card-edge)] text-left ${compact ? 'min-h-11 rounded-xl px-3.5 py-2 text-base' : 'rounded-2xl px-6 py-3 text-[28px]'} transition duration-200 hover:-translate-y-0.5 hover:border-[var(--hl)] hover:text-[var(--hl)] hover:shadow-[0_8px_30px_-10px_var(--hl)]`}>
              <span className="mr-2 opacity-60">{i + 1}.</span>
              {o}
            </button>
          ))}
          {!c.options?.length && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (typed.trim()) onAnswer(typed);
              }}
            >
              <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder={w.yourAnswer} className={`font-hand rounded-xl border-2 border-[var(--card-edge)] bg-transparent px-4 py-2 outline-none ${compact ? 'w-full text-base' : 'text-[28px]'}`} />
            </form>
          )}
          <button onClick={onSkip} className={`ml-auto text-[var(--ink-soft)] underline ${compact ? 'px-2 py-2 text-sm' : 'text-[20px]'}`}>
            {w.skip}
          </button>
          {!compact && <div className="w-full text-[18px] text-[var(--ink-soft)]">{w.checkHelp}</div>}
        </div>
      ) : (
        <div className={`font-hand ${compact ? 'text-base' : 'text-[30px]'}`}>
          <span className={result.correct ? 'text-[var(--c3)]' : 'text-[var(--c2)]'}>{result.correct ? `✓ ${w.correct}` : `✗ ${w.answerIs}: ${result.answer}`}</span> <span className="text-[var(--ink-soft)]">{result.explain}</span>
        </div>
      )}
    </motion.div>
  );
}

/** A small burst of light points for a correct answer. */
function Sparkles() {
  const reduce = useReducedMotion();
  if (reduce) return null;
  const pts = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const d = 140 + (i % 3) * 40;
    return { x: Math.cos(a) * d, y: Math.sin(a) * d * 0.55, s: 6 + (i % 4) * 3, c: ['var(--c3)', 'var(--hl)', 'var(--c1)', 'var(--c5)'][i % 4] };
  });
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2" aria-hidden>
      {pts.map((p, i) => (
        <motion.span
          key={i}
          className="absolute rounded-full"
          style={{ width: p.s, height: p.s, background: p.c, boxShadow: `0 0 12px ${p.c}` }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4 }}
          animate={{ x: p.x, y: p.y, opacity: 0, scale: 1 }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: (i % 5) * 0.02 }}
        />
      ))}
    </div>
  );
}

/* ----------------------------------------------------------------- notices */

export function Notices() {
  const notices = useTutor((s) => s.notices);
  const t = useT();
  return (
    <div className="pointer-events-none fixed inset-x-0 top-16 z-50 mx-auto flex w-96 max-w-[calc(100vw-2rem)] flex-col gap-2">
      <AnimatePresence>
        {notices.map((n: Notice) => (
          <motion.div
            key={n.id}
            layout
            initial={{ opacity: 0, y: -20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
            className="glass pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-2xl py-3 pl-5 pr-4 text-sm"
          >
            <span className={`absolute inset-y-0 left-0 w-1 ${n.tone === 'error' ? 'bg-red-400 shadow-[0_0_14px_#f87171]' : n.tone === 'warn' ? 'bg-amber-300 shadow-[0_0_14px_#fcd34d]' : 'bg-[image:var(--ai-grad)] shadow-[0_0_14px_var(--ai-1)]'}`} />
            <span className="flex-1">{n.text}</span>
            {n.action && (
              <button
                className="shrink-0 rounded-md bg-white/10 px-2 py-1 font-medium hover:bg-white/20"
                onClick={() => {
                  n.action!.run();
                  dismissNotice(n.id);
                }}
              >
                {n.action.label}
              </button>
            )}
            <button className="shrink-0 opacity-60 hover:opacity-100" onClick={() => dismissNotice(n.id)} aria-label={t('Dismiss')}>
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
