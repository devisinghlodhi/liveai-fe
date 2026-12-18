'use client';

import { AnimatePresence, motion } from 'motion/react';
import { DynamicIcon, type IconName } from 'lucide-react/dynamic';
import { Lightbulb, Info, TriangleAlert, Sparkles } from 'lucide-react';
import { fitFont } from '../layout';
import { RoughShape } from '../rough';
import { isDrawn, useFocusOpacity, useTiming, type ComponentViewProps } from '../context';

/** Long text: shrink to a minimum size, then clamp with the full text as a tooltip. */
function Clamp({ text, lines, className, style }: { text: string; lines: number; className?: string; style?: React.CSSProperties }) {
  return (
    <span title={text} className={className} style={{ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden', ...style }}>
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
  const fs = fitFont(concept.length + like.length + because.length + 30, { w: box.w - 140, h: box.h - 40 }, { min: 20, max: 40 });
  return (
    <div className="relative flex h-full w-full items-center" data-target={entry.stepId}>
      <svg className="absolute inset-0 overflow-visible" width={box.w} height={box.h}>
        <RoughShape shape={{ kind: 'rect', x: 8, y: 8, w: box.w - 16, h: box.h - 16 }} seed={`${entry.stepId}-box`} stroke="var(--c1)" fill="var(--c1)" fillStyle="hachure" draw={t.draw} duration={t.dur(0.8)} roughness={1.6} />
      </svg>
      <motion.div className="relative flex w-full items-center gap-6 px-10" initial={t.instant ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: t.dur(0.4), duration: t.dur(0.5) }}>
        <Lightbulb className="shrink-0 text-[var(--hl)]" size={Math.min(84, box.h * 0.4)} strokeWidth={1.6} />
        <div className="font-hand text-[var(--ink)]" style={{ fontSize: fs }}>
          <div>
            <span className="text-[var(--ink-soft)]">Think of </span>
            <b>{concept}</b>
            <span className="text-[var(--ink-soft)]"> like </span>
            <b className="text-[var(--hl)]">{like}</b>
          </div>
          <div className="mt-2 text-[var(--ink-soft)]" style={{ fontSize: fs * 0.8 }}>
            <Clamp text={`because ${because.replace(/^because\s+/i, '')}`} lines={3} />
          </div>
        </div>
      </motion.div>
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
  const op = useFocusOpacity(entry.stepId);
  const colW = (box.w - (cols.length - 1) * 28) / cols.length;
  const chars = Math.max(...cols.map((c) => c.points.join(' ').length + c.points.length * 10));
  const fs = fitFont(chars, { w: colW - 50, h: box.h - 120 }, { min: 18, max: 34 });
  return (
    <div className="flex h-full w-full gap-7">
      {cols.map((col, i) =>
        isDrawn(entry, col.id) ? (
          <motion.div
            key={col.id}
            data-target={col.id}
            className="relative flex flex-col"
            style={{ width: colW }}
            initial={t.instant ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: op(col.id), y: 0 }}
            transition={{ duration: t.dur(0.5), delay: t.instant ? 0 : t.dur(i * 0.15) }}
          >
            <svg className="absolute inset-0 overflow-visible" width={colW} height={box.h}>
              <RoughShape shape={{ kind: 'rect', x: 4, y: 4, w: colW - 8, h: box.h - 8 }} seed={`${entry.stepId}-${col.id}`} stroke={`var(--c${(i % 5) + 1})`} draw={t.draw} duration={t.dur(0.8)} />
            </svg>
            <div className="font-chalk relative px-6 pt-5 text-center" style={{ fontSize: fs * 1.6, color: `var(--c${(i % 5) + 1})` }}>
              {col.title}
            </div>
            <ul className="font-hand relative flex flex-col gap-3 px-7 pt-4 text-[var(--ink)]" style={{ fontSize: fs }}>
              {col.points.map((p, k) => (
                <motion.li key={k} className="flex gap-3" initial={t.instant ? false : { opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: t.instant ? 0 : t.dur(0.4 + k * 0.12) }}>
                  <span style={{ color: `var(--c${(i % 5) + 1})` }}>•</span>
                  <Clamp text={p} lines={3} />
                </motion.li>
              ))}
            </ul>
          </motion.div>
        ) : (
          <div key={col.id} style={{ width: colW }} />
        ),
      )}
    </div>
  );
}
