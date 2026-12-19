'use client';

import { useEffect, useRef } from 'react';
import { BARS, meterHub } from '@/lib/ui/meter';

/**
 * Live voice bars: the teacher's voice in the AI colours, the learner's microphone in the warm accent. When
 * nobody speaks the bars settle into a row of calm dots.
 */
export function Waveform({ width = 120, height = 28, bars = 20, className = '' }: { width?: number; height?: number; bars?: number; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = width * dpr;
    cv.height = height * dpr;
    const ctx = cv.getContext('2d')!;
    ctx.scale(dpr, dpr);
    const css = getComputedStyle(cv);
    const col = (v: string, fb: string) => css.getPropertyValue(v).trim() || fb;
    const ai = [col('--ai-1', '#22d3ee'), col('--ai-2', '#a78bfa'), col('--ai-3', '#f0abfc')];
    const warm = [col('--accent', '#ffd166'), '#ffb86b'];
    const gap = width / bars;
    const bw = Math.max(2, gap * 0.5);
    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      const learner = meterHub.who === 'learner';
      const g = ctx.createLinearGradient(0, 0, width, 0);
      const stops = learner ? warm : ai;
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      ctx.fillStyle = g;
      for (let i = 0; i < bars; i++) {
        // mirror around the middle so the shape reads as a voice
        const src = Math.floor(Math.abs(i - (bars - 1) / 2) / (bars / 2) * (BARS * 0.8));
        const v = meterHub.smooth[Math.min(BARS - 1, src)] * (0.55 + meterHub.level * 0.9);
        const h = Math.max(bw, Math.min(height, v * height));
        const x = i * gap + (gap - bw) / 2;
        ctx.globalAlpha = 0.35 + Math.min(0.65, v * 1.4);
        ctx.beginPath();
        ctx.roundRect(x, (height - h) / 2, bw, h, bw / 2);
        ctx.fill();
      }
    };
    return meterHub.subscribe(draw);
  }, [width, height, bars]);
  return <canvas ref={canvas} className={className} style={{ width, height }} aria-hidden />;
}
