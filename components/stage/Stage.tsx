'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Slot } from '@liveai/protocol';
import { isFlow, type BoardKey, type BoardState, type SlotEntry, type TargetRef } from '@/lib/board';
import { boardWords, stripCuesForFallback } from './util';
import { StageContext, useStage, type StageCtx } from './context';
import { ASIDE_INNER, flowRects, slotRects, STAGE_H, STAGE_W, type Rect } from './layout';
import { FitBox } from './FitBox';
import { WriteOn } from './WriteOn';
import { registry, StepBoundary } from './registry';
import { RoughArrow, RoughShape } from './rough';
import { meterHub } from '@/lib/ui/meter';

export interface StageProps {
  board: BoardState;
  aside: { board: BoardState; reason: string } | null;
  theme: 'chalkboard' | 'whiteboard';
  speed: number;
  instant: boolean;
  buffering: boolean;
  narrationOf: (stepId: string) => string;
  onSuggest?: (text: string) => void;
  onPoint?: (stepId: string, target: string) => void;
  overlay?: ReactNode;
  /** The lesson's language: board words (Recap, Side note …) follow it. */
  language?: string;
  /** The teacher is speaking: the frame glows softly with the voice. */
  voice?: boolean;
  /** The teacher is preparing (thinking): a light sweeps over the board. */
  scanning?: boolean;
}

/** Width of the frame around the board, in screen pixels. */
const FRAME = 6;

/** Fixed 1600x900 virtual stage, scaled to fit (letterboxed). No relayout on resize. */
export function Stage(props: StageProps) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setScale(Math.max(0.1, Math.min((width - FRAME * 2) / STAGE_W, (height - FRAME * 2) / STAGE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const reduced = useReducedMotion() ?? false;
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!props.voice || reduced) return;
    return meterHub.subscribe(() => frame.current?.style.setProperty('--lvl', meterHub.level.toFixed(3)));
  }, [props.voice, reduced]);
  const ctx: StageCtx = { theme: props.theme, speed: props.speed, reducedMotion: reduced, instant: props.instant, focus: props.board.focus, onPoint: props.onPoint, words: boardWords(props.language) };

  return (
    <div ref={outer} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <div ref={frame} data-voice={props.voice ? 'on' : 'off'} className={`theme-${props.theme} board-frame relative shrink-0`} style={{ width: STAGE_W * scale + FRAME * 2, height: STAGE_H * scale + FRAME * 2 }}>
        <div className="board-surface absolute origin-top-left overflow-hidden" style={{ left: FRAME, top: FRAME, width: STAGE_W, height: STAGE_H, transform: `scale(${scale})`, borderRadius: 16 / scale }}>
          <StageContext.Provider value={ctx}>
            <Board {...props} />
            <AnimatePresence>
              {props.aside && (
                <AsidePanel key="aside" reason={props.aside.reason}>
                  <StageContext.Provider value={{ ...ctx, focus: props.aside.board.focus }}>
                    <BoardContent board={props.aside.board} area={ASIDE_INNER} narrationOf={props.narrationOf} hideTitle />
                  </StageContext.Provider>
                </AsidePanel>
              )}
            </AnimatePresence>
          </StageContext.Provider>
          {props.buffering && <BufferingShimmer />}
          {props.scanning && !reduced && <div className="board-scan" />}
          {props.overlay}
        </div>
      </div>
    </div>
  );
}

