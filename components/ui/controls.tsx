'use client';

import { AnimatePresence, motion } from 'motion/react';
import {
  Captions as CaptionsIcon,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Mic,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Square,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CheckItem, Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import { dismissNotice, useTutor, type Notice } from '@/lib/store';

/* ---------------------------------------------------------------- captions */

export function Captions({ player, show }: { player: EngineSnapshot; show: boolean }) {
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
  if (!show) return <div className="h-14" aria-hidden />;
  const words = text.split(/\s+/).filter(Boolean);
  // active word estimated by position: good enough, exact timing isn't required
  const progress = cap && active ? Math.min(1, (Date.now() - cap.startedAt) / Math.max(1, cap.durationMs)) : 1;
  const current = Math.floor(progress * words.length);
  return (
    <div className="flex h-14 items-center justify-center px-6" aria-live="polite" aria-atomic="true">
      <p className="max-w-4xl text-center text-lg leading-snug">
        {words.map((w, i) => (
          <span key={i} className={i === current && active ? 'text-[var(--accent)]' : i < current || !active ? 'text-[var(--text)]' : 'text-[var(--muted)]'}>
            {w}{' '}
          </span>
        ))}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- input bar */

export function InputBar(props: {
  onSend: (text: string) => void;
  onPttDown: () => void;
  onPttUp: () => void;
  canNew: boolean;
  onNew: (text: string) => void;
}) {
  const voice = useTutor((s) => s.voice);
  const status = useTutor((s) => s.player.status);
  const hindi = useTutor((s) => s.settings.language.toLowerCase().startsWith('hi'));
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // a low-confidence transcript lands here for editing
  useEffect(() => {
    if (voice.editable) {
      setText(voice.editable);
      input.current?.focus();
    }
  }, [voice.editable]);
  const send = (asNew = false) => {
    const t = text.trim();
    if (!t) return;
    setText('');
    if (asNew) props.onNew(t);
    else props.onSend(t);
  };
  const listening = voice.active || status === 'listening';
  return (
    <div className="flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-2">
      <button
        aria-label="Hold to talk"
        title={voice.supported ? 'Hold to talk (or hold Space)' : 'Voice input is unavailable here; type instead'}
        disabled={!voice.supported}
        onPointerDown={(e) => {
          e.preventDefault();
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          props.onPttDown();
        }}
        onPointerUp={props.onPttUp}
        onPointerCancel={props.onPttUp}
        className={`relative flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-xl transition ${listening ? 'bg-red-500 text-white' : 'bg-[var(--panel-2)] text-[var(--text)] hover:bg-[var(--line)]'} disabled:opacity-40`}
      >
        <Mic size={20} />
        {listening && <span className="absolute inset-0 animate-ping rounded-xl bg-red-500/40" />}
      </button>
      <input
        ref={input}
        value={listening ? voice.partial || 'Listening…' : text}
        readOnly={listening}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') send(e.shiftKey);
          e.stopPropagation();
        }}
        placeholder={
          status === 'checking'
            ? hindi
              ? 'अपना जवाब लिखें…'
              : 'Type your answer…'
            : hindi
              ? 'कुछ भी पूछें… (बोलने के लिए Space दबाकर रखें)'
              : 'Ask anything… (hold Space to talk)'
        }
        className={`h-11 min-w-0 flex-1 bg-transparent px-2 text-base outline-none placeholder:text-[var(--muted)] ${listening ? 'italic text-[var(--muted)]' : ''}`}
      />
      {props.canNew && text.trim() && (
        <button onClick={() => send(true)} title="Start a new lesson on this (Shift+Enter)" className="h-11 shrink-0 rounded-xl px-3 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)]">
          New lesson
        </button>
      )}
      <button aria-label="Send" onClick={() => send()} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-black disabled:opacity-40" disabled={!text.trim() || listening}>
        <Send size={18} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------- control bar */

export function ControlBar(props: {
  player: EngineSnapshot;
  speed: number;
  captions: boolean;
  generating: boolean;
  hasLesson: boolean;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRestart: () => void;
  onSpeed: (d: number) => void;
  onCaptions: () => void;
  onCancel: () => void;
  onStop: () => void;
}) {
  const st = props.player.status;
  const playing = st === 'playing' || st === 'buffering';
  const btn = 'flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text)] hover:bg-[var(--panel-2)] disabled:opacity-30';
  return (
    <div className="flex items-center gap-1">
      <button className={btn} onClick={props.onPrev} disabled={!props.hasLesson} aria-label="Previous step (J)" title="Previous step (J)">
        <ChevronLeft size={20} />
      </button>
      <button className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--text)] text-black disabled:opacity-30" onClick={props.onToggle} disabled={!props.hasLesson} aria-label={playing ? 'Pause (K)' : 'Play (K)'} title={playing ? 'Pause (K)' : 'Play (K)'}>
        {st === 'thinking' ? <Loader2 className="animate-spin" size={20} /> : playing ? <Pause size={20} /> : <Play size={20} className="ml-0.5" />}
      </button>
      <button className={btn} onClick={props.onNext} disabled={!props.hasLesson} aria-label="Next step (L)" title="Next step (L)">
        <ChevronRight size={20} />
      </button>
      <button className={btn} onClick={props.onRestart} disabled={!props.hasLesson} aria-label="Restart" title="Restart from the beginning">
        <RotateCcw size={16} />
      </button>
      <div className="mx-2 flex items-center gap-1 rounded-lg bg-[var(--panel-2)] px-1">
        <button className={btn} onClick={() => props.onSpeed(-0.25)} aria-label="Slower (−)" title="Slower (−)">
          <Minus size={14} />
        </button>
        <span className="w-12 text-center text-sm tabular-nums">{props.speed.toFixed(2).replace(/0$/, '')}×</span>
        <button className={btn} onClick={() => props.onSpeed(0.25)} aria-label="Faster (+)" title="Faster (+)">
          <Plus size={14} />
        </button>
      </div>
      <button className={`${btn} ${props.captions ? 'text-[var(--accent)]' : ''}`} onClick={props.onCaptions} aria-label="Captions (C)" title="Captions (C)">
        <CaptionsIcon size={18} />
      </button>
      {props.generating && (
        <button className="ml-2 flex h-9 items-center gap-1 rounded-lg px-3 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)]" onClick={props.onCancel} title="Stop generating the rest of this lesson">
          <X size={14} /> Stop generating
        </button>
      )}
      {(playing || st === 'paused' || st === 'resumePrompt') && (
        <button className={btn} onClick={props.onStop} aria-label="Stop" title="Stop">
          <Square size={14} />
        </button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- scrubber */

/** Timeline of scenes and steps, with markers for asides. Click to seek. */
export function Scrubber({ timeline, player, onSeek }: { timeline: Timeline; player: EngineSnapshot; onSeek: (index: number) => void }) {
  const items = timeline.items;
  if (!items.length) return <div className="h-6" />;
  const current = player.track === 'main' ? player.pos.index : (player.mainPos?.index ?? 0);
  const asideAt = new Map<string, number>();
  for (const a of timeline.asides) {
    const step = a.start.returnTo?.step;
    if (step) asideAt.set(step, (asideAt.get(step) ?? 0) + 1);
  }
  return (
    <div className="flex h-6 items-center gap-[3px]" role="slider" aria-label="Lesson position" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={current}>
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
            {asides > 0 && <span className="absolute -top-2 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-pink-400" title="A question was asked here" />}
          </button>
        );
      })}
      {timeline.items[timeline.items.length - 1]?.kind !== 'end' && <span className="ml-1 h-2 w-10 shimmer rounded-full bg-[var(--line)]" title="Still generating" />}
    </div>
  );
}

/* ------------------------------------------------------------ check card */

export function CheckCard({ check, result, onAnswer, onSkip }: { check: CheckItem; result: EngineSnapshot['checkResult']; onAnswer: (a: string) => void; onSkip: () => void }) {
  const [typed, setTyped] = useState('');
  const c = check.check;
  return (
    <motion.div className="absolute inset-x-0 bottom-10 mx-auto w-[980px] rounded-2xl border-2 border-[var(--c1)] bg-[color-mix(in_srgb,var(--board)_94%,black)] p-8 text-[var(--ink)] shadow-2xl" initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }}>
      <div className="font-chalk mb-1 text-[30px] text-[var(--c1)]">Quick check</div>
      <div className="font-hand mb-5 text-[36px] leading-tight">{c.question}</div>
      {!result ? (
        <div className="flex flex-wrap items-center gap-3">
          {c.options?.map((o, i) => (
            <button key={o} onClick={() => onAnswer(o)} className="font-hand rounded-xl border-2 border-[var(--card-edge)] px-6 py-3 text-[28px] hover:border-[var(--hl)] hover:text-[var(--hl)]">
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
              <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.stopPropagation()} placeholder="Your answer" className="font-hand rounded-xl border-2 border-[var(--card-edge)] bg-transparent px-4 py-2 text-[28px] outline-none" />
            </form>
          )}
          <button onClick={onSkip} className="ml-auto text-[20px] text-[var(--ink-soft)] underline">
            Skip
          </button>
          <div className="w-full text-[18px] text-[var(--ink-soft)]">Click an option, say it, or hold Space and answer by voice.</div>
        </div>
      ) : (
        <div className="font-hand text-[30px]">
          <span className={result.correct ? 'text-[var(--c3)]' : 'text-[var(--c2)]'}>{result.correct ? '✓ Correct!' : `✗ The answer is ${result.answer}.`}</span> <span className="text-[var(--ink-soft)]">{result.explain}</span>
        </div>
      )}
    </motion.div>
  );
}

/* ----------------------------------------------------------------- notices */

export function Notices() {
  const notices = useTutor((s) => s.notices);
  return (
    <div className="pointer-events-none fixed right-4 top-16 z-50 flex w-96 flex-col gap-2">
      <AnimatePresence>
        {notices.map((n: Notice) => (
          <motion.div
            key={n.id}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 30 }}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl ${n.tone === 'error' ? 'border-red-500/40 bg-red-950/90' : n.tone === 'warn' ? 'border-amber-500/40 bg-amber-950/90' : 'border-[var(--line)] bg-[var(--panel)]'}`}
          >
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
            <button className="shrink-0 opacity-60 hover:opacity-100" onClick={() => dismissNotice(n.id)} aria-label="Dismiss">
              <X size={14} />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
