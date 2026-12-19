import { estimateSpeechMs, hasDevanagari, toSpeech, type TtsProviderId } from '@liveai/protocol';

export type Clip =
  | { kind: 'buffer'; buffer: AudioBuffer; text: string }
  | { kind: 'browser'; text: string; lang: string }
  | { kind: 'silent'; ms: number; text: string };

export interface TtsConfig {
  provider: TtsProviderId;
  voice: string;
  hindiVoice: string;
  speed: number;
  lang: string;
  pronunciations: Record<string, string>;
  muted: boolean;
}

export type TtsMode = 'server' | 'browser' | 'captions';

export class AbortedError extends Error {
  constructor() {
    super('aborted');
  }
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new AbortedError());
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, Math.max(0, ms));
    const onAbort = () => {
      clearTimeout(t);
      reject(new AbortedError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/* ------------------------------------------------------------- output */

/** One AudioContext for the whole app; chunks are played back to back through it. */
export class AudioOut {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private timeBuf: Uint8Array<ArrayBuffer> | null = null;
  /** What is sounding right now, for the voice meter (orb, waveform). */
  private sounding: 'buffer' | 'browser' | null = null;
  private lastBoundary = 0;
  private current: { stop: () => void } | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  browserTtsBroken = false;
  /** Set when the classroom closes: nothing may sound after that. */
  private closed = false;

  /** The classroom closed (left the page): stop now and refuse every later clip. */
  close() {
    this.closed = true;
    this.stop();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.gain = null;
    this.analyser = null;
    this.sounding = null;
  }

  /**
   * The teacher's voice right now: returns a level 0..1 and fills `bars` (0..255 per bar). Server voices are
   * measured from the audio itself; the browser voice can't be, so it gets a soft simulated wave that follows
   * its words. Silence returns 0.
   */
  meter(bars: Uint8Array): number {
    if (this.sounding === 'buffer' && this.analyser && this.timeBuf) {
      this.analyser.getByteTimeDomainData(this.timeBuf);
      let sum = 0;
      for (let i = 0; i < this.timeBuf.length; i++) {
        const v = (this.timeBuf[i] - 128) / 128;
        sum += v * v;
      }
      const freq = new Uint8Array(this.analyser.frequencyBinCount);
      this.analyser.getByteFrequencyData(freq);
      // speech lives in the low bins: spread the first ~40% over the bars
      const span = Math.floor(freq.length * 0.4);
      for (let b = 0; b < bars.length; b++) bars[b] = freq[Math.floor((b / bars.length) * span)];
      return Math.min(1, Math.sqrt(sum / this.timeBuf.length) * 3.2);
    }
    if (this.sounding === 'browser') {
      const t = performance.now() / 1000;
      const word = Math.max(0, 1 - (performance.now() - this.lastBoundary) / 260); // a lift on each word
      const level = 0.32 + 0.14 * Math.sin(t * 7.3) + 0.08 * Math.sin(t * 13.1 + 1.3) + 0.3 * word;
      for (let b = 0; b < bars.length; b++) {
        const x = b / bars.length;
        const env = Math.sin(Math.PI * Math.min(1, x * 1.15)); // speech-like hump
        bars[b] = Math.max(0, Math.min(255, 255 * level * env * (0.65 + 0.35 * Math.sin(t * 9 + b * 1.7))));
      }
      return Math.min(1, level);
    }
    bars.fill(0);
    return 0;
  }

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const load = () => (this.voices = window.speechSynthesis.getVoices());
      load();
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
    }
  }

  get context(): AudioContext | null {
    if (!this.ctx && typeof window !== 'undefined' && 'AudioContext' in window) {
      this.ctx = new AudioContext();
      this.gain = this.ctx.createGain();
      // gain -> analyser -> speakers: the analyser lets the orb and waveform follow the real voice
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.timeBuf = new Uint8Array(this.analyser.fftSize);
      this.gain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** Needs a user gesture the first time (autoplay policy). */
  async unlock(): Promise<boolean> {
    const ctx = this.context;
    if (!ctx) return true;
    if (ctx.state !== 'running') {
      try {
        await ctx.resume();
      } catch {
        /* stays suspended */
      }
    }
    // a silent utterance also unlocks speechSynthesis on some browsers
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && !this.browserTtsBroken) {
      const u = new SpeechSynthesisUtterance('');
      u.volume = 0;
      window.speechSynthesis.speak(u);
    }
    return ctx.state === 'running';
  }

  get suspended(): boolean {
    return !!this.ctx && this.ctx.state !== 'running';
  }

  get hasBrowserTts(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window && !this.browserTtsBroken;
  }

  async decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
    const ctx = this.context;
    if (!ctx) throw new Error('no audio context');
    return ctx.decodeAudioData(bytes);
  }

  pickVoice(lang: string, text: string): SpeechSynthesisVoice | undefined {
    const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
    if (!hasDevanagari(text) && lang.toLowerCase() === 'hi-latn') {
      // romanized Hinglish: Indian English reads it best, then the Hindi voice, then any English voice
      return this.voices.find((v) => norm(v) === 'en-in') ?? this.voices.find((v) => norm(v).startsWith('hi')) ?? this.voices.find((v) => norm(v).startsWith('en'));
    }
    const want = hasDevanagari(text) ? 'hi' : lang.toLowerCase();
    const base = want.split('-')[0];
    return (
      this.voices.find((v) => v.lang.toLowerCase() === want) ??
      this.voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(base)) ??
      undefined
    );
  }

  /** Fade out whatever is playing over `ms`, then stop it. */
  fadeOut(ms = 150) {
    const ctx = this.ctx;
    if (ctx && this.gain) {
      const now = ctx.currentTime;
      this.gain.gain.cancelScheduledValues(now);
      this.gain.gain.setValueAtTime(this.gain.gain.value, now);
      this.gain.gain.linearRampToValueAtTime(0, now + ms / 1000);
    }
    setTimeout(() => this.stop(), ms);
  }

  stop() {
    this.current?.stop();
    this.current = null;
    this.sounding = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
  }

  /** Estimated duration (ms) of a clip, used for captions word tracking. */
  durationOf(clip: Clip, speed: number): number {
    if (clip.kind === 'buffer') return clip.buffer.duration * 1000;
    if (clip.kind === 'silent') return clip.ms;
    return estimateSpeechMs(clip.text, speed);
  }

  /**
   * Play a clip to the end. Resolves on end, rejects with AbortedError on abort.
   * Browser TTS failures resolve with 'failed' so the caller can fall back to captions timing.
   */
  play(clip: Clip, opts: { speed: number; signal: AbortSignal; onStart?: (durationMs: number) => void }): Promise<'ended' | 'failed'> {
    const { signal } = opts;
    if (signal.aborted || this.closed) return Promise.reject(new AbortedError());
    if (this.gain && this.ctx) {
      this.gain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.gain.gain.setValueAtTime(1, this.ctx.currentTime);
    }
    if (clip.kind === 'silent') {
      opts.onStart?.(clip.ms);
      return sleep(clip.ms, signal).then(() => 'ended' as const);
    }
    if (clip.kind === 'buffer') {
      const ctx = this.context!;
      return new Promise((resolve, reject) => {
        const src = ctx.createBufferSource();
        src.buffer = clip.buffer;
        src.connect(this.gain!);
        let done = false;
        const finish = (fn: () => void) => {
          if (done) return;
          done = true;
          signal.removeEventListener('abort', onAbort);
          if (this.current?.stop === stop) this.current = null;
          if (this.sounding === 'buffer') this.sounding = null;
          fn();
        };
        const stop = () => {
          try {
            src.stop();
          } catch {
            /* not started */
          }
        };
        const onAbort = () => {
          stop();
          finish(() => reject(new AbortedError()));
        };
        src.onended = () => finish(() => resolve('ended'));
        signal.addEventListener('abort', onAbort, { once: true });
        this.current = { stop };
        this.sounding = 'buffer';
        src.start();
        opts.onStart?.(clip.buffer.duration * 1000);
      });
    }
    // browser speechSynthesis
    return new Promise((resolve, reject) => {
      const synth = window.speechSynthesis;
      const u = new SpeechSynthesisUtterance(clip.text);
      const v = this.pickVoice(clip.lang, clip.text);
      u.lang = hasDevanagari(clip.text) ? 'hi-IN' : clip.lang === 'hi-Latn' ? (v?.lang ?? 'en-IN') : clip.lang;
      if (v) u.voice = v;
      u.rate = opts.speed;
      const est = estimateSpeechMs(clip.text, opts.speed);
      let done = false;
      // Chrome sometimes never fires onend: guard with a generous timeout
      const guard = setTimeout(() => finish(() => resolve('ended')), est * 2.5 + 3000);
      const finish = (fn: () => void) => {
        if (done) return;
        done = true;
        clearTimeout(guard);
        signal.removeEventListener('abort', onAbort);
        if (this.sounding === 'browser') this.sounding = null;
        fn();
      };
      const onAbort = () => {
        synth.cancel();
        finish(() => reject(new AbortedError()));
      };
      u.onend = () => finish(() => resolve('ended'));
      u.onerror = (e) => {
        if (e.error === 'interrupted' || e.error === 'canceled') return finish(() => (signal.aborted ? reject(new AbortedError()) : resolve('ended')));
        this.browserTtsBroken = e.error === 'synthesis-unavailable' || e.error === 'not-allowed' ? true : this.browserTtsBroken;
        finish(() => resolve('failed'));
      };
      u.onstart = () => {
        this.sounding = 'browser';
        this.lastBoundary = performance.now();
      };
      u.onboundary = () => (this.lastBoundary = performance.now());
      signal.addEventListener('abort', onAbort, { once: true });
      synth.cancel();
      synth.speak(u);
      opts.onStart?.(est);
    });
  }
}

