/** Marks the element that is drawn turned by 90° clockwise (the classroom on an upright phone, see useTheater). */
export const TURNED = 'data-turned';
export const isTurned = (el: Element) => !!el.closest(`[${TURNED}]`);

/**
 * An element's place on screen as its own page sees it: inside a turned classroom "right" is the screen's down and
 * "down" is the screen's left. Compare only rectangles read with the same `turned`.
 */
export function readRect(el: Element, turned: boolean): DOMRect {
  const r = el.getBoundingClientRect();
  return turned ? new DOMRect(r.top, -r.right, r.height, r.width) : r;
}

/** How far along an element (0 at its start, 1 at its end) a point on screen is. */
export function fractionAt(el: Element, x: number, y: number): number {
  const r = el.getBoundingClientRect();
  const f = isTurned(el) ? (y - r.top) / r.height : (x - r.left) / r.width;
  return Math.min(1, Math.max(0, f));
}
