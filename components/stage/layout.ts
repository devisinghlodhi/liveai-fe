import type { Layout, Slot } from '@liveai/protocol';

export const STAGE_W = 1600;
export const STAGE_H = 900;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 70;
const GAP = 36;

/** Slot rectangles on the 1600x900 virtual stage. Pure and deterministic. */
export function slotRects(layout: Layout, occupied: Set<Slot>, hasTitle: boolean): Partial<Record<Slot, Rect>> {
  const top0 = hasTitle ? 128 : 60;
  const bottom0 = STAGE_H - 52;
  const x0 = PAD;
  const x1 = STAGE_W - PAD;
  const W = x1 - x0;
  const out: Partial<Record<Slot, Rect>> = {};
  let y = top0;
  let yEnd = bottom0;
  if (occupied.has('top')) {
    const h = layout === 'split' ? 130 : 170;
    out.top = { x: x0, y, w: W, h };
    y += h + GAP / 2;
  }
  if (occupied.has('bottom') && layout !== 'code') {
    const h = 200;
    out.bottom = { x: x0, y: yEnd - h, w: W, h };
    yEnd -= h + GAP / 2;
  }
  const H = yEnd - y;
  switch (layout) {
    case 'split': {
      const half = (W - GAP) / 2;
      out.left = { x: x0, y, w: half, h: H };
      out.right = { x: x0 + half + GAP, y, w: half, h: H };
      break;
    }
    case 'code': {
      const mainW = Math.round(W * 0.6);
      const sideX = x0 + mainW + GAP;
      const sideW = W - mainW - GAP;
      out.main = { x: x0, y, w: mainW, h: H };
      if (occupied.has('bottom')) {
        const half = (H - GAP) / 2;
        out.right = { x: sideX, y, w: sideW, h: half };
        out.bottom = { x: sideX, y: y + half + GAP, w: sideW, h: half };
      } else out.right = { x: sideX, y, w: sideW, h: H };
      break;
    }
    default:
      out.main = { x: x0, y, w: W, h: H };
  }
  return out;
}

/** The aside panel overlays the right side of the board. */
export const ASIDE_RECT: Rect = { x: STAGE_W - 640, y: 40, w: 600, h: STAGE_H - 80 };
export const ASIDE_INNER: Rect = { x: 0, y: 0, w: 560, h: STAGE_H - 220 };

/** Font size that fits `chars` of text into a box, between min and max. */
export function fitFont(chars: number, box: { w: number; h: number }, opts: { min?: number; max?: number; lineHeight?: number } = {}): number {
  const min = opts.min ?? 18;
  const max = opts.max ?? 44;
  const lh = opts.lineHeight ?? 1.35;
  // area needed ~ chars * (0.55 * fs) * (lh * fs)
  const fs = Math.sqrt((box.w * box.h * 0.75) / Math.max(1, chars * 0.55 * lh));
  return Math.round(Math.max(min, Math.min(max, fs)));
}

/* ------------------------------------------------------------ flowing boards */

/** Components that carry a scene: they anchor the board when several items share it. */
const BIG = new Set(['diagram', 'sequence', 'code', 'compare', 'chart', 'timeline', 'math', 'html', 'image']);

export interface FlowItem {
  key: string;
  c: string;
  props: Record<string, unknown>;
}

type Size = { w: number; h: number };

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const arr = (v: unknown) => (Array.isArray(v) ? (v as unknown[]) : []);
const textOf = (v: unknown): string => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(textOf).join(' ') : v && typeof v === 'object' ? Object.values(v).map(textOf).join(' ') : '');

/**
 * How well an item would read in a box, from 0 to 1: for text, the font it would get against a comfortable
 * size; for visuals, the size they would be drawn at against their natural size. Rough on purpose: it only has
 * to rank a handful of arrangements, the views themselves still fit their content exactly.
 */
