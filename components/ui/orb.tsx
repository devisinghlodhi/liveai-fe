'use client';

import { useEffect, useRef } from 'react';
import { meterHub } from '@/lib/ui/meter';

export type OrbState = 'idle' | 'thinking' | 'speaking' | 'listening' | 'buffering' | 'offline';

/**
 * The teacher's presence: a softly glowing sphere. It breathes when idle, swirls while thinking, pulses with
 * the real voice while speaking, and ripples with the microphone while the learner talks. The level reaches it
 * through a CSS variable (--lvl) set each frame, so it never re-renders React.
 */
export function Orb({ state, size = 28, className = '', live = true }: { state: OrbState; size?: number; className?: string; live?: boolean }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!live) return;
    return meterHub.subscribe(() => el.current?.style.setProperty('--lvl', meterHub.level.toFixed(3)));
  }, [live]);
  return (
    <div ref={el} className={`orb ${className}`} data-state={state} style={{ width: size, height: size }} aria-hidden>
      <span className="orb-glow" />
      <span className="orb-body" />
      <span className="orb-core" />
      <span className="orb-ring" />
    </div>
  );
}
