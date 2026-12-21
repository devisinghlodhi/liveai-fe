'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { boardOptions } from '@/lib/board';
import { isTurned, readRect } from '@/lib/ui/rect';
import { useStage } from './context';
import type { Rect } from './layout';

/**
 * Keeps a board item inside its box. Font sizes are first estimated from the text length; this then measures
 * what was really drawn (every element, including what a centred layout pushes above the box) and, only if it
 * spills over, scales and re-centres it to fit. Nothing on the board is ever cut off, whatever the script.
 */
export function FitBox({ box, children }: { box: Rect; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const { instant } = useStage();
  const [fit, setFit] = useState<{ k: number; tx: number; ty: number }>({ k: 1, tx: 0, ty: 0 });

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !boardOptions.fit) return;
    const measure = () => {
      const turned = isTurned(el);
      const ir = readRect(el, turned);
      if (!ir.width) return;
      const s = box.w / ir.width; // screen px -> board px, whatever the current fit and stage scale
      let x0 = 0,
        y0 = 0,
        x1 = box.w,
        y1 = box.h;
      for (const node of el.querySelectorAll<Element>('*')) {
        if (node.closest('svg') && node.tagName.toLowerCase() !== 'svg') continue;
        if (node.closest('[data-fit-ignore]')) continue;
        const r = readRect(node, turned);
        if (!r.width && !r.height) continue;
        x0 = Math.min(x0, (r.left - ir.left) * s);
        y0 = Math.min(y0, (r.top - ir.top) * s);
        x1 = Math.max(x1, (r.right - ir.left) * s);
        y1 = Math.max(y1, (r.bottom - ir.top) * s);
      }
      const k = Math.min(1, box.w / (x1 - x0), box.h / (y1 - y0));
      // small spills (sketch strokes, shadows) are fine; only refit for real overflow
      const next = k > 0.97 ? { k: 1, tx: 0, ty: 0 } : { k, tx: box.w / 2 - k * ((x0 + x1) / 2), ty: box.h / 2 - k * ((y0 + y1) / 2) };
      setFit((f) => (Math.abs(f.k - next.k) < 0.015 && Math.abs(f.tx - next.tx) < 2 && Math.abs(f.ty - next.ty) < 2 ? f : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    // entrance animations move things for a moment; measure again once they settle
    const timers = [120, 450, 1100, 2200].map((ms) => setTimeout(measure, ms));
    return () => {
      ro.disconnect();
      timers.forEach(clearTimeout);
    };
  }, [box.w, box.h, children]);

  return (
    <div
      ref={inner}
      data-fit={fit.k.toFixed(3)}
      className={`absolute left-0 top-0 origin-top-left ${instant ? '' : 'transition-transform duration-300 ease-out'}`}
      style={{ width: box.w, height: box.h, transform: fit.k === 1 ? undefined : `translate(${fit.tx}px, ${fit.ty}px) scale(${fit.k})` }}
    >
      {children}
    </div>
  );
}
