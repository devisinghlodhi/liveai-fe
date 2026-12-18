'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Slot } from '@liveai/protocol';
import type { BoardState, SlotEntry, TargetRef } from '@/lib/board';
import { stripCuesForFallback } from './util';
import { StageContext, type StageCtx } from './context';
import { ASIDE_INNER, slotRects, STAGE_H, STAGE_W, type Rect } from './layout';
import { registry, StepBoundary } from './registry';
import { RoughArrow, RoughShape } from './rough';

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
}

/** Fixed 1600x900 virtual stage, scaled to fit (letterboxed). No relayout on resize. */
export function Stage(props: StageProps) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.5);
  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setScale(Math.max(0.1, Math.min(width / STAGE_W, height / STAGE_H)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const reduced = useReducedMotion() ?? false;
  const ctx: StageCtx = { theme: props.theme, speed: props.speed, reducedMotion: reduced, instant: props.instant, focus: props.board.focus, onPoint: props.onPoint };

  return (
    <div ref={outer} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      <div className={`theme-${props.theme} relative shrink-0`} style={{ width: STAGE_W * scale, height: STAGE_H * scale }}>
        <div className="board-surface absolute left-0 top-0 origin-top-left overflow-hidden rounded-[18px]" style={{ width: STAGE_W, height: STAGE_H, transform: `scale(${scale})` }}>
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
      <BoardContent board={board} area={{ x: 0, y: 0, w: STAGE_W, h: STAGE_H }} narrationOf={props.narrationOf} />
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
  const occupied = useMemo(() => new Set(Object.keys(board.slots) as Slot[]), [board.slots]);
  const hasTitle = !!board.sceneTitle && !hideTitle;
  const rects = useMemo(() => {
    if (area.w !== STAGE_W) {
      // aside: a single column
      const r: Partial<Record<Slot, Rect>> = {};
      const keys = Object.keys(board.slots) as Slot[];
      const each = (area.h - 20 * (keys.length - 1)) / Math.max(1, keys.length);
      keys
        .sort((a, b) => board.order.indexOf(a) - board.order.indexOf(b))
        .forEach((k, i) => (r[k] = { x: 0, y: i * (each + 20), w: area.w, h: each }));
      return r;
    }
    return slotRects(board.layout, occupied, hasTitle);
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
        <motion.div key={board.sceneId} className="font-chalk absolute left-[70px] top-[34px] text-[56px] leading-none text-[var(--ink)]" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 0.95, x: 0 }} transition={{ duration: 0.5 }}>
          {board.sceneTitle}
        </motion.div>
      )}
      <AnimatePresence mode="popLayout">
        {(Object.entries(board.slots) as [Slot, SlotEntry][]).map(([slot, entry]) => {
          const r = rects[slot];
          if (!r) return null;
          const { View } = registry[entry.c] ?? registry.note;
          const dimmed = entry.dimmed.includes('*') || (board.focus && board.focus.stepId !== entry.stepId && Object.keys(board.slots).length > 1);
          return (
            <motion.div
              key={entry.stepId}
              data-step={entry.stepId}
              className="absolute"
              style={{ left: r.x, top: r.y, width: r.w, height: r.h, willChange: 'opacity, transform' }}
              initial={cards ? { opacity: 0, x: 120 } : { opacity: 0 }}
              animate={{ opacity: dimmed ? 0.55 : 1, x: 0, left: r.x, top: r.y, width: r.w, height: r.h }}
              exit={cards ? { opacity: 0, x: -120 } : { opacity: 0, transition: { duration: 0.25 } }}
              transition={{ duration: 0.4 }}
            >
              <StepBoundary stepId={entry.stepId} box={r} fallbackText={stripCuesForFallback(narrationOf(entry.stepId))}>
                <View entry={entry} box={r} />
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
      const r = el.getBoundingClientRect();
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
        {pointer && (
          <motion.div
            key="pointer"
            className="pointer-events-none absolute h-5 w-5 rounded-full"
            style={{ background: 'var(--hl)', boxShadow: '0 0 18px 6px color-mix(in srgb, var(--hl) 55%, transparent)' }}
            initial={{ opacity: 0, left: pointer.x + pointer.w / 2 - 10, top: pointer.y + pointer.h / 2 - 10 }}
            animate={{ opacity: 0.9, left: pointer.x + Math.min(pointer.w - 10, pointer.w / 2 + 30), top: pointer.y + Math.min(pointer.h - 6, pointer.h / 2 + 18) }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 120, damping: 18 }}
          />
        )}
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
  return (
    <motion.div className="absolute inset-0 flex flex-col items-center justify-center gap-8 text-[var(--ink)]" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }} transition={{ duration: 0.5 }}>
      <div className="font-chalk text-[96px] leading-none">{title}</div>
      <ol className="font-hand flex flex-col gap-3 text-[34px] text-[var(--ink-soft)]">
        {outline.map((o, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.4 + i * 0.25 }}>
            <span className="mr-3 text-[var(--hl)]">{i + 1}.</span>
            {o}
          </motion.li>
        ))}
      </ol>
    </motion.div>
  );
}

