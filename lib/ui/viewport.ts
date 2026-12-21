'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * How the classroom is laid out:
 * - `desktop`: header, board with floating controls, side panel;
 * - `stacked`: a phone or tablet held upright: board on top, then captions, controls, question box, outline;
 * - `theater`: a phone on its side: only the board, controls on tap.
 */
export type LayoutMode = 'desktop' | 'stacked' | 'theater';

const THEATER = '(orientation: landscape) and (max-height: 480px) and (max-width: 1000px), (orientation: landscape) and (max-height: 540px) and (pointer: coarse)';
const STACKED = '(orientation: portrait) and (max-width: 1023px)';

let current: LayoutMode | null = null;
let width = 0;
function read(): LayoutMode {
  // a phone's keyboard can make the page short enough to look sideways: keep the layout, or the field would vanish mid-typing
  const typing = document.activeElement?.matches('input, textarea') && window.screen.width === width;
  if (current && typing) return current;
  width = window.screen.width;
  return (current = window.matchMedia(THEATER).matches ? 'theater' : window.matchMedia(STACKED).matches ? 'stacked' : 'desktop');
}
function subscribe(fn: () => void) {
  current = null;
  const queries = [window.matchMedia(THEATER), window.matchMedia(STACKED)];
  queries.forEach((q) => q.addEventListener('change', fn));
  document.addEventListener('focusout', fn);
  return () => {
    queries.forEach((q) => q.removeEventListener('change', fn));
    document.removeEventListener('focusout', fn);
  };
}
export const useLayoutMode = () => useSyncExternalStore(subscribe, read, () => 'desktop' as LayoutMode);

const inTime = (work: Promise<unknown> | undefined, ms = 700) => Promise.race([Promise.resolve(work).then(() => true, () => false), new Promise<boolean>((r) => setTimeout(() => r(false), ms))]);
type Lockable = ScreenOrientation & { lock?: (o: string) => Promise<void> };

/**
 * The big sideways board. Android can turn the screen itself (full screen plus an orientation lock); iPhones can't,
 * and neither can a phone whose rotation is locked, so there the page is drawn turned by 90° (`turned`).
 */
export function useTheater(mode: LayoutMode) {
  const [on, setOn] = useState(false);
  const locked = useRef(false);

  const exit = useCallback(() => {
    setOn(false);
    locked.current = false;
    try {
      window.screen.orientation?.unlock?.();
    } catch {
      /* was not locked */
    }
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const enter = useCallback(async () => {
    const root = document.documentElement;
    if (root.requestFullscreen && (await inTime(root.requestFullscreen({ navigationUI: 'hide' })))) {
      locked.current = await inTime((window.screen.orientation as Lockable | undefined)?.lock?.('landscape') ?? Promise.reject(new Error('no lock')));
    }
    setOn(true);
  }, []);

  // left with the phone's own back gesture
  useEffect(() => {
    const onChange = () => !document.fullscreenElement && exit();
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [exit]);
  // turned sideways and back upright by hand: back to the upright layout
  const last = useRef(mode);
  useEffect(() => {
    if (last.current === 'theater' && mode === 'stacked' && !locked.current) exit();
    last.current = mode;
  }, [mode, exit]);
  // leaving the classroom
  useEffect(() => exit, [exit]);

  return { theater: on || mode === 'theater', turned: on && mode === 'stacked', forced: on, enter, exit };
}

/** Keep the phone's screen on while a class plays: nobody touches it for minutes. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let off = false;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      const l = await navigator.wakeLock.request('screen').catch(() => null);
      if (off) void l?.release();
      else lock = l;
    };
    void take();
    document.addEventListener('visibilitychange', take); // the browser drops it when the page is hidden
    return () => {
      off = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [active]);
}

const COARSE = '(pointer: coarse)';
const subscribeTouch = (fn: () => void) => {
  const q = window.matchMedia(COARSE);
  q.addEventListener('change', fn);
  return () => q.removeEventListener('change', fn);
};
/** A finger, not a mouse: no hover and no keyboard shortcuts to mention. */
export const useTouch = () => useSyncExternalStore(subscribeTouch, () => window.matchMedia(COARSE).matches, () => false);
