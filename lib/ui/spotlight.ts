import type { PointerEvent } from 'react';

/**
 * Pointer handler for `.spotlight` cards: moves the soft light to the cursor by setting --mx / --my on the
 * element (no React state, so it costs no re-render).
 */
export function spotlight(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  el.style.setProperty('--mx', `${e.clientX - r.left}px`);
  el.style.setProperty('--my', `${e.clientY - r.top}px`);
}