export function readability(it: FlowItem, box: Size): number {
  const p = it.props;
  // the font text would get, against a comfortable size; words do not break, so a measure shorter than about
  // 20 characters a line (one or two words) reads badly however big the box is
  const font = (chars: number, b: Size, want: number, min = 18) => {
    const fs = fitFont(chars, b, { min: 8, max: want });
    const perLine = b.w / (fs * 0.6);
    return (fs / want) * Math.min(1, perLine / 20) - (fs < min ? 0.3 : 0);
  };
  switch (it.c) {
    case 'bullets':
      return font(arr(p.items).reduce<number>((n, x) => n + textOf(x).length + 12, 0), { w: box.w - 70, h: box.h - 20 }, 40);
    case 'note':
      return font(str(p.text).length, { w: box.w - 90, h: box.h - 50 }, 40);
    case 'analogy':
      return font(textOf(p).length + 30, { w: box.w - 300, h: Math.min(box.h, 420) - 80 }, 40, 26);
    case 'title':
      return font(textOf(p).length, { w: box.w, h: box.h * 0.55 }, 72, 36);
    case 'icon':
      return Math.min(1, Math.min(box.w, box.h) / 260);
    case 'compare': {
      const cols = arr(p.columns) as { points?: unknown; title?: unknown }[];
      const n = Math.max(1, cols.length);
      const chars = Math.max(1, ...cols.map((c) => textOf(c.points).length + arr(c.points).length * 10));
      const colW = (box.w - (n - 1) * (n === 2 ? 70 : 28)) / n;
      // too narrow for columns: drawn as rows, which costs some size
      if (colW < 300) return 0.85 * font(chars, { w: box.w - 80, h: (box.h / n) * 0.55 }, 30, 20);
      return font(chars, { w: colW - 60, h: box.h - 140 }, 32, 20);
    }
    case 'diagram': {
      // its natural size from its shape: levels along the longest path, nodes per level, and the room arrow
      // labels take between levels; laid either way, as the view does, to see how big the nodes get
      const { levels, breadth } = graphShape(p);
      const edgeLabel = Math.max(0, ...arr(p.edges).map((e) => str((e as { label?: unknown }).label).length));
      const lrW = levels * 230 + (levels - 1) * Math.max(60, edgeLabel * 10);
      const lrH = breadth * 130;
      const tbW = breadth * 280;
      const tbH = levels * 120 + (levels - 1) * (edgeLabel ? 70 : 50);
      const scale = Math.max(Math.min(box.w / lrW, box.h / lrH), Math.min(box.w / tbW, box.h / tbH));
      return Math.min(1, scale / 0.9);
    }
    case 'sequence':
    case 'timeline': {
      const n = Math.max(1, arr(p.actors ?? p.events).length);
      return Math.min(1, box.w / (n * 260), box.h / (it.c === 'timeline' ? 320 : 380));
    }
    case 'code': {
      const lines = str(p.code).split('\n');
      const longest = Math.max(20, ...lines.map((l) => l.length));
      return Math.min(1, Math.min((box.w - 90) / (longest * 0.6), (box.h - 100) / (Math.min(18, lines.length) * 1.5)) / 26);
    }
    case 'image': {
      const w = Math.min(box.w - 20, (box.h - 76) * (4 / 3));
      return Math.min(1, w / 640);
    }
    case 'math':
      return Math.min(1, box.w / 620, box.h / (arr(p.steps).length * 105 + 40));
    default: // chart, html and anything new
      return Math.min(1, box.w / 640, box.h / 360);
  }
}

