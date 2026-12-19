'use client';

import { getUiLanguage, tr } from './i18n';
import { io, type Socket } from 'socket.io-client';
import {
  buildTimeline,
  COURSE_WS,
  dedupeBySeq,
  resumeClass,
  DEFAULT_SETTINGS,
  matchControlCommand,
  settingsSchema,
  StreamProcessor,
  WS,
  type ClassOpenResult,
  type CourseStatusMessage,
  type ControlCommand,
  type GenStatus,
  type LessonEvent,
  type PlayerPosition,
  type ServerError,
  type Settings,
  type SettingsPatch,
  type TimelineItem,
  teachingLanguage,
  SPEED_MAX,
  SPEED_MIN,
} from '@liveai/protocol';
import { fixtures, type FixtureId } from '@liveai/fixtures';
import { MicMeter } from './audio/mic-meter';
import { AudioOut, TtsQueue, type TtsConfig } from './audio/tts';
import { API_URL, api, getToken } from './net/api';
import { PlayerEngine } from './player/engine';
import type { Position } from './board';
import { emptyTimeline, initialPlayer, notify, useTutor } from './store';
import { VoiceInput } from './voice/ptt';

const SESSION_KEY = 'liveai.sessionId';
const SETTINGS_KEY = 'liveai.settings';

const get = () => useTutor.getState();
const set = useTutor.setState;

/** Wires the player engine, TTS, voice input, the socket and the offline demo source. One per page. */
export class TutorController {
  readonly audio = new AudioOut();
  readonly mic = new MicMeter();

  /** Who is speaking and how loud (0..1), with `bars` filled for the waveform: the learner while they hold to talk, else the teacher. */
  meter(bars: Uint8Array): { who: 'learner' | 'teacher'; level: number } {
    if (this.voice.isActive) return { who: 'learner', level: this.mic.meter(bars) };
    return { who: 'teacher', level: this.audio.meter(bars) };
  }
  readonly tts: TtsQueue;
  readonly engine: PlayerEngine;
  readonly voice: VoiceInput;
  private socket: Socket | null = null;
  private disposed = false;
  private localRun: { cancel: () => void } | null = null;
  private pendingAsk: { text: string; at: number; mode: 'new' | 'followup' } | null = null;
  private lastSaved = '';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private disposers: (() => void)[] = [];
  private wasPlayingBeforeDevice = false;
  private joined = false;
  private joinWaiters: (() => void)[] = [];
  /** Per class lesson: prefetch asked / completion reported, so each happens once. */
  private prefetched = new Set<string>();
  private completed = new Set<string>();

  constructor() {
    this.tts = new TtsQueue({
      audio: this.audio,
      config: () => this.ttsConfig(),
      fetchAudio: (b) => api.tts(b),
      onModeChange: (mode, detail) => {
        set({ ttsMode: mode, ttsDetail: detail ?? null });
        if (detail) notify(detail, 'warn');
      },
    });
    this.engine = new PlayerEngine({
      audio: this.audio,
      tts: this.tts,
      speed: () => get().settings.speed,
      onChange: (player) => {
        set({ player });
        this.courseTick(player);
        const m = get().metrics;
        if (player.status === 'playing' && m.askAt && !m.firstAudioMs) set({ metrics: { ...m, firstAudioMs: Date.now() - m.askAt } });
      },
      onPosition: (track, pos, item) => this.onPosition(track, pos, item),
      onCheckAnswer: (check, answer) => {
        const lessonId = get().lessonId;
        if (lessonId && this.socket?.connected) this.socket.emit(WS.checkAnswer, { lessonId, checkId: check.check.id, answer });
      },
      log: (m, d) => console.warn('[player]', m, d),
    });
    this.voice = new VoiceInput({
      // Hinglish is spoken Hindi with English words: Hindi speech recognition handles it best
      lang: () => (teachingLanguage(get().settings.language).family === 'en' ? get().settings.language : 'hi-IN'),
      mode: () => get().settings.sttProvider,
      transcribe: async (blob, lang) => (await api.stt(blob, lang)).text,
      onPartial: (partial) => set((s) => ({ voice: { ...s.voice, partial } })),
      onFinal: (text, low) => this.onTranscript(text, low),
      onError: (code, message) => {
        set((s) => ({ voice: { ...s.voice, error: message, supported: code !== 'unsupported' && s.voice.supported } }));
        notify(message, 'warn', undefined, 9000);
      },
    });
  }

