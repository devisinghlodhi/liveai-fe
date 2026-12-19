import {
  ACK_PHRASES,
  estimateSpeechMs,
  type AsideTrack,
  type CheckItem,
  type Cue,
  type PlayChunk,
  type Timeline,
  type TimelineItem,
} from '@liveai/protocol';
import { AbortedError, sleep, type AudioOut, type Clip, type TtsQueue } from '../audio/tts';
import type { Position } from '../board';
import { initialMachine, transition, type MachineState, type PlayerEvent, type PlayerStatus } from './machine';

export interface Caption {
  text: string;
  startedAt: number;
  durationMs: number;
}

export interface EngineSnapshot {
  status: PlayerStatus;
  /** 'main' or the id of the aside being played. */
  track: string;
  pos: Position;
  /** Saved main position while an aside plays. */
  mainPos: Position | null;
  caption: Caption | null;
  check: CheckItem | null;
  checkResult: { correct: boolean; explain: string; answer: string } | null;
  bufferingSince: number | null;
  thinkingSince: number | null;
  /** The engine is waiting for its first user gesture to unlock audio. */
  needsGesture: boolean;
  speed: number;
  seeking: boolean;
  finished: boolean;
}

export interface EngineDeps {
  audio: AudioOut;
  tts: TtsQueue;
  speed: () => number;
  onChange: (s: EngineSnapshot) => void;
  onCheckAnswer?: (check: CheckItem, answer: string, correct: boolean) => void;
  onPosition?: (track: string, pos: Position, item: TimelineItem | undefined) => void;
  log?: (msg: string, data?: unknown) => void;
}

/** Animation time a cue needs at 1x; the next chunk waits for it (animations are never cut short). */
const CUE_MS: Partial<Record<Cue['action'], number>> = {
  draw: 700,
  arrow: 650,
  circle: 550,
  underline: 450,
  reveal: 450,
  highlight: 250,
  lines: 250,
  erase: 500,
  zoom: 600,
  point: 300,
};
const CHUNK_GAP = 150;
const STEP_GAP = 400;
const CLEAR_GAP = 600;
const EMPTY_STEP_MIN = 1200;