/* -------------------------------------------------------------- queue */

export interface TtsQueueDeps {
  audio: AudioOut;
  config: () => TtsConfig;
  /** POST /tts on the API; returns audio bytes. */
  fetchAudio?: (req: { text: string; voice: string; speed: number; lang: string; provider: string }) => Promise<ArrayBuffer>;
  onModeChange?: (mode: TtsMode, detail?: string) => void;
}

/**
 * Synthesizes chunks ahead of playback (callers prefetch 3 chunks ahead) and caches clips.
 * Server TTS -> retry once -> browser voice for that chunk -> captions-only timing.
 */
export class TtsQueue {
  private cache = new Map<string, Promise<Clip>>();
  private serverDownUntil = 0;
  mode: TtsMode = 'server';

  constructor(private readonly deps: TtsQueueDeps) {}

  private reported = false;
  private setMode(mode: TtsMode, detail?: string) {
    // always report the first mode: the UI starts from its own default, which may differ
    if (mode !== this.mode || !this.reported) {
      this.reported = true;
      this.mode = mode;
      this.deps.onModeChange?.(mode, detail);
    }
  }

  keyOf(text: string, cfg = this.deps.config()) {
    return [cfg.provider, cfg.voice, cfg.speed, cfg.lang, cfg.muted ? 'm' : '', text].join('|');
  }