function Board(props: StageProps) {
  const { board } = props;
  const reduced = useReducedMotion();
  return (
    <motion.div className="absolute inset-0" animate={{ opacity: props.aside ? 0.45 : 1, filter: props.aside ? 'blur(1px)' : 'blur(0px)' }} transition={{ duration: 0.3 }}>
      {/* each scene fades in and out softly (seeking jumps without it) */}
      <AnimatePresence initial={false}>
        <motion.div
          key={board.sceneId ?? 'none'}
          className="absolute inset-0"
          initial={reduced || props.instant ? false : { opacity: 0, scale: 0.985, filter: 'blur(6px)' }}
          animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
          exit={reduced || props.instant ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 1.01, filter: 'blur(8px)' }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <BoardContent board={board} area={{ x: 0, y: 0, w: STAGE_W, h: STAGE_H }} narrationOf={props.narrationOf} />
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {board.agenda && !board.sceneId && <Agenda key="agenda" title={board.agenda.title} outline={board.agenda.outline} />}
      </AnimatePresence>
      <AnimatePresence>
        {board.recap && <Recap key="recap" summary={board.recap.summary} next={board.recap.next ?? []} onSuggest={props.onSuggest} />}
      </AnimatePresence>
      <AnimatePresence>
        {board.clears > 0 && (
          <motion.div
            key={`eraser-${board.clears}`}
            className="pointer-events-none absolute inset-y-0 w-[420px]"
            style={{ background: 'linear-gradient(90deg, transparent, var(--board) 30%, var(--board) 70%, transparent)' }}
            initial={{ left: -440, opacity: reduced ? 0 : 1 }}
            animate={{ left: STAGE_W + 20, opacity: reduced ? 0 : 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6, ease: 'easeInOut' }}
          />
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** Slots + scene title + annotation layer, inside one zoomable group. */
function BoardContent({ board, area, narrationOf, hideTitle }: { board: BoardState; area: Rect; narrationOf: (id: string) => string; hideTitle?: boolean }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const occupied = useMemo(() => new Set(Object.keys(board.slots).filter((k) => !/^f\d/.test(k)) as Slot[]), [board.slots]);
  const hasTitle = !!board.sceneTitle && !hideTitle;
  const rects = useMemo(() => {
    if (area.w !== STAGE_W) {
      // aside: a single column
      const r: Partial<Record<BoardKey, Rect>> = {};
      const keys = Object.keys(board.slots) as BoardKey[];
      const each = (area.h - 20 * (keys.length - 1)) / Math.max(1, keys.length);
      keys
        .sort((a, b) => board.order.indexOf(a) - board.order.indexOf(b))
        .forEach((k, i) => (r[k] = { x: 0, y: i * (each + 20), w: area.w, h: each }));
      return r;
    }
    if (isFlow(board.layout)) {
      // arrival order, so places stay put as the board builds up
      const keys = (Object.keys(board.slots) as BoardKey[]).sort((a, b) => board.slots[a]!.seq - board.slots[b]!.seq);
      return flowRects(
        keys.map((k) => ({ key: k, c: board.slots[k]!.c, props: board.slots[k]!.props })),
        hasTitle,
      ) as Partial<Record<BoardKey, Rect>>;
    }
    return slotRects(board.layout, occupied, hasTitle) as Partial<Record<BoardKey, Rect>>;
  }, [board.layout, board.slots, board.order, occupied, hasTitle, area]);

  const measure = useTargetRects(wrapper, board, area);
  // clicking a stage item moves the pointer there locally (no LLM call)
  const [clickPtr, setClickPtr] = useState<{ ref: TargetRef; n: number } | null>(null);
  const pointerRef = clickPtr && clickPtr.n === board.n ? clickPtr.ref : board.pointer;
  const onClick = (e: React.MouseEvent) => {
    const t = (e.target as HTMLElement).closest('[data-target]');
    const step = (e.target as HTMLElement).closest('[data-step]');
    if (!step) return;
    setClickPtr({ ref: { stepId: step.getAttribute('data-step')!, target: t?.getAttribute('data-target') ?? '' }, n: board.n });
  };
  const zoom = board.zoom ? measure(board.zoom) : null;
  const z = zoom ? Math.min(1.9, (area.w * 0.75) / Math.max(40, zoom.w), (area.h * 0.75) / Math.max(40, zoom.h)) : 1;
  const zx = zoom ? area.w / 2 - (zoom.x + zoom.w / 2) * z : 0;
  const zy = zoom ? area.h / 2 - (zoom.y + zoom.h / 2) * z : 0;
  const cards = board.layout === 'cards';

  return (
    <motion.div ref={wrapper} onClick={onClick} className="absolute left-0 top-0 origin-top-left" style={{ width: area.w, height: area.h, willChange: 'transform' }} animate={{ x: zx, y: zy, scale: z }} transition={{ duration: 0.6, ease: 'easeInOut' }}>
      {hasTitle && (
        <motion.div key={board.sceneId} className="absolute left-[70px] top-[30px] flex items-center gap-4" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5 }}>
          <motion.span className="h-[46px] w-[7px] rounded-full bg-[var(--hl)]" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.4, delay: 0.1 }} />
          <WriteOn text={board.sceneTitle!} className="font-chalk whitespace-nowrap leading-[1.15] text-[var(--ink)]" style={{ fontSize: titleSize(board.sceneTitle!) }} delay={0.25} />
        </motion.div>
      )}
      <AnimatePresence mode="popLayout">
        {(Object.entries(board.slots) as [BoardKey, SlotEntry][]).map(([slot, entry]) => {
          const r = rects[slot];
          if (!r) return null;
          const { View } = registry[entry.c] ?? registry.note;
          const dimmed = entry.dimmed.includes('*') || (board.focus && board.focus.stepId !== entry.stepId && Object.keys(board.slots).length > 1);
          return (
            <motion.div
              key={entry.stepId}
              data-step={entry.stepId}
              data-c={entry.c}
              className="absolute"
              style={{ left: r.x, top: r.y, width: r.w, height: r.h, willChange: 'opacity, transform' }}
              initial={cards ? { opacity: 0, x: 120 } : { opacity: 0, y: 18, filter: 'blur(6px)' }}
              animate={{ opacity: dimmed ? 0.55 : 1, x: 0, y: 0, filter: 'blur(0px)', left: r.x, top: r.y, width: r.w, height: r.h }}
              exit={cards ? { opacity: 0, x: -120 } : { opacity: 0, transition: { duration: 0.25 } }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1], left: { duration: 0.6, ease: [0.65, 0, 0.35, 1] }, top: { duration: 0.6, ease: [0.65, 0, 0.35, 1] }, width: { duration: 0.6, ease: [0.65, 0, 0.35, 1] }, height: { duration: 0.6, ease: [0.65, 0, 0.35, 1] } }}
            >
              <StepBoundary stepId={entry.stepId} box={r} fallbackText={stripCuesForFallback(narrationOf(entry.stepId))}>
                <FitBox box={r}>
                  <View entry={entry} box={r} />
                </FitBox>
              </StepBoundary>
            </motion.div>
          );
        })}
      </AnimatePresence>
      <Annotations board={board} pointerRef={pointerRef} measure={measure} area={area} />
    </motion.div>
  );
}

