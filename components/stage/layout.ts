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

/** Components that carry a scene: they get the big area when several items share the board. */
const BIG = new Set(['diagram', 'sequence', 'code', 'compare', 'chart', 'timeline', 'math', 'html', 'image']);
/** Big components that need the full width: they take the top band, the others share a row below. */
const WIDE = new Set(['compare', 'timeline', 'sequence']);

export interface FlowItem {
  key: string;
  c: string;
  props: Record<string, unknown>;
}

/** How much room an item's text wants, relative to the others in its column (1 to 3). */
function weight(it: FlowItem): number {
  const len = JSON.stringify(it.props).length;
  return Math.max(1, Math.min(3, len / 160));
}

/**
 * Places for the items of a flowing scene, in arrival order. One item fills the board; with more, the first
 * big visual (or else the first item) anchors the board and the others gather beside it, so the board builds
 * up the way a teacher's whiteboard does. Deterministic: the same items always get the same places.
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
  const anchor = items.find((i) => BIG.has(i.c)) ?? items[0];
  const rest = items.filter((i) => i !== anchor);
  const share = (total: number, list: FlowItem[]) => {
    const ws = list.map(weight);
    const sum = ws.reduce((a, b) => a + b, 0);
    const free = total - GAP * (list.length - 1);
    return ws.map((w) => (free * w) / sum);
  };
  if (WIDE.has(anchor.c)) {
    // bands in arrival order (what came first stays on top): the wide visual, and the others sharing a row
    const ai = items.indexOf(anchor);
    const before = items.slice(0, ai);
    const after = items.slice(ai + 1);
    const bands = [before, [anchor], after].filter((b) => b.length);
    const textW = Math.max(...rest.map(weight));
    const anchorH = Math.round(H * (textW > 1.6 ? 0.52 : 0.6));
    const otherH = (H - anchorH - GAP * (bands.length - 1)) / (bands.length - 1);
    let y = top0;
    for (const band of bands) {
      const h = band[0] === anchor ? anchorH : otherH;
      let x = x0;
      share(W, band).forEach((w, i) => {
        out[band[i].key] = { x, y, w, h };
        x += w + GAP;
      });
      y += h + GAP;
    }
    return out;
  }
  const allSmall = rest.every((i) => !BIG.has(i.c));
  const leftW = Math.round((W - GAP) * (BIG.has(anchor.c) && allSmall ? 0.6 : 0.5));
  out[anchor.key] = { x: x0, y: top0, w: leftW, h: H };
  let y = top0;
  share(H, rest).forEach((h, i) => {
    out[rest[i].key] = { x: x0 + leftW + GAP, y, w: W - leftW - GAP, h };
    y += h + GAP;
  });
  return out;
}