  /* --------------------------------------------------------------- setup */

  async init() {
    // the store outlives a classroom: start clean, so nothing of the last lesson or course shows or is continued
    set((s) => ({
      source: 'socket',
      lessonId: null,
      events: [],
      timeline: emptyTimeline(),
      generating: false,
      gen: null,
      error: null,
      player: initialPlayer,
      metrics: {},
      course: null,
      classId: null,
      classLessonId: null,
      openingClass: null,
      voice: { ...s.voice, active: false, partial: '', error: null, editable: null, supported: this.voice.engine !== null },
    }));
    const local = this.loadLocalSettings();
    if (local) set({ settings: local });
    this.listen();
    const token = await getToken();
    try {
      await api.health();
      const settings = await api.settings();
      if (this.disposed) return;
      set({ settings: { ...DEFAULT_SETTINGS, ...settings } });
      this.connect(token);
    } catch {
      if (this.disposed) return;
      set({ connection: 'offline', source: 'local' });
    }
    this.engine.warmAcks();
  }

  get isDisposed() {
    return this.disposed;
  }

  dispose() {
    this.disposers.forEach((d) => d());
    this.disposed = true;
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
    this.localRun?.cancel();
    // the player belongs to the classroom page: once it closes, nothing plays (see engine.dispose)
    this.engine.dispose();
    this.audio.close();
    this.mic.stop();
  }

