'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Captions as CaptionsIcon, Check, ChevronLeft, ChevronRight, Loader2, Pause, Play, RotateCcw, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import { InputBar, Scrubber } from './controls';
import { Orb, type OrbState } from './orb';
import { Waveform } from './waveform';
import { useT } from '@/lib/i18n';

/** Playback speeds offered in the speed menu (the keyboard + / − steps by 0.25 within the same range). */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const fmtSpeed = (v: number) => `${Number.isInteger(v) ? v.toFixed(1) : v}×`;

/** The speed button: opens a small menu above it, like a video player's speed menu. */
function SpeedMenu({ speed, onSpeed, onOpenChange }: { speed: number; onSpeed: (v: number) => void; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const [open, setOpenState] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const setOpen = useCallback(
    (v: boolean) => {
      setOpenState(v);
      onOpenChange(v);
    },
    [onOpenChange],
  );
  useEffect(() => {
    if (!open) return;
    // focus the current speed so arrow keys work straight away
    list.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const onDown = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open, setOpen]);
  // closing on unmount keeps the dock from staying pinned
  useEffect(() => () => onOpenChange(false), [onOpenChange]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      setOpen(false);
      root.current?.querySelector<HTMLButtonElement>('button')?.focus();
      return;
    }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    e.stopPropagation();
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
  };

  return (
    <div ref={root} className="relative shrink-0" onKeyDown={onKey}>
      <button
        className={`h-9 rounded-full px-2.5 text-sm font-medium tabular-nums text-[var(--text)] hover:bg-white/10 ${open ? 'bg-white/10' : ''}`}
        onClick={() => setOpen(!open)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('Speed (+ / − keys)')}
        aria-label={t('Speed (+ / − keys)')}
      >
        {fmtSpeed(speed)}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={list}
            role="menu"
            aria-label={t('Playback speed')}
            className="absolute bottom-full right-0 mb-2 w-36 rounded-xl glass p-1 shadow-[0_12px_40px_rgba(0,0,0,0.5)]"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.14 }}
          >
            <div className="px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">{t('Playback speed')}</div>
            {[...SPEEDS].reverse().map((v) => {
              const active = Math.abs(v - speed) < 0.01;
              return (
                <button
                  key={v}
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    if (!active) onSpeed(v);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm tabular-nums outline-none hover:bg-white/10 focus-visible:bg-white/10 ${active ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text)]'}`}
                >
                  <span>{v === 1 ? t('Normal') : fmtSpeed(v)}</span>
                  {active && <Check size={14} aria-hidden />}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Video-player style auto-hide: awake on pointer movement over `area` or any key, asleep after `delay` ms,
 * unless `pinned` (paused, typing, listening…). Returns whether the full controls show.
 */
export function useAutoHide(area: RefObject<HTMLElement | null>, pinned: boolean, delay = 2500) {
  const [awake, setAwake] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedRef = useRef(pinned);
  // while pinned the countdown keeps restarting, so un-pinning (e.g. pressing play) leaves a full `delay` before hiding
  const arm = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(function tick() {
      if (pinnedRef.current) timer.current = setTimeout(tick, delay);
      else setAwake(false);
    }, delay);
  }, [delay]);
  const wake = useCallback(() => {
    setAwake(true);
    arm();
  }, [arm]);
  useEffect(() => {
    pinnedRef.current = pinned;
  }, [pinned]);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.addEventListener('pointermove', wake);
    el.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    arm();
    return () => {
      el.removeEventListener('pointermove', wake);
      el.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [area, wake, arm]);
  return { visible: awake || pinned, wake };
}

export interface DockProps {
  visible: boolean;
  player: EngineSnapshot;
  timeline: Timeline;
  speed: number;
  captions: boolean;
  generating: boolean;
  hasLesson: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onHover: (over: boolean) => void;
  onFocusWithin: (inside: boolean) => void;
  onWake: () => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onRestart: () => void;
  onSpeed: (speed: number) => void;
  /** What the voice is doing: the orb and waveform in the dock follow it. */
  voiceState: OrbState;
  /** A menu in the dock opened or closed (the dock stays up while one is open). */
  onMenu: (open: boolean) => void;
  onCaptions: () => void;
  onCancel: () => void;
  onStop: () => void;
  onSeek: (index: number) => void;
  onSend: (text: string) => void;
  onNew: (text: string) => void;
  onPttDown: () => void;
  onPttUp: () => void;
}

/** The floating player: a small pill (play, mic, type) while watching, the full controls on demand. */
export function PlayerDock(p: DockProps) {
  const t = useT();
  const reduce = useReducedMotion();
  const st = p.player.status;
  const playing = st === 'playing' || st === 'buffering';
  const full = p.visible;
  const btn = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--text)] hover:bg-white/10 disabled:opacity-30';
  const items = p.timeline.items.length;
  const current = p.player.track === 'main' ? p.player.pos.index : (p.player.mainPos?.index ?? 0);
  const fade = reduce ? { opacity: 0 } : { opacity: 0, y: 8 };

  const playBtn = (
    <button
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--text)] text-black transition hover:scale-105 disabled:opacity-30"
      onClick={p.onToggle}
      disabled={!p.hasLesson}
      aria-label={playing ? t('Pause (K)') : t('Play (K)')}
      title={playing ? t('Pause (K)') : t('Play (K)')}
    >
      {st === 'thinking' ? <Loader2 className="animate-spin" size={18} /> : playing ? <Pause size={18} /> : <Play size={18} className="ml-0.5" />}
    </button>
  );

  return (
    <>
      {/* thin progress line along the board's bottom edge while the controls are tucked away */}
      <AnimatePresence>
        {!full && items > 0 && (
          <motion.div key="line" className="pointer-events-none absolute inset-x-3 bottom-0 z-20 h-[3px] overflow-hidden rounded-full bg-white/10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="h-full bg-[image:var(--ai-grad)] shadow-[0_0_12px_var(--ai-1)] transition-[width] duration-500" style={{ width: `${Math.min(100, ((current + 1) / items) * 100)}%` }} />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex justify-center px-3">
        <motion.div
          layout={!reduce}
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          onPointerEnter={() => p.onHover(true)}
          onPointerLeave={() => p.onHover(false)}
          onFocus={(e) => {
            // typing, or moving through the controls with the keyboard; a mouse click on a button doesn't count
            const t = e.target as HTMLElement;
            p.onFocusWithin(t.tagName === 'INPUT' || t.matches(':focus-visible'));
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) p.onFocusWithin(false);
          }}
          className={`glass pointer-events-auto ${full ? 'w-full max-w-[760px] rounded-2xl p-2' : 'rounded-full p-1.5'}`}
          style={{ borderRadius: full ? 16 : 999 }}
        >
          <AnimatePresence initial={false}>
            {full && items > 0 && (
              <motion.div key="scrub" className="flex items-center gap-3 px-2 pb-1 pt-1" initial={fade} animate={{ opacity: 1, y: 0 }} exit={fade} transition={{ duration: 0.18 }}>
                <div className="min-w-0 flex-1">
                  <Scrubber timeline={p.timeline} player={p.player} onSeek={p.onSeek} />
                </div>
                <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted)]">
                  {Math.min(current + 1, items)}/{items}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <div className={`flex items-center ${full ? 'flex-wrap gap-1 sm:flex-nowrap' : 'gap-1.5'}`}>
            {full && (
              <button className={btn} onClick={p.onPrev} disabled={!p.hasLesson} aria-label={t('Previous step (J)')} title={t('Previous step (J)')}>
                <ChevronLeft size={20} />
              </button>
            )}
            {playBtn}
            {(p.voiceState === 'speaking' || p.voiceState === 'listening' || p.voiceState === 'thinking' || p.voiceState === 'buffering') && (
              <span className="flex shrink-0 items-center gap-2 px-1.5" title={p.voiceState === 'listening' ? t('Listening') : t('Speaking')}>
                <Orb state={p.voiceState} size={16} />
                <Waveform width={full ? 56 : 64} height={22} bars={full ? 12 : 14} />
              </span>
            )}
            {full && (
              <>
                <button className={btn} onClick={p.onNext} disabled={!p.hasLesson} aria-label={t('Next step (L)')} title={t('Next step (L)')}>
                  <ChevronRight size={20} />
                </button>
                <button className={btn} onClick={p.onRestart} disabled={!p.hasLesson} aria-label={t('Restart')} title={t('Restart from the beginning')}>
                  <RotateCcw size={15} />
                </button>
              </>
            )}

            <div className={full ? 'order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1' : ''}>
              <InputBar
                collapsed={!full}
                inputRef={p.inputRef}
                onExpand={() => {
                  p.onWake();
                  requestAnimationFrame(() => p.inputRef.current?.focus());
                }}
                onSend={p.onSend}
                onNew={p.onNew}
                canNew={p.hasLesson}
                onPttDown={p.onPttDown}
                onPttUp={p.onPttUp}
              />
            </div>

            {full && (
              <>
                <SpeedMenu speed={p.speed} onSpeed={p.onSpeed} onOpenChange={p.onMenu} />
                <button className={`${btn} ${p.captions ? '!text-[var(--accent)]' : ''}`} onClick={p.onCaptions} aria-label={t('Captions (C)')} title={t('Captions (C)')}>
                  <CaptionsIcon size={18} />
                </button>
                {p.generating && (
                  <button className={btn} onClick={p.onCancel} aria-label={t('Stop generating')} title={t('Stop generating the rest of this lesson')}>
                    <X size={16} />
                  </button>
                )}
                {(playing || st === 'paused' || st === 'resumePrompt') && (
                  <button className={btn} onClick={p.onStop} aria-label={t('Stop')} title={t('Stop')}>
                    <Square size={13} />
                  </button>
                )}
              </>
            )}
          </div>
        </motion.div>
      </div>
    </>
  );
}
