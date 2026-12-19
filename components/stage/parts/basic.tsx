'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { DynamicIcon, type IconName } from 'lucide-react/dynamic';
import { Lightbulb, Info, TriangleAlert, Sparkles } from 'lucide-react';
import { fitFont } from '../layout';
import { RoughShape, roundedRect } from '../rough';
import { isDrawn, useFocusOpacity, useStage, useTiming, type ComponentViewProps } from '../context';

/**
 * Long text: shrink to a minimum size, then clamp with the full text as a tooltip. Clamping clips at the box, so
 * lines are "normal" height: the font's own ascent and descent, which holds everything it draws (Devanagari
 * matras, tall handwritten strokes), whatever the script.
 */
function Clamp({ text, lines, className, style }: { text: string; lines: number; className?: string; style?: React.CSSProperties }) {
  return (
    <span title={text} className={className} style={{ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', lineHeight: 'normal', ...style }}>
      {text}
    </span>
  );
}

export function TitleView({ entry, box }: ComponentViewProps) {
  const { text, subtitle } = entry.props as { text: string; subtitle?: string };
  const t = useTiming();
  const fs = fitFont(text.length, { w: box.w, h: box.h * 0.55 }, { min: 36, max: 92, lineHeight: 1.1 });
  return (
    <div className="flex h-full w-full flex-col items-center justify-center text-center" data-target={entry.stepId}>
      <motion.div
        className="font-chalk leading-[1.05] text-[var(--ink)]"
        style={{ fontSize: fs }}
        initial={t.instant ? false : { clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: t.dur(0.9), ease: 'easeOut' }}
      >
        <Clamp text={text} lines={2} />
      </motion.div>
      <svg width={Math.min(box.w * 0.6, text.length * fs * 0.45)} height="22" className="mt-1 overflow-visible">
        <RoughShape shape={{ kind: 'curve', points: [[0, 10], [box.w * 0.15, 14], [box.w * 0.3, 8], [Math.min(box.w * 0.6, text.length * fs * 0.45), 12]] }} seed={`${entry.stepId}-ul`} stroke="var(--hl)" draw={t.draw} delay={t.dur(0.7)} duration={t.dur(0.5)} strokeWidth={3} />
      </svg>
      {subtitle && (
        <motion.div className="font-hand mt-3 text-[var(--ink-soft)]" style={{ fontSize: Math.max(22, fs * 0.38) }} initial={t.instant ? false : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: t.dur(0.9), duration: t.dur(0.5) }}>
          <Clamp text={subtitle} lines={2} />
        </motion.div>
      )}
    </div>
  );
}

export function BulletsView({ entry, box }: ComponentViewProps) {
  const items = entry.props.items as { id: string; text: string }[];
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const chars = items.reduce((a, i) => a + i.text.length + 12, 0);
  const fs = fitFont(chars, box, { min: 20, max: 44 });
  return (
    <ul className="flex h-full w-full flex-col justify-center gap-[0.6em] px-6" style={{ fontSize: fs }}>
      <AnimatePresence>
        {items.map((it, i) =>
          isDrawn(entry, it.id) ? (
            <motion.li
              key={it.id}
              data-target={it.id}
              className="font-hand flex items-start gap-4 text-[var(--ink)]"
              initial={t.instant ? false : { opacity: 0, y: 18 }}
              animate={{ opacity: op(it.id), y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: t.dur(0.45) }}
            >
              <svg width="28" height="28" className="mt-[0.25em] shrink-0 overflow-visible">
                <RoughShape shape={{ kind: 'ellipse', cx: 14, cy: 14, w: 16, h: 16 }} seed={`${entry.stepId}-${it.id}`} stroke={`var(--c${(i % 5) + 1})`} fill={`var(--c${(i % 5) + 1})`} fillStyle="solid" draw={t.draw} duration={t.dur(0.3)} />
              </svg>
              <Clamp text={it.text} lines={3} />
            </motion.li>
          ) : (
            <li key={it.id} aria-hidden className="invisible font-hand flex gap-4">
              <span className="w-7" />
              <Clamp text={it.text} lines={3} />
            </li>
          ),
        )}
      </AnimatePresence>
    </ul>
  );
}

export function AnalogyView({ entry, box }: ComponentViewProps) {
  const { concept, like, because } = entry.props as { concept: string; like: string; because: string };
  const t = useTiming();
  const { words } = useStage();
  const raw = because.replace(/^(because|क्योंकि)\s+/i, '');
  // "because You look…" reads oddly: lower-case the first letter of English text
  const why = /^[A-Z][a-z]/.test(raw) ? raw[0].toLowerCase() + raw.slice(1) : raw;
  const fs = fitFont(concept.length + like.length + why.length + 30, { w: box.w - 300, h: Math.min(box.h, 420) - 80 }, { min: 26, max: 40 });
  // size the card to its content (measured, so a long "because" never hangs out of it) instead of the whole slot
  const textRef = useRef<HTMLDivElement>(null);
  const [textH, setTextH] = useState(fs * 5.6);
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    // board pixels: offsetHeight ignores the stage's scale. The observer also reports once when it starts.
    const ro = new ResizeObserver(() => setTextH(el.offsetHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cardH = Math.min(box.h, Math.max(240, textH + 76));
  const bulb = Math.min(110, cardH * 0.36);
  return (
    <div className="flex h-full w-full items-center justify-center" data-target={entry.stepId}>
    <div className="relative flex w-full items-center" style={{ height: cardH }}>
      <motion.div
        className="board-card absolute inset-2"
        style={{ ['--tone' as string]: 'var(--hl)' }}
        initial={t.instant ? false : { opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: t.dur(0.5) }}
      />
      <svg className="absolute inset-0 overflow-visible" width={box.w} height={cardH}>
        <RoughShape shape={{ kind: 'path', d: roundedRect(8, 8, box.w - 16, cardH - 16, 22) }} seed={`${entry.stepId}-box`} stroke="var(--hl)" draw={t.draw} duration={t.dur(0.8)} roughness={0.7} />
      </svg>
      <div className="relative flex w-full items-center gap-8 px-10">
        <motion.div
          className="flex shrink-0 items-center justify-center rounded-full"
          style={{ width: bulb * 1.5, height: bulb * 1.5, background: 'radial-gradient(circle, color-mix(in srgb, var(--hl) 38%, transparent), transparent 70%)' }}
          initial={t.instant ? false : { scale: 0.4, opacity: 0, rotate: -20 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 160, damping: 12, delay: t.dur(0.3) }}
        >
          <Lightbulb className="text-[var(--hl)]" size={bulb} strokeWidth={1.5} />
        </motion.div>
        <div ref={textRef} className="font-hand min-w-0 flex-1 text-[var(--ink)]" style={{ fontSize: fs }}>
          <motion.div className="flex flex-wrap items-center gap-x-3 gap-y-2" initial={t.instant ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: t.dur(0.45), duration: t.dur(0.4) }}>
            <span className="text-[var(--ink-soft)]" style={{ fontSize: Math.max(22, fs * 0.75) }}>
              {words.thinkOf}
            </span>
            <span className="rounded-xl px-3 py-0.5 font-bold" style={{ background: 'color-mix(in srgb, var(--ink) 12%, transparent)' }}>
              {concept}
            </span>
            <span className="text-[var(--ink-soft)]" style={{ fontSize: Math.max(22, fs * 0.75) }}>
              {words.isLike}
            </span>
          </motion.div>
          <motion.div
            className="mt-2 font-bold text-[var(--hl)]"
            style={{ fontSize: fs * 1.25 }}
            initial={t.instant ? false : { opacity: 0, x: -14 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: t.dur(0.8), duration: t.dur(0.45) }}
          >
            <Clamp text={like} lines={3} />
          </motion.div>
          <motion.div className="mt-3 text-[var(--ink-soft)]" style={{ fontSize: Math.max(22, fs * 0.8) }} initial={t.instant ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: t.dur(1.15), duration: t.dur(0.5) }}>
            <Clamp text={`${words.because} ${why}`} lines={5} />
          </motion.div>
        </div>
      </div>
    </div>
    </div>
  );
}

const TONES = {
  info: { bg: 'var(--note-info)', Icon: Info },
  tip: { bg: 'var(--note-tip)', Icon: Sparkles },
  warn: { bg: 'var(--note-warn)', Icon: TriangleAlert },
} as const;

export function NoteView({ entry, box }: ComponentViewProps) {
  const { text, tone = 'info' } = entry.props as { text: string; tone?: keyof typeof TONES };
  const t = useTiming();
  const { bg, Icon } = TONES[tone] ?? TONES.info;
  const w = Math.min(box.w, Math.max(420, Math.min(900, text.length * 16)));
  const h = Math.min(box.h, 360);
  const fs = fitFont(text.length, { w: w - 90, h: h - 50 }, { min: 20, max: 40 });
  return (
    <div className="flex h-full w-full items-center justify-center">
      <motion.div
        data-target={entry.stepId}
        className="font-hand relative flex items-center gap-4 px-8 py-6 shadow-[0_10px_25px_rgba(0,0,0,0.35)]"
        style={{ background: bg, color: 'var(--note-ink)', width: w, maxHeight: h, fontSize: fs }}
        initial={t.instant ? false : { opacity: 0, rotate: -6, scale: 0.85, y: 20 }}
        animate={{ opacity: 1, rotate: -1.5, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 180, damping: 16, duration: t.dur(0.5) }}
      >
        <div className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 rotate-2 bg-white/50" />
        <Icon className="shrink-0 opacity-70" size={fs * 1.2} />
        <Clamp text={text} lines={6} />
      </motion.div>
    </div>
  );
}

export function IconView({ entry, box }: ComponentViewProps) {
  const { name, label } = entry.props as { name: string; label: string };
  const t = useTiming();
  const size = Math.min(box.w, box.h) * 0.45;
  return (
    <motion.div className="flex h-full w-full flex-col items-center justify-center gap-4" data-target={entry.stepId} initial={t.instant ? false : { opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: t.dur(0.5) }}>
      <DynamicIcon name={name as IconName} size={size} strokeWidth={1.4} className="text-[var(--ink)]" fallback={() => <Sparkles size={size} strokeWidth={1.4} className="text-[var(--ink)]" />} />
      {label && <div className="font-hand text-[var(--ink)]" style={{ fontSize: Math.max(24, size * 0.22) }}>{label}</div>}
    </motion.div>
  );
}

export function CompareView({ entry, box }: ComponentViewProps) {
  const cols = entry.props.columns as { id: string; title: string; points: string[] }[];
  const t = useTiming();
  const { words } = useStage();
  const op = useFocusOpacity(entry.stepId);
  const gap = cols.length === 2 ? 70 : 28;
  const colW = (box.w - (cols.length - 1) * gap) / cols.length;
  const chars = Math.max(...cols.map((c) => c.points.join(' ').length + c.points.length * 10));
  const fs = fitFont(chars, { w: colW - 60, h: box.h - 140 }, { min: 18, max: 32 });
  const drawnAll = cols.every((c) => isDrawn(entry, c.id));
  // side by side, columns this narrow would cut words ("401 Unauthori"): stack them as rows instead
  if (colW < 300 && box.w > box.h * 0.9) return <CompareRows entry={entry} box={box} />;
  return (
    <div className="flex h-full w-full items-center">
    <div className="relative flex w-full items-stretch" style={{ gap, maxHeight: box.h }}>
      {cols.map((col, i) => {
        const tone = `var(--c${(i % 5) + 1})`;
        return isDrawn(entry, col.id) ? (
          <motion.div
            key={col.id}
            data-target={col.id}
            className="board-card relative flex flex-col overflow-hidden"
            style={{ width: colW, ['--tone' as string]: tone }}
            initial={t.instant ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: op(col.id), y: 0 }}
            transition={{ duration: t.dur(0.5), delay: t.instant ? 0 : t.dur(i * 0.15) }}
          >
            <div className="h-2 w-full" style={{ background: tone }} />
            <div className="font-chalk px-6 pt-4 text-center leading-tight" style={{ fontSize: fs * 1.55, color: tone }}>
              {col.title}
            </div>
            <ul className="font-hand flex flex-col gap-3 px-7 pb-6 pt-4 text-[var(--ink)]" style={{ fontSize: fs }}>
              {col.points.map((p, k) => (
                <motion.li key={k} className="flex items-start gap-3" initial={t.instant ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t.instant ? 0 : t.dur(0.4 + k * 0.12) }}>
                  <span className="mt-[0.45em] h-[0.45em] w-[0.45em] shrink-0 rounded-full" style={{ background: tone }} />
                  <Clamp text={p} lines={3} />
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <div key={col.id} style={{ width: colW }} />
        );
      })}
      {cols.length === 2 && drawnAll && (
        <motion.div
          className="font-chalk absolute left-1/2 top-1/2 flex h-[76px] w-[76px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-[30px] text-[var(--badge-ink)]"
          style={{ background: 'var(--hl)', boxShadow: '0 8px 24px rgba(0,0,0,0.35)' }}
          initial={t.instant ? false : { scale: 0, rotate: -90 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 14, delay: t.dur(0.4) }}
        >
          {words.vs}
        </motion.div>
      )}
    </div>
    </div>
  );
}

/** A comparison in a narrow slot: one row per column, its title on top and its points flowing beside each other. */
function CompareRows({ entry, box }: Pick<ComponentViewProps, 'entry' | 'box'>) {
  const cols = entry.props.columns as { id: string; title: string; points: string[] }[];
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const gap = 18;
  const rowH = Math.min(240, (box.h - gap * (cols.length - 1)) / cols.length);
  const chars = Math.max(...cols.map((c) => c.points.join('    ').length));
  const fs = fitFont(chars, { w: box.w - 80, h: rowH * 0.55 }, { min: 20, max: 30 });
  // the chalk face is narrow and small-looking: titles get 1.3x the points' size, on one line when they can
  const titleFs = Math.max(fs * 1.15, Math.min(fs * 1.3, (box.w - 70) / (Math.max(4, ...cols.map((c) => c.title.length)) * 0.42)));
  return (
    <div className="flex h-full w-full flex-col justify-center" style={{ gap }}>
      {cols.map((col, i) => {
        const tone = `var(--c${(i % 5) + 1})`;
        return isDrawn(entry, col.id) ? (
          <motion.div
            key={col.id}
            data-target={col.id}
            className="board-card relative flex flex-col justify-center gap-1 py-3 pl-8 pr-6"
            style={{ minHeight: rowH * 0.6, ['--tone' as string]: tone }}
            initial={t.instant ? false : { opacity: 0, x: -24 }}
            animate={{ opacity: op(col.id), x: 0 }}
            transition={{ duration: t.dur(0.5), delay: t.instant ? 0 : t.dur(i * 0.15) }}
          >
            <div className="absolute inset-y-0 left-0 w-2 rounded-l-[inherit]" style={{ background: tone }} />
            <div className="font-chalk" style={{ fontSize: titleFs, color: tone }}>
              {col.title}
            </div>
            <ul className="font-hand flex flex-wrap items-center gap-x-8 gap-y-1 text-[var(--ink)]" style={{ fontSize: fs }}>
              {col.points.map((p, k) => (
                <motion.li key={k} className="flex min-w-0 items-baseline gap-2.5" initial={t.instant ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t.instant ? 0 : t.dur(0.4 + k * 0.12) }}>
                  <span className="h-[0.42em] w-[0.42em] shrink-0 translate-y-[-0.1em] rounded-full" style={{ background: tone }} />
                  <Clamp text={p} lines={2} />
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <div key={col.id} style={{ height: rowH * 0.6 }} />
        );
      })}
    </div>
  );
}