/* ---------------------------------------------------------- annotations */

type Measure = (ref: TargetRef) => Rect | null;

/** Measures [data-target] elements in board (unzoomed) coordinates, re-measuring as layouts settle. */
function useTargetRects(wrapper: React.RefObject<HTMLDivElement | null>, board: BoardState, area: Rect): Measure {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const timers = [40, 200, 650, 1300].map((ms) => setTimeout(() => setTick((t) => t + 1), ms));
    return () => timers.forEach(clearTimeout);
  }, [board.n, board.slots]);
  return useMemo(() => {
    void tick;
    return (ref: TargetRef) => {
      const root = wrapper.current;
      if (!root) return null;
      const step = root.querySelector<HTMLElement>(`[data-step="${CSS.escape(ref.stepId)}"]`);
      if (!step) return null;
      const el = ref.target ? (step.querySelector(`[data-target="${CSS.escape(ref.target)}"]`) ?? (step.querySelector('iframe') ? step : null)) : step;
      if (!el) return null;
      const wr = root.getBoundingClientRect();
      const k = wr.width / area.w;
      // the whole item: hug what is drawn (a note card, a picture), not the empty slot around it
      const r = el === step ? drawnBounds(step) : el.getBoundingClientRect();
      if (!r.width && !r.height) return null;
      return { x: (r.left - wr.left) / k, y: (r.top - wr.top) / k, w: r.width / k, h: r.height / k };
    };
  }, [tick, wrapper, area.w]);
}

