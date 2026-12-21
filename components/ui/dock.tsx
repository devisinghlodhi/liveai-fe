'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Captions as CaptionsIcon, Check, ChevronLeft, ChevronRight, Loader2, Pause, Play, RotateCcw, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import { lessonFraction } from '@/lib/player/progress';
import { AskField, KeyboardButton, MicButton, Scrubber, SeekBar, useAsk } from './controls';
import { Orb, type OrbState } from './orb';
import { Waveform } from './waveform';
import { useT } from '@/lib/i18n';

/** Playback speeds offered in the speed menu (the keyboard + / − steps by 0.25 within the same range). */
export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const fmtSpeed = (v: number) => `${Number.isInteger(v) ? v.toFixed(1) : v}×`;

/** The speed button: opens a small menu above it, like a video player's speed menu. */
export function SpeedMenu({ speed, onSpeed, onOpenChange, grid }: { /** two columns, for low screens */ grid?: boolean; speed: number; onSpeed: (v: number) => void; onOpenChange: (open: boolean) => void }) {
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
            className={`absolute bottom-full right-0 z-10 mb-2 rounded-xl glass !bg-[var(--panel-solid)] p-1 ${grid ? 'grid w-52 grid-cols-2' : 'w-36'} shadow-[0_12px_40px_rgba(0,0,0,0.5)]`}
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.97 }}
            transition={{ duration: 0.14 }}
          >
            <div className="col-span-full px-2.5 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-[var(--muted)]">{t('Playback speed')}</div>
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
 * unless `pinned`. The classroom uses it to hide the idle mouse pointer over the board.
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

/**
 * The dock opens only for the dock itself: while the pointer is over it (or focus is inside it, handled by the
 * caller), and closes a moment after the pointer leaves. A touch has no hover, so after a tap it stays a little
 * longer. `wake()` opens it for a few seconds on purpose (e.g. the `/` shortcut, before focus moves inside).
 */
export function useHoverReveal(leaveDelay = 600, touchDelay = 3000, wakeFor = 2500) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const over = useRef(false);
  const later = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (!over.current) setOpen(false);
    }, ms);
  }, []);
  const enter = useCallback(() => {
    over.current = true;
    if (timer.current) clearTimeout(timer.current);
    setOpen(true);
  }, []);
  const leave = useCallback(
    (pointerType: string) => {
      over.current = false;
      later(pointerType === 'touch' ? touchDelay : leaveDelay);
    },
    [later, leaveDelay, touchDelay],
  );
  const wake = useCallback(() => {
    setOpen(true);
    later(wakeFor);
  }, [later, wakeFor]);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return { open, enter, leave, wake, close };
}

