/* Push-to-talk speech input: Web Speech API (Chrome/Edge) with live partials, or
 * MediaRecorder + the API's whisper proxy (Firefox/Safari/offline). Typed input is
 * always the fallback. */

type SR = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
};

export interface VoiceCallbacks {
  onPartial: (text: string) => void;
  /** Final transcript. `lowConfidence` asks the UI to let the user edit before sending. */
  onFinal: (text: string, lowConfidence: boolean) => void;
  onError: (code: 'denied' | 'unsupported' | 'network' | 'failed' | 'nothing', message: string) => void;
}

export interface VoiceOptions extends VoiceCallbacks {
  lang: () => string;
  mode: () => 'webspeech' | 'whisper' | 'none';
  transcribe?: (audio: Blob, lang: string) => Promise<string>;
}

const MAX_MS = 60_000;
/** Hands-free (after a tap): how long a pause ends the question, and how long to wait for the first word. */
const PAUSE_MS = 1_800;
const FIRST_WORD_MS = 8_000;
/** Some browsers never report the end after stop(): deliver what was heard anyway. */
const STOP_MS = 3_000;

/**
 * Joins recognised pieces into one text. Android repeats itself: each piece starts with the whole previous one
 * ("explain", "explain how", ...), so a piece that continues the previous one replaces it.
 */
export function joinPieces(pieces: string[]): string {
  const out: string[] = [];
  for (const raw of pieces) {
    const p = raw.replace(/\s+/g, ' ').trim();
    if (!p) continue;
    const last = out[out.length - 1];
    if (last && p.toLowerCase().startsWith(`${last.toLowerCase()} `)) out[out.length - 1] = p;
    else out.push(p);
  }
  return out.join(' ');
}