function Annotations({ board, pointerRef, measure, area }: { board: BoardState; pointerRef: TargetRef | null; measure: Measure; area: Rect }) {
  const pointer = pointerRef ? measure(pointerRef) : null;
  return (
    <>
      <svg className="pointer-events-none absolute inset-0 overflow-visible" width={area.w} height={area.h}>
        {board.annotations.map((a) => {
          const r = measure(a);
          if (!r) return null;
          return a.kind === 'circle' ? (
            <RoughShape key={`${a.kind}-${a.n}`} shape={{ kind: 'ellipse', cx: r.x + r.w / 2, cy: r.y + r.h / 2, w: r.w + 46, h: r.h + 40 }} seed={`c${a.n}`} stroke="var(--hl)" strokeWidth={3.2} roughness={1.8} duration={0.55} />
          ) : (
            <RoughShape key={`${a.kind}-${a.n}`} shape={{ kind: 'line', x1: r.x - 4, y1: r.y + r.h + 6, x2: r.x + r.w + 4, y2: r.y + r.h + 4 }} seed={`u${a.n}`} stroke="var(--hl)" strokeWidth={3.5} duration={0.45} />
          );
        })}
        {board.arrows.map((a) => {
          const f = measure({ stepId: a.stepId, target: a.from });
          const t = measure({ stepId: a.stepId, target: a.to });
          if (!f || !t) return null;
          const [p1, p2] = edgePoints(f, t);
          return <RoughArrow key={`arr-${a.n}`} points={[p1, p2]} seed={`a${a.n}`} stroke="var(--hl)" duration={0.6} strokeWidth={2.8} />;
        })}
      </svg>
      <AnimatePresence>
        {pointer && pointerRef && <Pen at={pointer} target={`${pointerRef.stepId}/${pointerRef.target}`} />}
      </AnimatePresence>
    </>
  );
}

/** Points where the line between two boxes' centres leaves each box. */
function edgePoints(a: Rect, b: Rect): [[number, number], [number, number]] {
  const ca: [number, number] = [a.x + a.w / 2, a.y + a.h / 2];
  const cb: [number, number] = [b.x + b.w / 2, b.y + b.h / 2];
  const clip = (c: [number, number], r: Rect, toward: [number, number]): [number, number] => {
    const dx = toward[0] - c[0];
    const dy = toward[1] - c[1];
    const tx = dx ? r.w / 2 / Math.abs(dx) : Infinity;
    const ty = dy ? r.h / 2 / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty, 1) + 0.04;
    return [c[0] + dx * t, c[1] + dy * t];
  };
  return [clip(ca, a, cb), clip(cb, b, ca)];
}

/* ------------------------------------------------------------- overlays */

function Agenda({ title, outline }: { title: string; outline: string[] }) {
  const { words } = useStage();
  return (
    <motion.div className="absolute inset-0 flex flex-col items-center justify-center gap-10 text-[var(--ink)]" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.5 }}>
      <div className="flex flex-col items-center gap-3">
        <span className="font-hand rounded-full px-5 py-1 text-[22px] tracking-wide text-[var(--hl)]" style={{ background: 'color-mix(in srgb, var(--hl) 16%, transparent)' }}>
          {words.plan}
        </span>
        <div className="font-chalk max-w-[1300px] text-center text-[92px] leading-[1.05]">{title}</div>
        <svg width="360" height="20" className="overflow-visible">
          <RoughShape shape={{ kind: 'curve', points: [[0, 10], [120, 15], [240, 6], [360, 11]] }} seed={`agenda-${title}`} stroke="var(--hl)" strokeWidth={3.5} delay={0.3} duration={0.6} />
        </svg>
      </div>
      <ol className="grid w-[1200px] gap-4" style={{ gridTemplateColumns: `repeat(${outline.length > 4 ? 2 : 1}, minmax(0, 1fr))` }}>
        {outline.map((o, i) => (
          <motion.li
            key={i}
            className="board-card font-hand flex items-center gap-5 px-6 py-4 text-[32px]"
            style={{ ['--tone' as string]: `var(--c${(i % 5) + 1})` }}
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.5 + i * 0.2, duration: 0.4 }}
          >
            <span className="font-chalk flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full text-[30px] text-[var(--badge-ink)]" style={{ background: `var(--c${(i % 5) + 1})` }}>
              {i + 1}
            </span>
            <span className="line-clamp-2">{o}</span>
          </motion.li>
        ))}
      </ol>
    </motion.div>
  );
}