export interface DockProps {
  /** Instead of opening the question box here (see TutorApp: a turned board can't be typed on). */
  onType?: () => void;
  /** A phone on its side: nothing but the board until it is tapped. */
  theater?: boolean;
  visible: boolean;
  player: EngineSnapshot;
  timeline: Timeline;
  speed: number;
  captions: boolean;
  generating: boolean;
  hasLesson: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** The pointer entered or left the dock (with its pointer type: a touch has no real hover). */
  onHover: (over: boolean, pointerType: string) => void;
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

/**
 * The thin progress line: time-based (see lib/player/progress.ts), moving every frame while the teacher speaks.
 * It never moves back on its own: when the estimate of what's left grows (the lesson is still being written),
 * it waits for playback to catch up. Only going back (seek, restart) moves it back.
 */
export function ProgressLine({ timeline, player }: { timeline: Timeline; player: EngineSnapshot }) {
  const bar = useRef<HTMLDivElement>(null);
  const shown = useRef(0);
  const lastIndex = useRef(-1);
  useEffect(() => {
    const pos = player.track === 'main' ? player.pos : (player.mainPos ?? { index: 0, chunk: -1 });
    const live = player.track === 'main' && player.status === 'playing';
    let raf = 0;
    const tick = () => {
      const f = player.finished ? 1 : lessonFraction(timeline, pos, player.caption, Date.now(), live);
      shown.current = pos.index < lastIndex.current ? f : Math.max(shown.current, f);
      lastIndex.current = pos.index;
      bar.current?.style.setProperty('--p', String(shown.current));
      if (live) raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [timeline, player]);
  return <div ref={bar} className="h-full origin-left bg-[image:var(--ai-grad)] shadow-[0_0_12px_var(--ai-1)] transition-transform duration-300 ease-out [transform:scaleX(var(--p,0))]" />;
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
  const area = useRef<HTMLDivElement>(null);
  const wide = useWide(area);
  const [askOpen, setAskOpen] = useState(false);
  const { onWake, inputRef, onType } = p;
  const ask = useAsk({
    onSend: p.onSend,
    onNew: p.onNew,
    onOpen: useCallback(() => {
      if (onType) return onType();
      setAskOpen(true);
      onWake();
      requestAnimationFrame(() => inputRef.current?.focus());
    }, [onWake, inputRef, onType]),
  });
  // the text row shows while asked for, while a draft waits in it, and while a spoken question is transcribed
  const showAsk = full && (askOpen || ask.listening || !!ask.text.trim());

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

  const navTools = (
    <>
      <button className={btn} onClick={p.onRestart} disabled={!p.hasLesson} aria-label={t('Restart')} title={t('Restart from the beginning')}>
        <RotateCcw size={15} />
      </button>
      <button className={btn} onClick={p.onPrev} disabled={!p.hasLesson} aria-label={t('Previous step (J)')} title={t('Previous step (J)')}>
        <ChevronLeft size={20} />
      </button>
      <button className={btn} onClick={p.onNext} disabled={!p.hasLesson} aria-label={t('Next step (L)')} title={t('Next step (L)')}>
        <ChevronRight size={20} />
      </button>
    </>
  );
  const setTools = (
    <>
      <SpeedMenu grid={p.theater} speed={p.speed} onSpeed={p.onSpeed} onOpenChange={p.onMenu} />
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
  );

  return (
    <>
      {/* thin progress line along the board's bottom edge while the controls are tucked away */}
      <AnimatePresence>
        {!full && items > 0 && (
          <motion.div key="line" className="pointer-events-none absolute inset-x-3 bottom-0 z-20 h-[3px] overflow-hidden rounded-full bg-white/10" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <ProgressLine timeline={p.timeline} player={p.player} />
          </motion.div>
        )}
      </AnimatePresence>

      <div ref={area} className={`pointer-events-none absolute inset-x-0 z-30 flex justify-center px-3 ${p.theater ? 'bottom-2' : 'bottom-3'}`}>
        <div
          data-dock
          inert={p.theater && !full}
          onPointerEnter={(e) => p.onHover(true, e.pointerType)}
          onPointerLeave={(e) => p.onHover(false, e.pointerType)}
          onFocus={(e) => {
            // typing, or moving through the controls with the keyboard; a mouse click on a button doesn't count
            const t = e.target as HTMLElement;
            p.onFocusWithin(t.tagName === 'INPUT' || t.matches(':focus-visible'));
          }}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) p.onFocusWithin(false);
          }}
          className={`glass flex max-w-full flex-col p-1.5 transition-[border-radius,opacity] duration-300 ${p.theater && !full ? 'pointer-events-none opacity-0' : 'pointer-events-auto'} ${full ? 'rounded-[22px]' : 'rounded-[28px]'}`}
        >
          {/* rows above the controls: they grow upwards, so the control row never moves */}
          <Row open={full && items > 0} reduce={!!reduce}>
            <div className="flex items-center gap-3 px-2 pb-1 pt-1">
              <div className="min-w-0 flex-1">
                {p.theater ? <SeekBar timeline={p.timeline} player={p.player} onSeek={p.onSeek} /> : <Scrubber timeline={p.timeline} player={p.player} onSeek={p.onSeek} />}
              </div>
              <span className="shrink-0 text-[11px] tabular-nums text-[var(--muted)]">
                {Math.min(current + 1, items)}/{items}
              </span>
            </div>
          </Row>
          {!wide && (
            <Row open={full} reduce={!!reduce}>
              <div className="flex items-center justify-center gap-1 pb-1">
                {navTools}
                <span className="mx-1 h-5 w-px bg-[var(--line)]" />
                {setTools}
              </div>
            </Row>
          )}
          {/* not inert while closed: `/` focuses its input, which opens it (its controls just leave the Tab order) */}
          <Row open={showAsk} reduce={!!reduce} focusable>
            <div className="pb-1.5">
              <AskField ask={ask} inputRef={inputRef} canNew={p.hasLesson} tabbable={showAsk} onClose={() => setAskOpen(false)} />
            </div>
          </Row>

          {/* left wing · fixed centre · right wing: the wings have equal widths, so the centre stays put */}
          <div className="flex items-center justify-center">
            {wide && (
              <Wing open={full} side="left" reduce={!!reduce}>
                {navTools}
              </Wing>
            )}
            <div className="flex shrink-0 items-center gap-1.5">
              {playBtn}
              <span className="flex shrink-0 items-center gap-2 px-1.5" title={p.voiceState === 'listening' ? t('Listening') : p.voiceState === 'speaking' ? t('Speaking') : undefined}>
                <Orb state={p.voiceState} size={16} />
                <Waveform width={64} height={22} bars={14} />
              </span>
              <MicButton ask={ask} onPttDown={p.onPttDown} onPttUp={p.onPttUp} />
              <KeyboardButton ask={ask} active={showAsk} />
            </div>
            {wide && (
              <Wing open={full} side="right" reduce={!!reduce}>
                {setTools}
              </Wing>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** Each wing is as wide as the widest it can be, on both sides alike, so the centre group never moves. */
const WING = 176;

/** Extra tools that slide out beside the centre group when the controls wake. */
/** Contents are clipped only while a part slides open or shut: the speed menu has to reach outside it. */
function useClip(open: boolean) {
  const [settled, setSettled] = useState(open);
  return { clip: open && settled ? '' : 'overflow-hidden', onAnimationStart: () => setSettled(false), onAnimationComplete: () => setSettled(true) };
}

function Wing({ open, side, reduce, children }: { open: boolean; side: 'left' | 'right'; reduce: boolean; children: ReactNode }) {
  const { clip, ...settle } = useClip(open);
  return (
    <motion.div
      {...settle}
      inert={!open}
      initial={false}
      animate={{ width: open ? WING : 0, opacity: open ? 1 : 0 }}
      transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 38 }}
      className={`flex shrink-0 items-center gap-1 ${clip} ${side === 'left' ? 'justify-end pr-2' : 'justify-start pl-2'}`}
    >
      {children}
    </motion.div>
  );
}

/** A row above the controls that opens upwards. It stays mounted, so its contents keep their state. */
function Row({ open, reduce, focusable, children }: { open: boolean; reduce: boolean; focusable?: boolean; children: ReactNode }) {
  const { clip, ...settle } = useClip(open);
  return (
    <motion.div
      {...settle}
      inert={!open && !focusable}
      initial={false}
      animate={{ height: open ? 'auto' : 0, opacity: open ? 1 : 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={clip}
    >
      {children}
    </motion.div>
  );
}

/** Whether there is room for the wings beside the centre group (in narrow places they become a row above). */
function useWide(area: RefObject<HTMLElement | null>) {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([e]) => setWide(e.contentRect.width >= 616));
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [area]);
  return wide;
}
