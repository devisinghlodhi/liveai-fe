'use client';

import { motion } from 'motion/react';
import rough from 'roughjs';
import type { Options } from 'roughjs/bin/core';
import { useMemo } from 'react';

const gen = rough.generator();
/* marker colors so outline and fill paths can be told apart after toPaths() */
const S = '#000001';
const F = '#000002';

export function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (Math.abs(h) % 2_000_000) + 1;
}

export type Shape =
  | { kind: 'rect'; x: number; y: number; w: number; h: number }
  | { kind: 'ellipse'; cx: number; cy: number; w: number; h: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number }
  | { kind: 'path'; d: string }
  | { kind: 'poly'; points: [number, number][] }
  | { kind: 'curve'; points: [number, number][] };

export interface RoughProps {
  shape: Shape;
  seed: string;
  stroke?: string;
  fill?: string;
  strokeWidth?: number;
  roughness?: number;
  fillStyle?: Options['fillStyle'];
  /** Animate the pen stroke. */
  draw?: boolean;
  duration?: number;
  delay?: number;
  className?: string;
}

/** A Rough.js shape rendered as SVG paths, with a pen-drawing (pathLength) animation. */
export function RoughShape({ shape, seed, stroke = 'var(--ink)', fill, strokeWidth = 2.4, roughness = 0.9, fillStyle = 'solid', draw = true, duration = 0.7, delay = 0, className }: RoughProps) {
  const paths = useMemo(() => {
    const o: Options = { seed: seedOf(seed), roughness, strokeWidth, stroke: S, fill: fill ? F : undefined, fillStyle, hachureGap: 7, fillWeight: 1.2, bowing: 0.7, preserveVertices: true };
    let d;
    switch (shape.kind) {
      case 'rect':
        d = gen.rectangle(shape.x, shape.y, shape.w, shape.h, o);
        break;
      case 'ellipse':
        d = gen.ellipse(shape.cx, shape.cy, shape.w, shape.h, o);
        break;
      case 'line':
        d = gen.line(shape.x1, shape.y1, shape.x2, shape.y2, o);
        break;
      case 'poly':
        d = gen.linearPath(shape.points, o);
        break;
      case 'curve':
        d = gen.curve(shape.points, o);
        break;
      case 'path':
        d = gen.path(shape.d, o);
        break;
    }
    return gen.toPaths(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(shape), seed, roughness, strokeWidth, fill, fillStyle]);

  return (
    <g className={className}>
      {paths.map((p, i) => {
        const map = (c: string | undefined) => (c === S ? stroke : c === F ? fill : c);
        const isFill = p.stroke === F || p.fill === F;
        const common = {
          d: p.d,
          fill: p.fill && p.fill !== 'none' ? map(p.fill) : 'none',
          stroke: p.stroke && p.stroke !== 'none' ? map(p.stroke) : 'none',
          strokeWidth: p.strokeWidth,
          strokeLinecap: 'round' as const,
          strokeLinejoin: 'round' as const,
        };
        if (!draw) return <path key={i} {...common} />;
        return (
          <motion.path
            key={i}
            {...common}
            initial={{ pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ pathLength: { duration, delay: delay + (isFill ? duration * 0.6 : 0), ease: 'easeInOut' }, opacity: { duration: 0.01, delay } }}
          />
        );
      })}
    </g>
  );
}

/** Arrowhead lines for a segment ending at (x2, y2). */
export function arrowHead(x1: number, y1: number, x2: number, y2: number, size = 14): [number, number][][] {
  const a = Math.atan2(y2 - y1, x2 - x1);
  const p = (da: number): [number, number] => [x2 - size * Math.cos(a + da), y2 - size * Math.sin(a + da)];
  return [
    [p(0.45), [x2, y2]],
    [[x2, y2], p(-0.45)],
  ];
}

export function RoughArrow({ points, seed, stroke = 'var(--ink)', draw = true, duration = 0.6, delay = 0, strokeWidth = 2.2 }: { points: [number, number][]; seed: string; stroke?: string; draw?: boolean; duration?: number; delay?: number; strokeWidth?: number }) {
  if (points.length < 2) return null;
  const [x1, y1] = points[points.length - 2];
  const [x2, y2] = points[points.length - 1];
  const heads = arrowHead(x1, y1, x2, y2);
  return (
    <g>
      <RoughShape shape={{ kind: points.length > 2 ? 'curve' : 'poly', points }} seed={seed} stroke={stroke} draw={draw} duration={duration} delay={delay} roughness={1} strokeWidth={strokeWidth} />
      {heads.map((h, i) => (
        <RoughShape key={i} shape={{ kind: 'poly', points: h }} seed={`${seed}-h${i}`} stroke={stroke} draw={draw} duration={0.15} delay={delay + duration} roughness={0.6} strokeWidth={strokeWidth} />
      ))}
    </g>
  );
}

/** Rounded rectangle path: Rough.js then draws it with a light, marker-like wobble. */
export function roundedRect(x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  return `M${x + k},${y} H${x + w - k} Q${x + w},${y} ${x + w},${y + k} V${y + h - k} Q${x + w},${y + h} ${x + w - k},${y + h} H${x + k} Q${x},${y + h} ${x},${y + h - k} V${y + k} Q${x},${y} ${x + k},${y} Z`;
}