function Recap({ summary, next, onSuggest }: { summary: string[]; next: string[]; onSuggest?: (t: string) => void }) {
  const { words } = useStage();
  return (
    <motion.div className="absolute inset-0 flex items-center justify-center backdrop-blur-[3px]" style={{ background: 'color-mix(in srgb, var(--board) 82%, transparent)' }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="board-card w-[1150px] p-12 text-[var(--ink)]" style={{ ['--tone' as string]: 'var(--c3)' }} initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ duration: 0.5 }}>
        <div className="mb-8 flex items-center gap-4">
          <motion.span className="flex h-[64px] w-[64px] items-center justify-center rounded-full text-[34px] text-[var(--badge-ink)]" style={{ background: 'var(--c3)' }} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 12, delay: 0.2 }}>
            ★
          </motion.span>
          <div className="font-chalk text-[68px] leading-none">{words.recap}</div>
        </div>
        <ul className="font-hand flex flex-col gap-5 text-[34px]">
          {summary.map((s, i) => (
            <motion.li key={i} className="flex items-start gap-4" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + i * 0.3 }}>
              <span className="mt-1 flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-full text-[22px] text-[var(--badge-ink)]" style={{ background: 'var(--c3)' }}>
                ✓
              </span>
              {s}
            </motion.li>
          ))}
        </ul>
        {next.length > 0 && (
          <div className="mt-10 border-t border-[var(--card-edge)] pt-6">
            <div className="font-hand mb-4 text-[26px] text-[var(--ink-soft)]">{words.goDeeper} →</div>
            <div className="flex flex-wrap gap-3">
              {next.map((n, i) => (
                <motion.button
                  key={n}
                  onClick={() => onSuggest?.(n)}
                  className="font-hand rounded-full px-6 py-2 text-[24px] text-[var(--ink)] transition hover:scale-[1.04]"
                  style={{ background: 'color-mix(in srgb, var(--c1) 22%, transparent)', boxShadow: '0 0 0 2px var(--c1)' }}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.6 + summary.length * 0.3 + i * 0.12 }}
                >
                  {n}
                </motion.button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

function AsidePanel({ reason, children }: { reason: string; children: ReactNode }) {
  const { words } = useStage();
  return (
    <motion.div
      className="absolute bottom-[30px] right-[30px] top-[30px] w-[620px] overflow-hidden rounded-[24px] p-7"
      style={{
        background: 'linear-gradient(170deg, color-mix(in srgb, var(--board) 88%, var(--hl) 12%), color-mix(in srgb, var(--board) 94%, black))',
        boxShadow: '0 30px 60px -20px rgba(0,0,0,0.6), 0 0 0 2px color-mix(in srgb, var(--hl) 70%, transparent)',
      }}
      initial={{ x: 680, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 680, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 140, damping: 20 }}
    >
      <div className="mb-4 flex items-center gap-3">
        <span className="font-chalk rounded-full px-4 py-1 text-[30px] leading-tight text-black" style={{ background: 'var(--hl)' }}>
          {words.sideNote}
        </span>
        {reason && <span className="font-hand min-w-0 truncate text-[22px] text-[var(--ink-soft)]">{reason}</span>}
      </div>
      <div className="relative" style={{ height: ASIDE_INNER.h, width: ASIDE_INNER.w }}>
        {children}
      </div>
    </motion.div>
  );
}

function BufferingShimmer() {
  const { words } = useStage();
  return (
    <div className="pointer-events-none absolute bottom-[190px] left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black/45 px-6 py-3 text-[22px] text-white/90 backdrop-blur">
      <span className="flex gap-1.5">
        {[0, 1, 2].map((i) => (
          <motion.span key={i} className="h-2.5 w-2.5 rounded-full bg-[var(--hl)]" animate={{ y: [0, -6, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />
        ))}
      </span>
      <span className="font-hand">{words.drawing}</span>
    </div>
  );
}

/**
 * The teacher's pen: it glides to whatever is being talked about and taps it (a small ripple) when it lands,
 * the way a teacher points at the board, resting where it does not cover the words.
 */
function Pen({ at, target }: { at: Rect; target: string }) {
  const { instant, reducedMotion } = useStage();
  // a row (a line of code, a bullet) is pointed at from its right end, anything else just off its centre
  const row = at.w > at.h * 4;
  const x = row ? at.x + at.w - 14 : at.x + Math.min(at.w - 8, at.w / 2 + 24);
  const y = row ? at.y + at.h / 2 : at.y + Math.min(at.h - 4, at.h / 2 + 14);
  const still = instant || reducedMotion;
  return (
    <>
      <motion.div
        key="pen"
        className="pointer-events-none absolute left-0 top-0"
        initial={{ opacity: 0, x, y: y + 24 }}
        animate={{ opacity: 1, x, y }}
        exit={{ opacity: 0 }}
        transition={still ? { duration: 0 } : { type: 'spring', stiffness: 140, damping: 20, mass: 0.9 }}
        aria-hidden
      >
        {/* the tip is the element's origin */}
        <svg width="74" height="74" viewBox="0 0 74 74" className="absolute -left-[3px] -top-[3px] overflow-visible drop-shadow-[0_6px_10px_rgba(0,0,0,0.45)]">
          <g transform="rotate(-35 4 4)">
            <path d="M4 4 L14 -2 L14 10 Z" fill="var(--ink)" />
            <rect x="14" y="-3" width="46" height="14" rx="4" fill="var(--hl)" />
            <rect x="14" y="-3" width="9" height="14" fill="color-mix(in srgb, var(--hl) 70%, black)" />
            <rect x="52" y="-3" width="8" height="14" rx="3" fill="color-mix(in srgb, var(--ink) 80%, transparent)" />
          </g>
        </svg>
      </motion.div>
      {!still && (
        <motion.span
          key={`tap-${target}`}
          className="pointer-events-none absolute rounded-full border-2 border-[var(--hl)]"
          style={{ left: x - 18, top: y - 18, width: 36, height: 36 }}
          initial={{ opacity: 0.9, scale: 0.3 }}
          animate={{ opacity: 0, scale: 1.6 }}
          transition={{ duration: 0.7, delay: 0.35, ease: 'easeOut' }}
          aria-hidden
        />
      )}
    </>
  );
}

/** The union of what is actually drawn inside a board item (wrappers as big as the slot are skipped). */
function drawnBounds(step: HTMLElement): DOMRect {
  const box = step.getBoundingClientRect();
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const node of step.querySelectorAll<Element>('*')) {
    if (node.closest('svg') && node.tagName.toLowerCase() !== 'svg') continue;
    const r = node.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    if (r.width >= box.width - 4 && r.height >= box.height - 4) continue; // a slot-sized wrapper
    x0 = Math.min(x0, r.left);
    y0 = Math.min(y0, r.top);
    x1 = Math.max(x1, r.right);
    y1 = Math.max(y1, r.bottom);
  }
  return x1 > x0 ? new DOMRect(x0, y0, x1 - x0, y1 - y0) : box;
}

/** The scene title stays on one line inside the board: long titles get a smaller (never tiny) hand. */
function titleSize(title: string): number {
  return Math.round(Math.max(36, Math.min(56, 2700 / Math.max(1, title.length))));
}
