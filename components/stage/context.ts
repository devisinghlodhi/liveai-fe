'use client';

import { createContext, useContext } from 'react';
import type { SlotEntry, TargetRef } from '@/lib/board';
import type { Rect } from './layout';
import { boardWords, type BoardWords } from './util';

export interface StageCtx {
  theme: 'chalkboard' | 'whiteboard';
  speed: number;
  reducedMotion: boolean;
  /** Skip enter animations (seeking rebuilds the frame instantly). */
  instant: boolean;
  focus: TargetRef | null;
  onPoint?: (stepId: string, target: string) => void;
  /** Board words in the lesson's language. */
  words: BoardWords;
}

export const StageContext = createContext<StageCtx>({ theme: 'chalkboard', speed: 1, reducedMotion: false, instant: false, focus: null, words: boardWords('en') });
export const useStage = () => useContext(StageContext);

export interface ComponentViewProps {
  entry: SlotEntry;
  box: Rect;
}

/** Animation timing helper: scaled by speed, fades only for reduced motion. */
export function useTiming() {
  const s = useStage();
  const k = s.instant ? 0 : s.reducedMotion ? 0.25 : 1 / s.speed;
  return {
    dur: (sec: number) => sec * k,
    draw: !s.instant && !s.reducedMotion,
    instant: s.instant,
  };
}

/** Opacity for an item given the single-focus rule: everything else dims to about 60%. */
export function useFocusOpacity(stepId: string) {
  const { focus } = useStage();
  return (id: string) => {
    if (!focus || !focus.target) return 1;
    if (focus.stepId !== stepId) return 1;
    return focus.target === id ? 1 : 0.55;
  };
}

export const isDrawn = (entry: SlotEntry, id: string) => entry.drawn.includes(id) && !entry.erased.includes(id);