  private listen() {
    const onVisibility = () => {
      if (document.hidden && !get().settings.keepPlayingWhenHidden) this.engine.pause();
    };
    const media = navigator.mediaDevices;
    const onDevice = () => {
      // output device changed (headphones unplugged): pause, then resume
      const st = this.engine.status;
      if (st === 'playing' || st === 'buffering') {
        this.wasPlayingBeforeDevice = true;
        this.engine.pause();
        setTimeout(() => {
          if (this.wasPlayingBeforeDevice && this.engine.status === 'paused') this.engine.resume();
          this.wasPlayingBeforeDevice = false;
        }, 1200);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    media?.addEventListener?.('devicechange', onDevice);
    this.disposers.push(() => document.removeEventListener('visibilitychange', onVisibility));
    this.disposers.push(() => media?.removeEventListener?.('devicechange', onDevice));
  }

  private connect(token: string | null) {
    if (this.disposed) return;
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    set({ connection: 'connecting', source: 'socket' });
    const socket = io(`${API_URL}${WS.namespace}`, {
      auth: { token },
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
    });
    this.socket = socket;
    socket.on('connect', () => {
      set({ connection: 'connected' });
      const s = get();
      socket.emit(WS.join, {
        sessionId: localStorage.getItem(SESSION_KEY) ?? undefined,
        lessonId: s.source === 'socket' ? (s.lessonId ?? undefined) : undefined,
        lastSeq: s.events.length ? s.events[s.events.length - 1].seq : -1,
      });
    });
    socket.on('disconnect', () => {
      if (get().connection !== 'taken_over') set({ connection: 'disconnected' });
    });
    socket.on('connect_error', async (err) => {
      if (get().connection !== 'taken_over') set({ connection: 'disconnected' });
      if (/unauthorized/i.test(err.message)) {
        socket.auth = { token: await getToken(true) };
      }
    });
    socket.on('disconnect', () => (this.joined = false));
    socket.on(WS.joined, (j: { sessionId: string; lessonId: string | null; generating: boolean }) => {
      this.joined = true;
      this.joinWaiters.splice(0).forEach((r) => r());
      localStorage.setItem(SESSION_KEY, j.sessionId);
      if (j.generating && j.lessonId && j.lessonId === get().lessonId) set({ generating: true });
    });
    socket.on(WS.takenOver, () => {
      set({ connection: 'taken_over' });
      this.engine.stop();
      socket.disconnect();
    });
    socket.on(WS.event, (e: LessonEvent) => this.onEvent(e));
    socket.on(COURSE_WS.status, (m: CourseStatusMessage) => this.onCourseStatus(m));
    socket.on(WS.status, (st: GenStatus) => this.onStatus(st));
    socket.on(WS.error, (err: ServerError) => this.onServerError(err));
  }

  /** Re-take control after another tab took the session. */
  reconnect() {
    void getToken().then((t) => this.connect(t));
  }

  /* ------------------------------------------------------------- events */

  private setEvents(lessonId: string, events: LessonEvent[], generating: boolean) {
    const sorted = dedupeBySeq(events);
    const timeline = buildTimeline(sorted);
    set({ lessonId, events: sorted, timeline, generating });
    this.engine.update(timeline, generating);
  }

  private onEvent(e: LessonEvent) {
    const s = get();
    if (e.lessonId !== s.lessonId) return; // a lesson we are not showing
    if (s.events.some((x) => x.seq === e.seq)) return; // idempotent by (lessonId, seq)
    if (s.metrics.askAt && !s.metrics.firstEventMs) set({ metrics: { ...s.metrics, firstEventMs: Date.now() - s.metrics.askAt } });
    if (e.t === 'error') {
      notify(e.message, 'error');
      return;
    }
    if (e.t === 'intent' && this.pendingAsk?.mode === 'followup' && (e.kind === 'redirect' || e.kind === 'lesson')) {
      this.engine.cancelAsideWait();
    }
    this.setEvents(s.lessonId!, [...s.events, e], s.generating);
    set((st) => ({ metrics: { ...st.metrics, events: st.events.length } }));
  }

  private onStatus(st: GenStatus) {
    const s = get();
    set({ gen: st });
    if (st.ttftMs) set({ metrics: { ...get().metrics, ttftMs: st.ttftMs, provider: st.provider, model: st.model } });
    if (st.state === 'thinking' && st.lessonId && st.lessonId !== s.lessonId) {
      // a new lesson was created for our question
      this.localRun?.cancel();
      set({ source: 'socket', error: null });
      this.setEvents(st.lessonId, [], true);
      this.engine.load(get().timeline, { generating: true, autoplay: true });
      if (!get().course) this.syncUrl();
      if (st.pausedLessonId) {
        const back = st.pausedLessonId;
        notify(tr('Saved the previous lesson to finish later.'), 'info', { label: tr('Open it'), run: () => void this.openLesson(back, true) }, 10000);
      }
      set((x) => ({ libraryVersion: x.libraryVersion + 1 }));
      return;
    }
    if (st.lessonId && st.lessonId === s.lessonId) {
      const generating = st.state === 'thinking' || st.state === 'streaming';
      if (generating !== s.generating) {
        set({ generating });
        this.engine.update(get().timeline, generating);
      }
      if (st.state === 'done' || st.state === 'cancelled') set((x) => ({ libraryVersion: x.libraryVersion + 1 }));
      if (st.intent === 'redirect' || st.intent === 'lesson') this.engine.cancelAsideWait();
    }
  }

  private onServerError(err: ServerError) {
    set({ error: err });
    this.engine.cancelAsideWait();
    const action =
      err.action === 'switch_provider'
        ? { label: 'Switch provider', run: () => (window.location.href = '/settings') }
        : err.action === 'retry' && this.pendingAsk
          ? { label: 'Retry', run: () => this.ask(this.pendingAsk!.text) }
          : err.action === 'continue' && err.lessonId
            ? { label: 'Continue generating', run: () => this.continueGenerating(err.lessonId!) }
            : undefined;
    notify(err.message, 'error', action, 15000);
    if (this.engine.status === 'thinking') {
      // keep whatever already played; if nothing is playable, show the error state
      const st = this.engine.status;
      if (st === 'thinking') this.engine.stop();
    }
  }

  /* ---------------------------------------------------------- positions */

  /** Where the learner is, for follow-up questions and resume. */
  position(): PlayerPosition | undefined {
    const s = get();
    if (!s.lessonId) return undefined;
    const pos = this.engine.currentTrack === 'main' ? this.engine.position : (s.player.mainPos ?? this.engine.position);
    const item = s.timeline.items[Math.min(pos.index, s.timeline.items.length - 1)];
    const step = item?.kind === 'step' ? item.step : null;
    return { lessonId: s.lessonId, scene: step?.scene ?? s.timeline.scenes[s.timeline.scenes.length - 1]?.id, step: step?.id, chunk: Math.max(0, pos.chunk) };
  }

  private onPosition(track: string, _pos: Position, _item: TimelineItem | undefined) {
    if (track !== 'main' || get().source !== 'socket') return;
    const p = this.position();
    if (!p?.step) return;
    const key = `${p.lessonId}:${p.step}`;
    if (key === this.lastSaved) return;
    this.lastSaved = key;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void api.savePosition(p.lessonId, { scene: p.scene, step: p.step, chunk: p.chunk }).catch(() => {}), 800);
  }

  /* ------------------------------------------------------------- asking */

  /** Typed or spoken question. Control commands are handled locally with no LLM call. */
  ask(raw: string) {
    const text = raw.trim();
    const s = get();
    const status = this.engine.status;
    set((x) => ({ voice: { ...x.voice, partial: '', editable: null } }));
    if (!text) return;
    if (status === 'checking' || (status === 'listening' && this.engine.resumeTo === 'checking')) {
      if (status === 'listening') this.engine.pttCancel();
      this.engine.answerCheck(text);
      return;
    }
    const cmd = s.lessonId ? matchControlCommand(text) : null;
    if (cmd) return this.control(cmd);

    const hasLesson = !!s.lessonId && s.timeline.items.length > 0;
    // a question within 2 s of the previous one while still thinking: send both together
    let finalText = text;
    if (this.pendingAsk && status === 'thinking' && Date.now() - this.pendingAsk.at < 2000) finalText = `${this.pendingAsk.text} Also, ${text}`;
    const mode: 'new' | 'followup' = hasLesson ? 'followup' : 'new';
    this.pendingAsk = { text: finalText, at: Date.now(), mode };
    set({ metrics: { askAt: Date.now() }, error: null });
    this.engine.asked({ followup: mode === 'followup', ack: true });

    if (s.source === 'local' || !this.socket?.connected) {
      if (s.connection !== 'offline' && !this.socket?.connected) notify(tr('Not connected to the tutor API; using the offline demo teacher.'), 'warn');
      return this.localAsk(finalText, mode);
    }
    this.socket.emit(WS.ask, { text: finalText, mode, position: mode === 'followup' ? this.position() : undefined, requestId: String(Date.now()) });
  }

  /** Ask once the tutor API is joined (a question passed in from the home page arrives before the socket connects). */
  async askWhenReady(text: string) {
    if (get().connection !== 'offline') await this.whenJoined();
    if (!this.disposed) this.ask(text);
  }

  /** Start a fresh lesson on a new topic (ignores the current lesson). */
  askNew(text: string) {
    this.leaveCourse();
    this.engine.stop();
    set({ lessonId: null, events: [], timeline: buildTimeline([]) });
    this.ask(text);
  }

  control(cmd: ControlCommand) {
    const e = this.engine;
    const st = e.status;
    if (st === 'listening') e.pttCancel();
    switch (cmd) {
      case 'repeat':
        return e.repeat();
      case 'back':
        e.prev();
        return e.status === 'paused' ? e.resume() : undefined;
      case 'next':
        e.next();
        return e.status === 'paused' ? e.resume() : undefined;
      case 'slower':
        return this.setSpeed(get().settings.speed - 0.25);
      case 'faster':
        return this.setSpeed(get().settings.speed + 0.25);
      case 'pause':
        return e.pause();
      case 'continue':
        return st === 'resumePrompt' || e.status === 'resumePrompt' ? e.continueLesson() : e.play();
      case 'stop':
        return e.stop();
    }
  }

  cancelGeneration() {
    const id = get().lessonId;
    if (id && this.socket?.connected) this.socket.emit(WS.cancel, { lessonId: id });
    this.localRun?.cancel();
  }

  continueGenerating(lessonId: string) {
    if (!this.socket?.connected) return;
    set({ generating: true });
    this.socket.emit(WS.continue, { lessonId });
  }

  /* ------------------------------------------------------- push to talk */

  pttDown() {
    if (this.voice.isActive) return;
    this.engine.pttDown();
    set((s) => ({ voice: { ...s.voice, active: true, partial: '', error: null } }));
    if (!this.voice.start()) {
      set((s) => ({ voice: { ...s.voice, active: false } }));
      this.engine.pttCancel();
    } else void this.mic.start();
  }

  pttUp() {
    if (this.voice.isActive) this.voice.stop();
  }

  pttCancelNow() {
    if (this.voice.isActive) this.voice.cancel();
  }

  private onTranscript(text: string, lowConfidence: boolean) {
    this.mic.stop();
    set((s) => ({ voice: { ...s.voice, active: false, partial: '' } }));
    if (!text) {
      // nothing said: resume immediately, silently
      if (this.engine.status === 'listening') this.engine.pttCancel();
      return;
    }
    if (lowConfidence && !matchControlCommand(text)) {
      // garbled: let the user edit before sending
      set((s) => ({ voice: { ...s.voice, editable: text } }));
      if (this.engine.status === 'listening') this.engine.pttCancel();
      this.engine.pause();
      return;
    }
    this.ask(text);
  }

  /* ------------------------------------------------------------ lessons */

  async openLesson(id: string, resume: boolean, opts: { autoplay?: boolean; inCourse?: boolean } = {}) {
    if (!opts.inCourse) this.leaveCourse();
    this.localRun?.cancel();
    try {
      const { lesson, events } = await api.lesson(id);
      if (this.disposed) return; // the classroom closed while this loaded
      const tl = buildTimeline(dedupeBySeq(events));
      set({ source: 'socket', lessonId: id, events: dedupeBySeq(events), timeline: tl, generating: lesson.status === 'generating', error: null });
      if (!opts.inCourse) this.syncUrl();
      let startAt: Position | undefined;
      if (resume && lesson.lastPosition?.step) {
        const idx = tl.items.findIndex((i) => i.kind === 'step' && i.step.id === lesson.lastPosition!.step);
        if (idx >= 0) startAt = { index: idx, chunk: -1 };
      }
      this.engine.load(tl, { generating: lesson.status === 'generating', startAt, autoplay: !!opts.autoplay });
      if (this.socket?.connected) this.socket.emit(WS.join, { sessionId: localStorage.getItem(SESSION_KEY) ?? undefined, lessonId: id, lastSeq: tl.lastSeq });
      if (lesson.status === 'incomplete') {
        notify(tr('This lesson was interrupted before it finished.'), 'warn', { label: tr('Continue generating'), run: () => this.continueGenerating(id) }, 12000);
      }
    } catch (e) {
      notify(tr('Could not open the lesson: {error}', { error: (e as Error).message }), 'error');
    }
  }

  /* ------------------------------------------------------------ courses */

  /** Resolves true once the socket has joined the session (courses need the API). */
  private whenJoined(timeoutMs = 8000): Promise<boolean> {
    if (this.joined && this.socket?.connected) return Promise.resolve(true);
    if (get().connection === 'offline') return Promise.resolve(false);
    return new Promise((resolve) => {
      const t = setTimeout(() => resolve(false), timeoutMs);
      this.joinWaiters.push(() => {
        clearTimeout(t);
        resolve(true);
      });
    });
  }

  /** Play a course class: replayed if it was generated before, otherwise written now (or picked up from the prefetch). */
  async openClass(courseId: string, classId?: string, opts: { regenerate?: boolean } = {}) {
    let course;
    try {
      course = await api.course(courseId);
    } catch (e) {
      notify(tr('Could not open the course: {error}', { error: (e as Error).message }), 'error');
      return;
    }
    if (this.disposed) return;
    const cls = classId ? course.classes.find((c) => c.id === classId) : (resumeClass(course) ?? course.classes[0]);
    if (!cls) {
      set({ course });
      notify(course.status === 'planning' ? tr('The plan is still being written.') : tr('This course has no classes yet.'), 'warn');
      return;
    }
    this.localRun?.cancel();
    this.engine.stop();
    set({ course, classId: cls.id, classLessonId: null, openingClass: cls.id, error: null, source: 'socket' });
    this.syncUrl(course.id, cls.id);
    if (!(await this.whenJoined())) {
      if (this.disposed) return; // a controller thrown away (e.g. a dev double mount) stays quiet
      set({ openingClass: null });
      notify(tr('Courses need the tutor API, which is not reachable.'), 'error');
      return;
    }
    let res: ClassOpenResult;
    try {
      res = await this.socket!.timeout(20000).emitWithAck(COURSE_WS.openClass, { courseId: course.id, classId: cls.id, regenerate: opts.regenerate });
    } catch {
      res = { ok: false, code: 'timeout', message: tr('The tutor API did not answer.') };
    }
    if (this.disposed || get().classId !== cls.id) return; // closed, or another class was opened meanwhile
    if (!res.ok) {
      set({ openingClass: null });
      notify(res.message, 'error', { label: tr('Retry'), run: () => void this.openClass(course.id, cls.id) });
      return;
    }
    set({ classLessonId: res.lessonId });
    // loads whatever is persisted and rejoins with lastSeq, so nothing streamed meanwhile is missed
    await this.openLesson(res.lessonId, res.mode === 'cached', { autoplay: true, inCourse: true });
    set({ openingClass: null });
    void this.refreshCourse();
  }

  /** Section writing finished (or failed) for the course on screen: refresh it, and start a class that was waiting on it. */
  private onCourseStatus(m: CourseStatusMessage) {
    const c = get().course;
    if (!c || c.id !== m.courseId || !m.sectionId) return;
    if (m.state === 'thinking') {
      set({ course: { ...c, sections: c.sections.map((x) => (x.id === m.sectionId ? { ...x, state: 'planning' as const } : x)) } });
      return;
    }
    if (m.state === 'streaming') return;
    void this.refreshCourse().then(() => {
      const w = this.waitingSection;
      if (w && w.sectionId === m.sectionId) {
        this.waitingSection = null;
        const first = get().course?.classes.find((x) => x.sectionId === m.sectionId);
        if (first) void this.openClass(w.courseId, first.id);
        else {
          set({ openingClass: null });
          notify(m.error?.message ?? tr('Could not write the classes of this section.'), 'error', { label: tr('Try again'), run: () => void this.openSection(w.courseId, w.sectionId) });
        }
      }
    });
  }

  private waitingSection: { courseId: string; sectionId: string } | null = null;

  /** Write a section's classes now (from the Course tab). */
  async prepareSection(courseId: string, sectionId: string) {
    if (!(await this.whenJoined())) return this.disposed ? undefined : notify(tr('Courses need the tutor API, which is not reachable.'), 'error');
    const r = await this.socket!.timeout(15000).emitWithAck(COURSE_WS.section, { courseId, sectionId }).catch(() => null);
    if (!r?.ok) notify(r?.message ?? tr('The tutor API did not answer.'), 'error');
    void this.refreshCourse();
  }

  /** Start a section: open its first class, writing the section's classes first if needed. */
  async openSection(courseId: string, sectionId: string) {
    const course = get().course?.id === courseId ? get().course! : await api.course(courseId).catch(() => null);
    if (!course) return;
    const first = course.classes.find((x) => x.sectionId === sectionId);
    if (first) return this.openClass(courseId, first.id);
    this.waitingSection = { courseId, sectionId };
    this.engine.stop();
    set({ course, openingClass: `section:${sectionId}` });
    await this.prepareSection(courseId, sectionId);
  }

  async refreshCourse() {
    const c = get().course;
    if (!c) return;
    try {
      const fresh = await api.course(c.id);
      if (get().course?.id === fresh.id) set({ course: fresh });
    } catch {
      /* keep the old copy */
    }
  }

  /** Back to quick classes (a new question, a demo, a library lesson). */
  leaveCourse() {
    if (!get().course) return;
    set({ course: null, classId: null, classLessonId: null, openingClass: null });
    this.syncUrl(undefined, undefined, true); // what comes next (a question, a lesson) sets its own URL
  }

  /** Keep the address bar on what is showing (a class, or a quick lesson), so coming back or reloading reopens it. */
  private syncUrl(courseId?: string, classId?: string, plain = false) {
    if (typeof window === 'undefined' || this.disposed || window.location.pathname !== '/learn') return;
    const lessonId = plain ? null : get().lessonId;
    const url = courseId
      ? `/learn?course=${encodeURIComponent(courseId)}&class=${encodeURIComponent(classId ?? '')}`
      : lessonId && !lessonId.startsWith('demo-')
        ? `/learn?lesson=${encodeURIComponent(lessonId)}&resume=1`
        : '/learn';
    if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, '', url);
  }