export class PlayerEngine {
  private m: MachineState = initialMachine;
  private tl: Timeline | null = null;
  private generating = false;
  private track = 'main';
  private pos: Position = { index: 0, chunk: -1 };
  /** The item at `pos` is waiting for its voice: keep it off the board until sound and picture can start together. */
  private preparing = false;
  private mainPos: Position | null = null;
  private currentKey: string | null = null;
  private caption: Caption | null = null;
  private check: CheckItem | null = null;
  private checkResult: EngineSnapshot['checkResult'] = null;
  private bufferingSince: number | null = null;
  private thinkingSince: number | null = null;
  private needsGesture = true;
  private seeking = false;
  private finished = false;
  private run: AbortController | null = null;
  private waiters: (() => void)[] = [];
  private lastAck = -1;
  /** Asides already played (or skipped), so they are not replayed on timeline updates. */
  private seenAsides = new Set<string>();
  /** Aside ids that existed when the current question was asked. */
  private asidesAtAsk: Set<string> | null = null;
  private resumeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly deps: EngineDeps) {}

  /* ------------------------------------------------------------ snapshot */

  snapshot(): EngineSnapshot {
    return {
      status: this.m.status,
      track: this.track,
      // chunk -2 = not shown yet (see Position in lib/board.ts)
      pos: this.preparing ? { index: this.pos.index, chunk: -2 } : this.pos,
      mainPos: this.mainPos,
      caption: this.caption,
      check: this.check,
      checkResult: this.checkResult,
      bufferingSince: this.bufferingSince,
      thinkingSince: this.thinkingSince,
      needsGesture: this.needsGesture,
      speed: this.deps.speed(),
      seeking: this.seeking,
      finished: this.finished,
    };
  }

  /** Set by dispose(): a closed classroom's player never plays or reports again. */
  private dead = false;

  /** The classroom closed: stop and stay silent (late async work, e.g. a lesson that finishes loading, can't restart it). */
  dispose() {
    this.stop();
    this.dead = true;
  }

  private emit() {
    if (this.dead) return;
    this.deps.onChange(this.snapshot());
  }

  private send(e: PlayerEvent) {
    const before = this.m.status;
    this.m = transition(this.m, e);
    if (this.m.status !== before) {
      this.bufferingSince = this.m.status === 'buffering' ? Date.now() : null;
      if (this.m.status === 'thinking') this.thinkingSince = Date.now();
      else if (before === 'thinking') this.thinkingSince = null;
    }
    this.emit();
  }

  get status() {
    return this.m.status;
  }
  get resumeTo() {
    return this.m.resumeTo;
  }
  get currentTrack() {
    return this.track;
  }
  get position() {
    return this.pos;
  }

  /* ------------------------------------------------------------ timeline */

  private items(): TimelineItem[] {
    if (!this.tl) return [];
    if (this.track === 'main') return this.tl.items;
    return (this.tl.asides.find((a) => a.id === this.track)?.items ?? []) as TimelineItem[];
  }

  private aside(): AsideTrack | undefined {
    return this.tl?.asides.find((a) => a.id === this.track);
  }

  /** Load a lesson's timeline. `startAt` resumes a saved position. */
  load(tl: Timeline, opts: { generating: boolean; startAt?: Position; autoplay?: boolean }) {
    this.cancelRun();
    this.audioStop();
    this.tl = tl;
    this.generating = opts.generating;
    this.track = 'main';
    this.mainPos = null;
    this.pos = opts.startAt ?? { index: 0, chunk: -1 };
    this.currentKey = tl.items[this.pos.index]?.key ?? null;
    this.check = null;
    this.checkResult = null;
    this.caption = null;
    this.finished = false;
    this.seenAsides = new Set(tl.asides.map((a) => a.id)); // replay: old asides are shown as markers, not replayed
    this.asidesAtAsk = null;
    this.m = { status: opts.autoplay ? 'thinking' : 'idle', resumeTo: null };
    this.thinkingSince = opts.autoplay ? Date.now() : null;
    // autoplay: the first item stays hidden until its voice is ready (a paused lesson shows where it is)
    this.preparing = !!opts.autoplay;
    this.emit();
    if (opts.autoplay) this.startRun();
  }

  /** New events arrived (streaming) or generation finished. */
  update(tl: Timeline, generating: boolean) {
    this.tl = tl;
    this.generating = generating;
    // a redirect (revise) can remove the current item: re-anchor by key or seq
    if (this.track === 'main' && this.currentKey) {
      const items = tl.items;
      if (items[this.pos.index]?.key !== this.currentKey) {
        const idx = items.findIndex((i) => i.key === this.currentKey);
        if (idx >= 0) this.pos = { ...this.pos, index: idx };
        else {
          const seq = Number(this.currentKey.split(':')[1]);
          this.pos = { index: items.filter((i) => i.seq < seq).length, chunk: -1 };
          this.currentKey = items[this.pos.index]?.key ?? null;
          if (this.isRunning()) this.restartRun();
        }
      }
    }
    // a new aside answering the pending question: switch to it
    if (this.asidesAtAsk && tl.asides.some((a) => !this.asidesAtAsk!.has(a.id) && !this.seenAsides.has(a.id))) {
      const fresh = tl.asides.find((a) => !this.asidesAtAsk!.has(a.id) && !this.seenAsides.has(a.id))!;
      this.asidesAtAsk = null;
      this.enterAside(fresh.id);
    }
    if (this.m.status === 'idle' && this.finished && this.track === 'main' && tl.items.length > this.pos.index) {
      // more content after we thought we were done (e.g. continued generation)
      this.finished = false;
    }
    const w = this.waiters;
    this.waiters = [];
    w.forEach((f) => f());
    this.emit();
  }

  private waitForUpdate(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const onAbort = () => reject(new AbortedError());
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      this.waiters.push(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      });
    });
  }

  /* ------------------------------------------------------------- control */

  private isRunning() {
    return this.run !== null && !this.run.signal.aborted;
  }

  private cancelRun() {
    this.run?.abort();
    this.run = null;
    this.preparing = false;
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.resumeTimer = null;
  }

  private audioStop() {
    this.deps.audio.stop();
  }

  private restartRun() {
    this.cancelRun();
    this.audioStop();
    this.startRun();
  }

  private startRun() {
    if (this.dead) return;
    const ctrl = new AbortController();
    this.run = ctrl;
    void this.loop(ctrl.signal).catch((err) => {
      if (err instanceof AbortedError) return;
      this.deps.log?.('player loop failed', err);
      this.send({ type: 'FAIL' });
    });
  }

  /** First user gesture: unlock audio. */
  async unlock() {
    const ok = await this.deps.audio.unlock();
    this.needsGesture = !ok;
    this.emit();
    return ok;
  }

  play() {
    if (this.m.status === 'paused') return this.resume();
    if (this.m.status === 'resumePrompt') return this.continueLesson();
    if (this.m.status === 'idle' || this.m.status === 'error') {
      if (this.finished || this.pos.index >= this.items().length) {
        if (!this.generating) this.pos = { index: 0, chunk: -1 };
        this.finished = false;
      }
      this.m = { status: 'thinking', resumeTo: null };
      this.thinkingSince = Date.now();
      this.emit();
      this.startRun();
    }
  }

  pause() {
    if (this.m.status !== 'playing' && this.m.status !== 'buffering') return;
    this.cancelRun();
    this.deps.audio.fadeOut(150);
    this.send({ type: 'PAUSE' });
  }

  resume() {
    if (this.m.status !== 'paused') return;
    this.send({ type: 'RESUME' });
    this.startRun();
  }

  togglePlay() {
    if (this.m.status === 'playing' || this.m.status === 'buffering') this.pause();
    else this.play();
  }

  stop() {
    this.cancelRun();
    this.audioStop();
    this.asidesAtAsk = null;
    if (this.track !== 'main') this.leaveAside();
    this.caption = null;
    this.send({ type: 'STOP' });
  }

  /** Seek to an item on the current track (chunk 0). Cancels in-flight animation and audio first. */
  seek(index: number, chunk = -1) {
    const items = this.items();
    const clamped = Math.max(0, Math.min(index, Math.max(0, items.length - 1)));
    const wasActive = this.m.status === 'playing' || this.m.status === 'buffering' || this.m.status === 'checking';
    this.cancelRun();
    this.audioStop();
    this.pos = { index: clamped, chunk };
    this.currentKey = items[clamped]?.key ?? null;
    this.check = null;
    this.checkResult = null;
    this.finished = false;
    this.seeking = true;
    if (this.m.status === 'checking') this.m = { status: 'playing', resumeTo: null };
    if (this.m.status === 'idle' || this.m.status === 'error') this.m = { status: 'paused', resumeTo: null };
    this.emit();
    this.seeking = false;
    if (wasActive) this.startRun();
    else this.emit();
  }

  /** Next / previous step (skips non-visual items like checks when going back). */
  next() {
    this.seek(this.pos.index + 1);
  }
  prev() {
    const items = this.items();
    let i = this.pos.index - 1;
    while (i > 0 && items[i]?.kind === 'check') i--;
    this.seek(Math.max(0, i));
  }
  repeat() {
    this.seek(this.pos.index);
    if (this.m.status === 'paused') this.resume();
  }

  /** Speed changes apply from the next chunk (TTS rate and animation durations). */
  speedChanged() {
    if (this.isRunning() && this.m.status === 'playing') {
      // restart the current chunk at the new rate
      this.restartRun();
    }
    this.emit();
  }

  /* ---------------------------------------------------------- live Q&A */

  /** Push-to-talk pressed: duck audio within 150 ms and freeze the board. */
  pttDown() {
    const wasRunning = this.isRunning();
    this.cancelRun();
    if (wasRunning) this.deps.audio.fadeOut(150);
    this.send({ type: 'PTT_DOWN' });
  }

  /** Push-to-talk released with nothing to send: resume silently. */
  pttCancel() {
    this.send({ type: 'PTT_CANCEL' });
    if (this.m.status === 'playing') this.startRun();
    else if (this.m.status === 'resumePrompt') this.scheduleAutoContinue();
  }

  /** A question was sent: play an acknowledgement clip while the answer generates. */
  asked(opts: { followup: boolean; ack: boolean }) {
    this.cancelRun();
    this.audioStop();
    if (opts.followup) {
      if (this.track !== 'main') {
        // second-level question: replaces the current aside instead of stacking
        this.seenAsides.add(this.track);
        this.track = 'main';
        this.pos = this.mainPos ?? this.pos;
        this.mainPos = null;
      }
      this.asidesAtAsk = new Set(this.tl?.asides.map((a) => a.id) ?? []);
    }
    this.check = null;
    this.send({ type: 'ASK' });
    if (opts.ack) void this.playAck();
  }

  /** The followup turned out to be a redirect / new lesson / control: stop waiting for an aside. */
  cancelAsideWait() {
    this.asidesAtAsk = null;
  }

  private async playAck() {
    let i = Math.floor(Math.random() * ACK_PHRASES.length);
    if (i === this.lastAck) i = (i + 1) % ACK_PHRASES.length;
    this.lastAck = i;
    const ctrl = new AbortController();
    const myRun = this.run;
    try {
      const clip = await this.deps.tts.request(ACK_PHRASES[i]);
      if (this.m.status !== 'thinking' || this.run !== myRun) return;
      this.setCaption(ACK_PHRASES[i], this.deps.audio.durationOf(clip, this.deps.speed()));
      await this.deps.audio.play(clip, { speed: this.deps.speed(), signal: ctrl.signal });
    } catch {
      /* ack is best effort */
    }
  }

  /** Prefetch acknowledgement clips so they start instantly. */
  warmAcks() {
    this.deps.tts.prefetch([...ACK_PHRASES]);
  }

  private enterAside(id: string) {
    this.cancelRun();
    this.audioStop();
    if (this.track === 'main') this.mainPos = { ...this.pos, chunk: Math.max(0, this.pos.chunk) };
    this.track = id;
    this.pos = { index: 0, chunk: -1 };
    this.currentKey = null;
    if (this.m.status !== 'thinking' && this.m.status !== 'buffering') this.m = { status: 'thinking', resumeTo: null };
    this.emit();
    this.startRun();
  }

  private leaveAside() {
    this.seenAsides.add(this.track);
    this.track = 'main';
    this.pos = this.mainPos ?? this.pos;
    this.currentKey = this.items()[this.pos.index]?.key ?? null;
    this.mainPos = null;
  }

  /** After an aside: continue the main lesson from the same chunk. */
  continueLesson() {
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.resumeTimer = null;
    if (this.track !== 'main') this.leaveAside();
    if (this.m.status === 'resumePrompt' || this.m.status === 'paused') {
      this.send({ type: 'CONTINUE' });
      this.startRun();
    } else if (this.m.status === 'idle') this.play();
  }

  private scheduleAutoContinue() {
    if (this.resumeTimer) clearTimeout(this.resumeTimer);
    this.resumeTimer = setTimeout(() => {
      if (this.m.status === 'resumePrompt') this.continueLesson();
    }, 3000);
  }

  /* -------------------------------------------------------------- checks */

  answerCheck(answer: string) {
    const check = this.check;
    if (!check || this.m.status !== 'checking') return;
    const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const options = check.check.options ?? [];
    const asIndex = /^(?:option\s*)?([1-5]|[a-e])$/i.exec(answer.trim());
    let given = answer;
    if (asIndex && options.length) {
      const k = /\d/.test(asIndex[1]) ? Number(asIndex[1]) - 1 : asIndex[1].toLowerCase().charCodeAt(0) - 97;
      given = options[k] ?? answer;
    }
    const correct = norm(given) === norm(check.check.answer) || (norm(given).length > 0 && norm(given).includes(norm(check.check.answer)));
    this.checkResult = { correct, explain: check.check.explain, answer: check.check.answer };
    this.deps.onCheckAnswer?.(check, given, correct);
    this.emit();
    void this.speakCheckResult(correct, check.check.explain);
  }

  skipCheck() {
    if (this.m.status !== 'checking') return;
    this.finishCheck();
  }

  private async speakCheckResult(correct: boolean, explain: string) {
    const text = `${correct ? 'Correct!' : 'Not quite.'} ${explain}`.trim();
    const ctrl = new AbortController();
    this.run = ctrl;
    try {
      const clip = await this.deps.tts.request(text);
      this.setCaption(text, this.deps.audio.durationOf(clip, this.deps.speed()));
      await this.deps.audio.play(clip, { speed: this.deps.speed(), signal: ctrl.signal });
      await sleep(800, ctrl.signal);
    } catch {
      return; // interrupted
    }
    if (this.run === ctrl) this.finishCheck();
  }

  private finishCheck() {
    this.check = null;
    this.checkResult = null;
    this.pos = { index: this.pos.index + 1, chunk: -1 };
    this.currentKey = this.items()[this.pos.index]?.key ?? null;
    this.preparing = true; // the next item waits for its voice too
    this.send({ type: 'ANSWERED' });
    this.startRun();
  }

  /* --------------------------------------------------------------- loop */

  private setCaption(text: string, durationMs: number) {
    this.caption = text ? { text, startedAt: Date.now(), durationMs } : null;
    this.emit();
  }

  private chunkTextsAhead(fromIndex: number, fromChunk: number, n: number): string[] {
    const out: string[] = [];
    const items = this.items();
    for (let i = fromIndex; i < items.length && out.length < n; i++) {
      const it = items[i];
      const chunks: PlayChunk[] = 'chunks' in it ? it.chunks : [];
      for (let k = i === fromIndex ? Math.max(0, fromChunk) : 0; k < chunks.length && out.length < n; k++) {
        if (chunks[k].speak) out.push(chunks[k].speak);
      }
    }
    return out;
  }

  private async getClip(text: string, signal: AbortSignal): Promise<Clip> {
    const p = this.deps.tts.request(text);
    const quick = await Promise.race([p, sleep(60, signal).then(() => null)]);
    if (quick) return quick;
    // not ready: wait in buffering (the shimmer shows after 400 ms)
    if (this.m.status === 'playing') this.send({ type: 'STARVED' });
    const clip = await Promise.race([
      p,
      new Promise<never>((_, rej) => signal.addEventListener('abort', () => rej(new AbortedError()), { once: true })),
    ]);
    return clip;
  }

  /**
   * Wait for an item's first clip before it shows. Only items the player moves on to are hidden (advance, load
   * with autoplay, after a check): an item already on screen (paused, seeked to) stays visible. The clip is
   * cached, so playing it right after costs nothing.
   */
  private async prepare(text: string, signal: AbortSignal): Promise<Clip> {
    try {
      return await this.getClip(text, signal);
    } finally {
      this.preparing = false;
    }
  }

  private ready() {
    if (this.m.status === 'thinking' || this.m.status === 'buffering') this.send({ type: 'READY' });
  }

  private async loop(signal: AbortSignal) {
    const speed = () => this.deps.speed();
    while (!signal.aborted) {
      const items = this.items();
      const item = items[this.pos.index];

      if (!item) {
        if (this.track !== 'main') {
          const aside = this.aside();
          if (aside?.end || !this.generating) {
            this.caption = null;
            this.send({ type: 'ASIDE_END' });
            if (this.m.status === 'resumePrompt') await this.resumePrompt(signal);
            return;
          }
        } else if (!this.generating) {
          this.preparing = false;
          this.finished = true;
          this.caption = null;
          if (this.m.status === 'thinking') this.m = { status: 'idle', resumeTo: null };
          this.send({ type: 'FINISHED' });
          this.deps.onPosition?.(this.track, this.pos, undefined);
          return;
        }
        // generation slower than playback: wait at the step boundary
        if (this.m.status === 'playing') this.send({ type: 'STARVED' });
        await this.waitForUpdate(signal);
        continue;
      }

      this.currentKey = item.key;

      if (item.kind === 'check') {
        // the question card appears together with its voice
        let clip: Clip | null = null;
        try {
          clip = await this.prepare(item.check.question, signal);
        } catch (e) {
          if (e instanceof AbortedError) throw e;
        }
        this.ready();
        this.check = item;
        this.checkResult = null;
        this.pos = { index: this.pos.index, chunk: 0 };
        this.caption = { text: item.check.question, startedAt: Date.now(), durationMs: estimateSpeechMs(item.check.question, speed()) };
        this.send({ type: 'CHECK' });
        this.deps.onPosition?.(this.track, this.pos, item);
        try {
          if (clip) await this.deps.audio.play(clip, { speed: speed(), signal });
        } catch (e) {
          if (e instanceof AbortedError) throw e;
        }
        return; // the loop restarts when the check is answered or skipped
      }

      if (item.kind === 'cue') {
        this.preparing = false;
        this.ready();
        this.pos = { index: this.pos.index, chunk: 0 };
        this.emit();
        const ms = item.cue?.action === 'pause' ? (item.cue.ms ?? 500) : (CUE_MS[item.cue?.action ?? 'point'] ?? 300);
        await sleep(ms / speed(), signal);
        this.advance();
        continue;
      }

      // start / step / end
      const chunks = item.chunks;
      const startChunk = Math.max(0, this.pos.chunk);
      const stepStartedAt = Date.now();
      if (this.pos.chunk < 0) {
        // nothing of this item shows until its first words are ready to play (thinking/buffering meanwhile)
        const first = chunks.find((c) => c.speak);
        this.deps.tts.prefetch(this.chunkTextsAhead(this.pos.index, 0, 3));
        if (first?.speak) {
          try {
            await this.prepare(first.speak, signal);
          } catch (e) {
            if (e instanceof AbortedError) throw e; // a failed clip falls back below, as before
          }
        }
        this.preparing = false;
        this.pos = { index: this.pos.index, chunk: -1 };
        this.emit();
        this.deps.onPosition?.(this.track, this.pos, item);
        if (item.kind === 'step' && item.sceneStart && item.scene?.clear && this.pos.index > 0) {
          this.ready();
          await sleep(CLEAR_GAP / speed(), signal);
        }
      }
      this.deps.tts.prefetch(this.chunkTextsAhead(this.pos.index, startChunk, 3));

      for (let k = startChunk; k < chunks.length; k++) {
        const chunk = chunks[k];
        const clip = chunk.speak ? await this.getClip(chunk.speak, signal) : ({ kind: 'silent', ms: 0, text: '' } as Clip);
        this.ready();
        // fire this chunk's cues, then speak it
        this.pos = { index: this.pos.index, chunk: k };
        const animMs = Math.max(0, ...chunk.cues.map((c) => CUE_MS[c.action] ?? 0)) / speed();
        const animEnd = Date.now() + animMs;
        this.emit();
        this.deps.onPosition?.(this.track, this.pos, item);
        this.deps.tts.prefetch(this.chunkTextsAhead(this.pos.index, k + 1, 3));
        const pauseMs = chunk.cues.filter((c) => c.action === 'pause').reduce((a, c) => a + (c.ms ?? 0), 0);
        if (pauseMs) await sleep(pauseMs / speed(), signal);
        if (chunk.speak) {
          const dur = this.deps.audio.durationOf(clip, speed());
          this.setCaption(chunk.caption, dur);
          const res = await this.deps.audio.play(clip, { speed: speed(), signal, onStart: (d) => this.caption && (this.caption = { ...this.caption, startedAt: Date.now(), durationMs: d }) });
          if (res === 'failed') {
            // browser voice failed mid-lesson: captions-only timing for this chunk
            await sleep(estimateSpeechMs(chunk.speak, speed()), signal);
          }
        }
        // if the animation takes longer than the audio, the audio waits
        await sleep(animEnd - Date.now(), signal);
        if (k < chunks.length - 1) await sleep(CHUNK_GAP / speed(), signal);
      }

      if (chunks.length === 0) this.ready();
      const hold = item.kind === 'step' ? (item.step.hold ?? STEP_GAP) : STEP_GAP;
      const elapsed = Date.now() - stepStartedAt;
      const minHold = chunks.every((c) => !c.speak) ? Math.max(0, EMPTY_STEP_MIN - elapsed) : 0;
      await sleep(Math.max(hold / speed(), minHold), signal);
      this.advance();
    }
  }

  private advance() {
    this.pos = { index: this.pos.index + 1, chunk: -1 };
    this.preparing = this.isRunning();
    this.currentKey = this.items()[this.pos.index]?.key ?? null;
    this.emit();
  }

  private async resumePrompt(signal: AbortSignal) {
    const text = 'Shall we continue?';
    try {
      const clip = await this.deps.tts.request(text);
      this.setCaption(text, this.deps.audio.durationOf(clip, this.deps.speed()));
      await this.deps.audio.play(clip, { speed: this.deps.speed(), signal });
    } catch (e) {
      if (e instanceof AbortedError) throw e;
    }
    this.scheduleAutoContinue();
  }
}
