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