  /** Report the class done when the player finishes it; ask for the next class to be prepared halfway through. */
  private courseTick(player: { finished: boolean; pos: { index: number } }) {
    const s = get();
    if (!s.course || !s.classId || !s.classLessonId || s.lessonId !== s.classLessonId || s.source !== 'socket') return;
    const key = s.classLessonId;
    const items = s.timeline.items.length;
    if (!this.prefetched.has(key) && s.timeline.end && !s.generating && items > 0 && player.pos.index >= Math.floor(items / 2)) {
      this.prefetched.add(key);
      if (s.settings.prefetchNextClass && this.socket?.connected) this.socket.emit(COURSE_WS.prefetch, { courseId: s.course.id, classId: s.classId });
    }
    if (player.finished && s.timeline.end && !this.completed.has(key)) {
      this.completed.add(key);
      const { course, classId } = s;
      void api
        .completeClass(course.id, classId)
        .then((r) => {
          if (get().course?.id === course.id) set({ course: r.course });
        })
        .catch(() => this.completed.delete(key));
    }
  }

  /* -------------------------------------------- offline demo (fixtures) */

  /** Play a hand-written fixture through the real stream processor, line by line. */
  startDemo(id: FixtureId) {
    this.leaveCourse();
    this.localRun?.cancel();
    this.engine.stop();
    const lessonId = `demo-${id}-${Date.now().toString(36)}`;
    set({ source: 'local', error: null, metrics: { askAt: Date.now() } });
    this.setEvents(lessonId, [], true);
    this.engine.load(get().timeline, { generating: true, autoplay: true });
    this.streamLocal(lessonId, fixtures[id].ndjson, {});
  }