/** A diagram's levels (the longest path through its edges) and the most nodes on one level. */
function graphShape(p: Record<string, unknown>): { levels: number; breadth: number } {
  const ids = arr(p.nodes).map((n) => str((n as { id?: unknown }).id));
  const edges = arr(p.edges).map((e) => e as { from?: unknown; to?: unknown });
  const level = new Map(ids.map((id) => [id, 0]));
  // longest-path levels; a bounded number of passes keeps cycles harmless
  for (let pass = 0; pass < ids.length; pass++) {
    let changed = false;
    for (const e of edges) {
      const a = level.get(str(e.from));
      const b = level.get(str(e.to));
      if (a !== undefined && b !== undefined && b < a + 1 && a + 1 < ids.length) {
        level.set(str(e.to), a + 1);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const counts = new Map<number, number>();
  for (const l of level.values()) counts.set(l, (counts.get(l) ?? 0) + 1);
  return { levels: Math.max(1, counts.size), breadth: Math.max(1, ...counts.values()) };
}

/**
 * Places for the items of a flowing scene, in arrival order. One item fills the board. With more, a few
 * arrangements are tried (the main visual on the left at different widths, full-width bands, side by side or
 * stacked) and the one where the worst-off item still reads best wins, so text gets the width it needs and a
 * visual is not given room it cannot use. Deterministic: the same items always get the same places.
 */
export function flowRects(items: FlowItem[], hasTitle: boolean): Record<string, Rect> {
  const top0 = hasTitle ? 128 : 60;
  const x0 = PAD;
  const W = STAGE_W - PAD * 2;
  const H = STAGE_H - 52 - top0;
  const out: Record<string, Rect> = {};
  if (!items.length) return out;
  if (items.length === 1) {
    out[items[0].key] = { x: x0, y: top0, w: W, h: H };
    return out;
  }
  /** Split a length between items, by how much text each holds (more text, more room). */
  const split = (total: number, list: FlowItem[]) => {
    const ws = list.map((it) => Math.max(1, Math.min(3, textOf(it.props).length / 120)));
    const sum = ws.reduce((a, b) => a + b, 0);
    const free = total - GAP * (list.length - 1);
    return ws.map((w) => (free * w) / sum);
  };
  const column = (list: FlowItem[], x: number, w: number, into: Record<string, Rect>) => {
    let y = top0;
    split(H, list).forEach((h, i) => {
      into[list[i].key] = { x, y, w, h };
      y += h + GAP;
    });
  };
  const row = (list: FlowItem[], y: number, h: number, into: Record<string, Rect>) => {
    let x = x0;
    split(W, list).forEach((w, i) => {
      into[list[i].key] = { x, y, w, h };
      x += w + GAP;
    });
  };

  const candidates: { rects: Record<string, Rect>; bias: number }[] = [];
  // any big visual may anchor the board (the first one is preferred): the one that needs the room gets it
  const bigs = items.filter((i) => BIG.has(i.c));
  for (const anchor of bigs.length ? bigs : [items[0]]) {
    const rest = items.filter((i) => i !== anchor);
    const first = anchor === (bigs[0] ?? items[0]) ? 0.02 : 0;
    // the anchor on the left, the others stacked on the right
    for (const f of [0.4, 0.5, 0.6]) {
      const rects: Record<string, Rect> = {};
      const leftW = Math.round((W - GAP) * f);
      rects[anchor.key] = { x: x0, y: top0, w: leftW, h: H };
      column(rest, x0 + leftW + GAP, W - leftW - GAP, rects);
      candidates.push({ rects, bias: first + (f === 0.5 ? 0.01 : 0) });
    }
    // the anchor in a full-width band, the others sharing a row above or below it (the order they came in
    // is preferred, so what was drawn first tends to stay on top)
    const anchorFirst = items.indexOf(anchor) === 0;
    for (const g of [0.32, 0.5, 0.62])
      for (const top of [true, false]) {
        const rects: Record<string, Rect> = {};
        const aH = H * g;
        const oH = H - aH - GAP;
        rects[anchor.key] = { x: x0, y: top ? top0 : top0 + oH + GAP, w: W, h: aH };
        row(rest, top ? top0 + aH + GAP : top0, oH, rects);
        candidates.push({ rects, bias: first + (top === anchorFirst ? 0.01 : 0) });
      }
  }
  // everything stacked, for two items
  if (items.length === 2) {
    const rects: Record<string, Rect> = {};
    let y = top0;
    split(H, items).forEach((h, i) => {
      rects[items[i].key] = { x: x0, y, w: W, h };
      y += h + GAP;
    });
    candidates.push({ rects, bias: 0 });
  }

  // the worst-off item decides; the total breaks near-ties; a small bias keeps the familiar half-and-half
  const score = (rects: Record<string, Rect>) => {
    const r = items.map((it) => readability(it, rects[it.key]));
    return Math.min(...r) + 0.15 * (r.reduce((a, b) => a + b, 0) / r.length);
  };
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const sc = score(c.rects) + c.bias;
    if (sc > bestScore + 1e-9) {
      best = c;
      bestScore = sc;
    }
  }
  return best.rects;
}
