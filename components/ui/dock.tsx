'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Captions as CaptionsIcon, ChevronLeft, ChevronRight, Loader2, Pause, Play, RotateCcw, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import { InputBar, Scrubber } from './controls';

/** Speeds the single speed button steps through. */
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];
export const nextSpeed = (s: number) => SPEEDS.find((x) => x > s + 0.01) ?? SPEEDS[0];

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
      aria-label={playing ? 'Pause (K)' : 'Play (K)'}
      title={playing ? 'Pause (K)' : 'Play (K)'}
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
            <div className="h-full bg-[var(--accent)] transition-[width] duration-500" style={{ width: `${Math.min(100, ((current + 1) / items) * 100)}%` }} />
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
          className={`pointer-events-auto border border-white/10 bg-[color-mix(in_srgb,var(--panel)_82%,transparent)] shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl ${full ? 'w-full max-w-[760px] rounded-2xl p-2' : 'rounded-full p-1.5'}`}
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
              <button className={btn} onClick={p.onPrev} disabled={!p.hasLesson} aria-label="Previous step (J)" title="Previous step (J)">
                <ChevronLeft size={20} />
              </button>
            )}
            {playBtn}
            {full && (
              <>
                <button className={btn} onClick={p.onNext} disabled={!p.hasLesson} aria-label="Next step (L)" title="Next step (L)">
                  <ChevronRight size={20} />
                </button>
                <button className={btn} onClick={p.onRestart} disabled={!p.hasLesson} aria-label="Restart" title="Restart from the beginning">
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
                <button className="h-9 shrink-0 rounded-full px-2.5 text-sm font-medium tabular-nums text-[var(--text)] hover:bg-white/10" onClick={() => p.onSpeed(nextSpeed(p.speed))} title="Speed (+ / − keys)" aria-label={`Speed ${p.speed}×, click to change`}>
                  {Number.isInteger(p.speed) ? p.speed.toFixed(1) : p.speed}×
                </button>
                <button className={`${btn} ${p.captions ? '!text-[var(--accent)]' : ''}`} onClick={p.onCaptions} aria-label="Captions (C)" title="Captions (C)">
                  <CaptionsIcon size={18} />
                </button>
                {p.generating && (
                  <button className={btn} onClick={p.onCancel} aria-label="Stop generating" title="Stop generating the rest of this lesson">
                    <X size={16} />
                  </button>
                )}
                {(playing || st === 'paused' || st === 'resumePrompt') && (
                  <button className={btn} onClick={p.onStop} aria-label="Stop" title="Stop">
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
