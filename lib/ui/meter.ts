/**
 * One animation loop for everything that moves with the voice (orb, waveform, board glow). It samples the
 * classroom's meter once per frame, smooths it, and lets subscribers read the result. It runs only while
 * someone is subscribed and the tab is visible.
 */
export const BARS = 32;

type Source = (bars: Uint8Array) => { who: 'learner' | 'teacher'; level: number };

class MeterHub {
  readonly bars = new Uint8Array(BARS);
  /** Smoothed bar heights 0..1. */
  readonly smooth = new Float32Array(BARS);
  level = 0;
  who: 'learner' | 'teacher' = 'teacher';
  private source: Source | null = null;
  private subs = new Set<() => void>();
  private raf = 0;

  setSource(src: Source | null) {
    this.source = src;
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
    return () => {
      this.subs.delete(fn);
      if (!this.subs.size && this.raf) {
        cancelAnimationFrame(this.raf);
        this.raf = 0;
      }
    };
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick);
    if (document.hidden) return;
    const r = this.source ? this.source(this.bars) : { who: 'teacher' as const, level: 0 };
    this.who = r.who;
    // quick attack, slow release: lively but not jittery
    const k = r.level > this.level ? 0.45 : 0.12;
    this.level += (r.level - this.level) * k;
    for (let i = 0; i < BARS; i++) {
      const v = this.bars[i] / 255;
      this.smooth[i] += (v - this.smooth[i]) * (v > this.smooth[i] ? 0.5 : 0.15);
    }
    this.subs.forEach((f) => f());
  };
}

export const meterHub = new MeterHub();
