/**
 * Microphone level while the learner holds to talk, for the orb and waveform. It opens its own audio stream
 * (Web Speech recognition gives no access to the mic), only while listening, and closes it right after.
 */
export class MicMeter {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private buf: Uint8Array<ArrayBuffer> | null = null;
  private token = 0;

  async start() {
    const my = ++this.token;
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (my !== this.token) return stream.getTracks().forEach((t) => t.stop()); // released meanwhile
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      ctx.createMediaStreamSource(stream).connect(analyser);
      this.ctx = ctx;
      this.analyser = analyser;
      this.stream = stream;
      this.buf = new Uint8Array(analyser.frequencyBinCount);
    } catch {
      /* no permission: the orb uses its listening animation without a level */
    }
  }

  stop() {
    this.token++;
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
    this.stream = null;
    this.buf = null;
  }

  /** Level 0..1, and `bars` filled 0..255 (zeros when not measuring). */
  meter(bars: Uint8Array): number {
    if (!this.analyser || !this.buf) {
      bars.fill(0);
      return 0;
    }
    this.analyser.getByteFrequencyData(this.buf);
    const span = Math.floor(this.buf.length * 0.5);
    let sum = 0;
    for (let b = 0; b < bars.length; b++) {
      const v = this.buf[Math.floor((b / bars.length) * span)];
      bars[b] = v;
      sum += v;
    }
    return Math.min(1, (sum / bars.length / 255) * 2.4);
  }
}