  private localAsk(text: string, mode: 'new' | 'followup') {
    const s = get();
    if (mode === 'new' || !s.lessonId) {
      const pick = teachingLanguage(s.settings.language).family !== 'en' ? 'dns-hi' : pickFixture(text);
      return this.startDemo(pick);
    }
    const isChat = /^(hi|hello|hey|thanks|thank you|how are you)/i.test(text);
    const hindi = teachingLanguage(s.settings.language).family !== 'en';
    const fx = isChat ? fixtures['chat-hello'] : fixtures[hindi ? 'aside-hi' : 'aside-why'];
    const tl = s.timeline;
    const existing = {
      stepIds: s.events.flatMap((e) => (e.t === 'step' ? [e.id] : [])),
      sceneIds: tl.scenes.map((x) => x.id),
      asideIds: tl.asides.map((a) => a.id),
      hasLessonStart: !!tl.start,
      sceneCount: tl.scenes.length,
    };
    const pos = this.position();
    this.streamLocal(s.lessonId, fx.ndjson, { expect: 'aside', startSeq: tl.lastSeq + 1, existing, position: pos?.scene && pos.step ? { scene: pos.scene, step: pos.step } : undefined });
  }

  private streamLocal(lessonId: string, ndjson: string, opts: Omit<ConstructorParameters<typeof StreamProcessor>[0], 'lessonId'>) {
    const proc = new StreamProcessor({ lessonId, ...opts, log: (lvl, m, d) => lvl === 'warn' && console.info('[stream]', m, d ?? '') });
    const lines = ndjson.split('\n').map((l) => l + '\n');
    let cancelled = false;
    const run = { cancel: () => (cancelled = true) };
    this.localRun = run;
    set({ generating: true });
    const delay = () => get().settings.mockDelayMs;
    const append = (evs: LessonEvent[]) => {
      if (cancelled || get().lessonId !== lessonId) return;
      if (evs.length) this.setEvents(lessonId, [...get().events, ...evs], true);
    };
    void (async () => {
      await new Promise((r) => setTimeout(r, Math.min(900, delay() * 3))); // "thinking"
      for (const line of lines) {
        if (cancelled) return;
        // stream each line in a few pieces to exercise the line splitter
        const cut = Math.floor(line.length / 2);
        append(proc.push(line.slice(0, cut)));
        append(proc.push(line.slice(cut)));
        await new Promise((r) => setTimeout(r, delay()));
      }
      append(proc.end());
      if (!cancelled && get().lessonId === lessonId) this.setEvents(lessonId, get().events, false);
      if (this.localRun === run) this.localRun = null;
    })();
  }