function getSR(): (new () => SR) | null {
  if (typeof window === 'undefined') return null;
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export class VoiceInput {
  private rec: SR | null = null;
  private media: { recorder: MediaRecorder; stream: MediaStream; parts: Blob[] } | null = null;
  private finalText = '';
  private interim = '';
  private minConfidence = 1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private cancelled = false;
  private active = false;
  /** Text from before the browser ended recognition by itself and it was started again. */
  private before = '';
  private stopping = false;
  private failed = false;
  private handsFree = false;
  private quiet: ReturnType<typeof setTimeout> | null = null;
  /** The microphone is open (not waiting for the permission question). */
  ready = false;

  constructor(private readonly o: VoiceOptions) {}

  get supportsWebSpeech() {
    return getSR() !== null;
  }
  get supportsRecording() {
    return typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
  }
  /** Which engine start() will use, or null if voice input is unavailable. */
  get engine(): 'webspeech' | 'whisper' | null {
    const mode = this.o.mode();
    if (mode === 'none') return null;
    if (mode === 'webspeech' && this.supportsWebSpeech) return 'webspeech';
    if (this.o.transcribe && this.supportsRecording) return 'whisper';
    return this.supportsWebSpeech ? 'webspeech' : null;
  }
  get isActive() {
    return this.active;
  }

  start(): boolean {
    if (this.active) return true;
    const engine = this.engine;
    if (!engine) {
      this.o.onError('unsupported', 'Voice input is not available in this browser. Type your question instead.');
      return false;
    }
    this.active = true;
    this.cancelled = false;
    this.finalText = '';
    this.interim = '';
    this.minConfidence = 1;
    this.before = '';
    this.stopping = this.failed = this.handsFree = this.ready = false;
    this.timer = setTimeout(() => this.stop(), MAX_MS); // PTT held for more than 60 s: auto-stop and send
    if (engine === 'webspeech') this.startWebSpeech();
    else void this.startRecording();
    return true;
  }

  /** After a tap instead of a hold: keep listening until the speaker pauses (or taps again). */
  listenHandsFree() {
    if (!this.active || this.stopping) return;
    this.handsFree = true;
    if (this.ready) this.waitForPause();
  }
  private waitForPause() {
    if (this.quiet) clearTimeout(this.quiet);
    if (!this.handsFree || !this.rec) return; // a recording has no words to go by: a second tap ends it
    this.quiet = setTimeout(() => this.stop(), this.heard() ? PAUSE_MS : FIRST_WORD_MS);
  }
  private heard() {
    return `${this.before} ${this.finalText} ${this.interim}`.replace(/\s+/g, ' ').trim();
  }

  private startWebSpeech() {
    const Ctor = getSR()!;
    const rec = new Ctor();
    const began = Date.now();
    rec.lang = this.o.lang();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e: any) => {
      const fin: string[] = [];
      const interim: string[] = [];
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) {
          fin.push(r[0].transcript);
          if (typeof r[0].confidence === 'number' && r[0].confidence > 0) this.minConfidence = Math.min(this.minConfidence, r[0].confidence);
        } else interim.push(r[0].transcript);
      }
      this.finalText = joinPieces(fin);
      this.interim = joinPieces(interim);
      this.o.onPartial(this.heard());
      this.waitForPause();
    };
    rec.onstart = () => {
      this.ready = true;
      this.waitForPause();
    };
    rec.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      this.failed = true;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.o.onError('denied', 'Microphone permission was denied. Allow it in the address bar (the mic icon), or type your question.');
      } else if (e.error === 'network') {
        this.o.onError('network', 'Speech recognition needs a network connection. Type your question instead.');
      } else if (e.error === 'audio-capture') {
        this.o.onError('failed', 'No microphone was found, or another app is using it.');
      } else {
        this.o.onError('failed', `Speech recognition error: ${e.error}`);
      }
    };
    rec.onend = () => {
      if (rec !== this.rec) return;
      // browsers end by themselves after a silence: while the button is still held, go on listening
      if (this.stopping || this.failed || this.handsFree || this.cancelled || Date.now() - began < 500) return this.finish();
      this.before = this.heard();
      this.finalText = this.interim = '';
      this.startWebSpeech();
    };
    this.rec = rec;
    try {
      rec.start();
    } catch {
      this.failed = true;
      this.o.onError('failed', 'Speech recognition could not start. Type your question instead.');
      this.finish();
    }
  }

  private async startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (!this.active) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const parts: Blob[] = [];
      recorder.ondataavailable = (e) => e.data.size && parts.push(e.data);
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (this.cancelled || !this.o.transcribe) return this.finish();
        this.o.onPartial('Transcribing…');
        try {
          this.finalText = await this.o.transcribe(new Blob(parts, { type: recorder.mimeType }), this.o.lang());
        } catch {
          this.failed = true;
          this.o.onError('failed', 'Speech-to-text failed. Type your question instead.');
        }
        this.finish();
      };
      this.media = { recorder, stream, parts };
      recorder.start();
      this.ready = true;
      this.o.onPartial('Listening…');
    } catch {
      this.failed = true;
      this.o.onError('denied', 'Microphone permission was denied. Allow it in the address bar, or type your question.');
      this.finish();
    }
  }

  /** PTT released: finish and deliver the final transcript. */
  stop() {
    if (!this.active || this.stopping) return;
    this.stopping = true;
    if (this.quiet) clearTimeout(this.quiet);
    if (this.rec) {
      try {
        this.rec.stop();
        this.quiet = setTimeout(() => this.finish(), STOP_MS);
      } catch {
        this.finish();
      }
    } else if (this.media) {
      if (this.media.recorder.state !== 'inactive') this.media.recorder.stop();
    } else this.finish();
  }

  /** Abandon without sending. */
  cancel() {
    if (!this.active) return;
    this.cancelled = true;
    this.rec?.abort();
    if (this.media && this.media.recorder.state !== 'inactive') this.media.recorder.stop();
    this.finish();
  }

  private finish() {
    if (!this.active) return;
    this.active = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.quiet) clearTimeout(this.quiet);
    this.quiet = null;
    this.rec = null;
    this.media = null;
    const text = this.heard();
    if (!text && !this.cancelled && !this.failed) this.o.onError('nothing', 'I didn’t hear anything. Tap the microphone and speak, or hold it while you talk.');
    this.o.onFinal(this.cancelled ? '' : text, this.minConfidence < 0.55);
  }
}