  /** Get (or start synthesizing) the clip for a chunk's speech text. */
  request(rawText: string): Promise<Clip> {
    const cfg = this.deps.config();
    const text = toSpeech(rawText, { pronunciations: cfg.pronunciations });
    const key = this.keyOf(text, cfg);
    let p = this.cache.get(key);
    if (!p) {
      p = this.synth(text, cfg);
      this.cache.set(key, p);
      p.catch(() => this.cache.delete(key));
      if (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!);
    }
    return p;
  }

  prefetch(texts: string[]) {
    for (const t of texts) void this.request(t).catch(() => {});
  }

  private browserOrCaptions(text: string, cfg: TtsConfig): Clip {
    if (this.deps.audio.hasBrowserTts) return { kind: 'browser', text, lang: cfg.lang };
    this.setMode('captions', 'No speech engine available');
    return { kind: 'silent', ms: estimateSpeechMs(text, cfg.speed), text };
  }

  private async synth(text: string, cfg: TtsConfig): Promise<Clip> {
    if (!text) return { kind: 'silent', ms: 0, text };
    if (cfg.muted) return { kind: 'silent', ms: estimateSpeechMs(text, cfg.speed), text };
    if (cfg.provider === 'browser' || !this.deps.fetchAudio) {
      const clip = this.browserOrCaptions(text, cfg);
      if (clip.kind === 'browser') this.setMode('browser');
      return clip;
    }
    if (Date.now() < this.serverDownUntil) return this.browserOrCaptions(text, cfg);
    const voice = hasDevanagari(text) ? cfg.hindiVoice : cfg.voice;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const bytes = await this.deps.fetchAudio({ text, voice, speed: cfg.speed, lang: cfg.lang, provider: cfg.provider });
        const buffer = await this.deps.audio.decode(bytes);
        this.setMode('server');
        return { kind: 'buffer', buffer, text };
      } catch {
        /* retry once */
      }
    }
    // server voice is down: use the browser voice for a while, then try again
    this.serverDownUntil = Date.now() + 30_000;
    const clip = this.browserOrCaptions(text, cfg);
    if (clip.kind === 'browser') this.setMode('browser', `${cfg.provider} voice unavailable; using the browser voice`);
    return clip;
  }

  clear() {
    this.cache.clear();
  }
}