  /* ----------------------------------------------------------- settings */

  private ttsConfig(): TtsConfig {
    const s = get().settings;
    return {
      provider: get().connection === 'offline' ? 'browser' : s.ttsProvider,
      voice: s.voice,
      hindiVoice: s.hindiVoice,
      speed: s.speed,
      // a lesson is spoken in the language it was taught in; otherwise the selected language
      // (the voice language for text without Devanagari: Indian English for Hinglish's romanized board text)
      lang: teachingLanguage(get().timeline.start?.language ?? s.language).speech,
      pronunciations: s.pronunciations,
      muted: get().muted,
    };
  }

  private loadLocalSettings(): Settings | null {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return null;
      const r = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...JSON.parse(raw) });
      return r.success ? r.data : null;
    } catch {
      return null;
    }
  }

  async updateSettings(patch: SettingsPatch) {
    const next = { ...get().settings, ...patch };
    set({ settings: next });
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    if (get().connection !== 'offline') {
      try {
        set({ settings: { ...DEFAULT_SETTINGS, ...(await api.saveSettings(patch)) } });
      } catch (e) {
        notify(tr('Settings not saved on the server: {error}', { error: (e as Error).message }), 'warn');
      }
    }
  }

  /** Switch the teaching language. Applies from the next question; a playing lesson keeps its language. */
  setLanguage(code: string) {
    const lang = teachingLanguage(code);
    if (lang.code === teachingLanguage(get().settings.language).code) return;
    void this.updateSettings({ language: lang.code });
    const playing = !!get().timeline.start;
    // the message is app text, so it is in the app language whatever the teaching language
    const language = getUiLanguage() === 'hi' ? lang.native : lang.label;
    notify(
      playing ? tr('The teacher will teach in {language} from your next question.', { language }) : tr('The teacher will teach in {language}.', { language }),
      'info',
      undefined,
      3000,
    );
  }

  toggleMute() {
    const muted = !get().muted;
    set({ muted });
    this.engine.speedChanged(); // restart the current chunk with (or without) sound
    notify(muted ? tr('Muted: captions only') : tr('Sound on'), 'info', undefined, 1500);
  }

  setSpeed(speed: number) {
    const v = Math.round(Math.max(SPEED_MIN, Math.min(SPEED_MAX, speed)) * 100) / 100;
    if (Math.abs(v - get().settings.speed) < 0.001) {
      notify(tr('Speed {x}×', { x: v }), 'info', undefined, 1500); // already at the limit
      return;
    }
    void this.updateSettings({ speed: v });
    this.engine.speedChanged();
    notify(tr('Speed {x}×', { x: v }), 'info', undefined, 1500);
  }
}

function pickFixture(text: string): FixtureId {
  const t = text.toLowerCase();
  if (/binary|search|algorithm/.test(t)) return 'binary-search';
  if (/pythag|triangle|hypotenuse/.test(t)) return 'pythagoras';
  if (/rest|graphql|api/.test(t)) return 'rest-vs-graphql';
  if (/tour|component|demo/.test(t)) return 'components-tour';
  if (/broken|malformed/.test(t)) return 'broken';
  return 'dns';
}