function Recap({ summary, next, onSuggest }: { summary: string[]; next: string[]; onSuggest?: (t: string) => void }) {
  return (
    <motion.div className="absolute inset-0 flex items-center justify-center bg-[var(--board)]/80 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div className="w-[1100px] rounded-2xl border-2 border-dashed border-[var(--card-edge)] p-12 text-[var(--ink)]" initial={{ y: 30, scale: 0.97 }} animate={{ y: 0, scale: 1 }} transition={{ duration: 0.5 }}>
        <div className="font-chalk mb-6 text-[64px] leading-none text-[var(--hl)]">Recap</div>
        <ul className="font-hand flex flex-col gap-4 text-[34px]">
          {summary.map((s, i) => (
            <motion.li key={i} className="flex gap-4" initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3 + i * 0.3 }}>
              <span className="text-[var(--c3)]">✓</span>
              {s}
            </motion.li>
          ))}
        </ul>
        {next.length > 0 && (
          <div className="mt-10">
            <div className="font-hand mb-3 text-[26px] text-[var(--ink-soft)]">Go deeper:</div>
            <div className="flex flex-wrap gap-3">
              {next.map((n) => (
                <button key={n} onClick={() => onSuggest?.(n)} className="font-hand rounded-full border-2 border-[var(--c1)] px-5 py-2 text-[24px] text-[var(--c1)] transition hover:bg-[var(--c1)] hover:text-[var(--board)]">
                  {n}
                </button>
              ))}
            </div>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

function AsidePanel({ reason, children }: { reason: string; children: ReactNode }) {
  return (
    <motion.div
      className="absolute right-[30px] top-[30px] bottom-[30px] w-[620px] overflow-hidden rounded-2xl border-2 border-[var(--hl)] p-7 shadow-2xl"
      style={{ background: 'color-mix(in srgb, var(--board) 92%, black)' }}
      initial={{ x: 680, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 680, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 140, damping: 20 }}
    >
      <div className="font-chalk mb-4 flex items-center gap-3 text-[40px] leading-none text-[var(--hl)]">
        <span>Side note</span>
        {reason && <span className="font-hand truncate text-[22px] text-[var(--ink-soft)]">· {reason}</span>}
      </div>
      <div className="relative" style={{ height: ASIDE_INNER.h, width: ASIDE_INNER.w }}>
        {children}
      </div>
    </motion.div>
  );
}

function BufferingShimmer() {
  return (
    <div className="pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full bg-black/40 px-6 py-3 text-[22px] text-white/90">
      <span className="font-hand">The teacher is drawing</span>
      <span className="shimmer h-2 w-24 rounded-full bg-white/10" />
    </div>
  );
}
