'use client';

import type { CSSProperties } from 'react';
import { useStage } from './context';

/**
 * Text that appears as if written by hand, left to right: a soft-edged mask sweeps across it, paced by its
 * length (a short heading is quick, a long one takes a little longer). Works for every script, since it
 * reveals the rendered glyphs rather than animating letters. Instant when seeking or with reduced motion.
 */
export function WriteOn({ text, className, style, delay = 0 }: { text: string; className?: string; style?: CSSProperties; delay?: number }) {
  const { instant, reducedMotion, speed } = useStage();
  const still = instant || reducedMotion;
  const dur = Math.min(1.8, Math.max(0.5, text.length * 0.05)) / Math.max(0.5, speed);
  return (
    <span className={`${className ?? ''} ${still ? '' : 'write-on'}`} style={{ ...style, ['--write-dur' as string]: `${dur}s`, ['--write-delay' as string]: `${delay / Math.max(0.5, speed)}s` }}>
      {text}
    </span>
  );
}
