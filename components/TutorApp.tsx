'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, BookOpen, Settings as SettingsIcon, Wifi, WifiOff, Volume2, VolumeX, Captions as CaptionsIcon, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StepItem } from '@liveai/protocol';
import { BoardTracker, emptyBoard, type BoardState } from '@/lib/board';
import { TutorController } from '@/lib/controller';
import { useTutor } from '@/lib/store';
import { setUiLanguage, useT } from '@/lib/i18n';
import { Stage } from './stage/Stage';
import { Captions, CheckCard, Notices } from './ui/controls';
import { PlayerDock, useAutoHide, useHoverReveal } from './ui/dock';
import { DebugOverlay, SidePanel } from './ui/panels';
import { LanguageSwitch } from './ui/LanguageSwitch';
import { CourseBar } from './course/CourseBar';
import { CoursePanel } from './course/CoursePanel';
import { NextClassCard } from './course/NextClassCard';
import { StartGate } from './course/StartChoice';
import { Orb, type OrbState } from './ui/orb';
import { meterHub } from '@/lib/ui/meter';

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

export default function TutorApp({ initialLesson, initialCourse, initialClass, initialSection, initialAsk, resume, debug }: { initialLesson?: string; initialCourse?: string; initialClass?: string; initialSection?: string; initialAsk?: string; resume?: boolean; debug?: boolean }) {
  const ctl = useRef<TutorController | null>(null);
  const focusAsk = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);
  const [pendingAsk, setPendingAsk] = useState<string | null>(null);
  const [panel, setPanel] = useState(true);
  const s = useTutor();
  const { player, timeline, settings } = s;
  const t = useT();
  // the app language comes with the server settings once they load
  useEffect(() => setUiLanguage(settings.uiLanguage), [settings.uiLanguage]);

  /** The page was opened to play a class or lesson (for the Start button when sound is blocked). */
  const [opening, setOpening] = useState(false);
  useEffect(() => {
    // What to open comes from the address bar, not only the props: Next keeps a visited classroom alive (hidden)
    // and shows it again with its first props, while the URL has moved on (a question already asked, a lesson
    // opened since). Reading the URL means coming back never re-asks an old question or reopens an old class.
    const props = { course: initialCourse, cls: initialClass, section: initialSection, lesson: initialLesson, ask: initialAsk, resume: !!resume };
    const sp = window.location.pathname === '/learn' ? new URLSearchParams(window.location.search) : null;
    const want = sp
      ? { course: sp.get('course') ?? undefined, cls: sp.get('class') ?? undefined, section: sp.get('section') ?? undefined, lesson: sp.get('lesson') ?? undefined, ask: sp.get('ask') ?? undefined, resume: sp.get('resume') === '1' }
      : props;
    const c = new TutorController(); // starts with a clean classroom (no lesson or course left from last time)
    ctl.current = c;
    meterHub.setSource((bars) => c.meter(bars));
    void c.init().then(async () => {
      // arriving from the home page counts as a click, so sound can usually start without another one
      const active = typeof navigator !== 'undefined' && navigator.userActivation?.hasBeenActive;
      const unlocked = active ? await Promise.race([c.engine.unlock(), new Promise<boolean>((r) => setTimeout(() => r(false), 800))]) : false;
      if (c !== ctl.current || c.isDisposed) return;
      if (want.course && want.section) void c.openSection(want.course, want.section);
      else if (want.course) void c.openClass(want.course, want.cls || undefined);
      // a saved lesson starts by itself when sound is allowed; otherwise the Start button plays it
      else if (want.lesson) void c.openLesson(want.lesson, want.resume, { autoplay: unlocked });
      if (want.ask) {
        // the question from the home page always starts a new lesson; drop it from the URL so it is asked once
        window.history.replaceState(null, '', '/learn');
        if (unlocked) void c.askWhenReady(want.ask);
        else setPendingAsk(want.ask);
      }
      setOpening(!!(want.course || want.lesson));
      setReady(true);
    });
    return () => {
      meterHub.setSource(null);
      c.dispose();
    };
  }, [initialLesson, initialCourse, initialClass, initialSection, initialAsk, resume]);
  const [hideNext, setHideNext] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const inClass = !!s.course && !!s.classId && !!s.classLessonId && s.lessonId === s.classLessonId;

  /* ---------------------------------------------------------------- board */
  const mainTracker = useMemo(() => new BoardTracker(), [s.lessonId]); // eslint-disable-line react-hooks/exhaustive-deps
  const asideTracker = useMemo(() => new BoardTracker(() => ({ ...emptyBoard('full'), sceneId: 'aside' })), [player.track, s.lessonId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mainPos = player.track === 'main' ? player.pos : (player.mainPos ?? player.pos);
  const board: BoardState = useMemo(() => mainTracker.at(timeline.items, mainPos), [mainTracker, timeline.items, mainPos]);
  const asideTrack = player.track !== 'main' ? timeline.asides.find((a) => a.id === player.track) : undefined;
  const asideBoard = useMemo(() => (asideTrack ? asideTracker.at(asideTrack.items, player.pos) : null), [asideTracker, asideTrack, player.pos]);
  const showAside = !!asideTrack && (asideBoard?.order.length ?? 0) > 0;

  // non-sequential jumps (seek) rebuild the frame instantly instead of re-animating everything
  const lastPos = useRef(mainPos);
  const instant = mainPos.index !== lastPos.current.index && mainPos.index !== lastPos.current.index + 1;
  useEffect(() => {
    lastPos.current = mainPos;
  }, [mainPos]);

  const narrations = useMemo(() => {
    const m = new Map<string, string>();
    for (const it of [...timeline.items, ...timeline.asides.flatMap((a) => a.items)]) if (it.kind === 'step') m.set((it as StepItem).step.id, it.step.narration);
    return m;
  }, [timeline]);

  /* ------------------------------------------------------------- keyboard */
  useEffect(() => {
    let spaceDown = false;
    const down = (e: KeyboardEvent) => {
      const c = ctl.current;
      if (!c || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat && !spaceDown) {
          spaceDown = true;
          void c.engine.unlock();
          c.pttDown();
        }
        return;
      }
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === 'k') c.engine.togglePlay();
      else if (k === 'j') c.engine.prev();
      else if (k === 'l') c.engine.next();
      else if (k === '+' || k === '=') c.setSpeed(useTutor.getState().settings.speed + 0.25);
      else if (k === '-' || k === '_') c.setSpeed(useTutor.getState().settings.speed - 0.25);
      else if (k === 'c') void c.updateSettings({ captions: !useTutor.getState().settings.captions });
      else if (k === 'm') c.toggleMute();
      else if (k === 'escape') c.pttCancelNow();
      else if (k === '/') {
        e.preventDefault();
        focusAsk.current?.();
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space' && spaceDown) {
        spaceDown = false;
        ctl.current?.pttUp();
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const c = ctl.current;
  const hasLesson = timeline.items.length > 0;
  const status = player.status;
  const orbState: OrbState = s.voice.active
    ? 'listening'
    : s.connection === 'offline' && s.source !== 'local'
      ? 'offline'
      : status === 'thinking'
        ? 'thinking'
        : status === 'buffering'
          ? 'buffering'
          : status === 'playing'
            ? 'speaking'
            : 'idle';
  // a click is needed only when the page was opened to play something and the browser still blocks sound
  const needsStart = ready && player.needsGesture && (!!pendingAsk || opening);

  /* ------------------------------------------------- floating controls */
  const stageArea = useRef<HTMLDivElement>(null);
  const askInput = useRef<HTMLInputElement>(null);
  const [dockFocus, setDockFocus] = useState(false);
  const reveal = useHoverReveal();
  const watching = status === 'playing' || status === 'buffering';
  const showingNext = inClass && player.finished && !!timeline.end && hideNext !== s.classId;
  // the full controls stay up whenever there is something to do with them; otherwise they open only for the
  // dock itself (pointer over it, or focus inside it) and fold back a moment after the pointer leaves
  const pinned = !hasLesson || !watching || dockFocus || menuOpen || s.voice.active || !!s.error || showingNext || needsStart;
  const dockOpen = pinned || reveal.open;
  // the pointer itself still hides after a while without moving over the board, like a video player
  const pointer = useAutoHide(stageArea, dockOpen);
  const wakeDock = reveal.wake;
  useEffect(() => {
    focusAsk.current = () => {
      wakeDock();
      requestAnimationFrame(() => askInput.current?.focus());
    };
  }, [wakeDock]);

  const overlay = (
    <>
      <AnimatePresence>{player.check && status === 'checking' && c && <CheckCard key="check" check={player.check} result={player.checkResult} language={timeline.start?.language ?? settings.language} onAnswer={(a) => c.engine.answerCheck(a)} onSkip={() => c.engine.skipCheck()} />}</AnimatePresence>
      <AnimatePresence>
        {status === 'resumePrompt' && c && (
          <motion.div key="resume" className="absolute bottom-[190px] left-10 flex items-center gap-4 rounded-3xl border border-white/15 bg-black/55 px-6 py-4 text-[24px] text-white backdrop-blur-md" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <Orb state="idle" size={34} live={false} />
            <span className="font-hand">{t('Shall we continue?')}</span>
            <button className="btn-primary px-5 py-2" onClick={() => c.engine.continueLesson()}>
              {t('Continue')}
            </button>
            <span className="text-[16px] text-white/60">{t('or ask another question')}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showingNext && c && (
          <NextClassCard course={s.course!} classId={s.classId!} onOpen={(id) => void c.openClass(s.course!.id, id)} onOpenSection={(id) => void c.openSection(s.course!.id, id)} onClose={() => setHideNext(s.classId)} />
        )}
      </AnimatePresence>
      {!hasLesson && status !== 'thinking' && !s.openingClass && <EmptyBoard />}
      {s.openingClass?.startsWith('section:') && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--board)]">
          <div className="font-hand flex items-center gap-3 text-[34px] text-[var(--ink-soft)]">
            <Orb state="thinking" size={44} />
            <span className="text-shimmer ml-2">{t('Preparing the next section')}</span>
          </div>
          <div className="font-hand text-[26px] text-[var(--ink-soft)]">{s.course?.sections.find((x) => `section:${x.id}` === s.openingClass)?.title}</div>
        </div>
      )}
      {status === 'thinking' && !showAside && (
        <ThinkingState
          empty={board.order.length === 0}
          label={
            player.thinkingSince && Date.now() - player.thinkingSince > 8000 && s.events.length === 0
              ? t('Still thinking…')
              : s.events.length === 0
                ? t('Planning the lesson…')
                : t('Preparing the voice…')
          }
        />
      )}
    </>
  );

  return (
    <div className="flex h-dvh flex-col gap-3 p-3">
      <header className="flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-white/[0.025] px-2 py-1.5 backdrop-blur-md">
        <Link href="/" className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]" title={t('Back to the home page')}>
          <ArrowLeft size={16} /> {t('Home')}
        </Link>
        <div className="font-chalk text-3xl leading-none text-[var(--accent)]">AI Visual Tutor</div>
        <span className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white/[0.03] py-1 pl-1.5 pr-3 text-xs">
          <Orb state={orbState} size={18} />
          <span className={orbState === 'idle' ? 'text-[var(--muted)]' : orbState === 'listening' ? 'text-[var(--accent)]' : 'text-ai font-medium'}>{t(ORB_LABEL[orbState])}</span>
        </span>
        <StatusPill onMute={() => ctl.current?.toggleMute()} />
        {inClass && <CourseBar course={s.course!} classId={s.classId!} />}
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2">
            <LanguageSwitch value={settings.language} onChange={(code) => ctl.current?.setLanguage(code)} />
          </span>
          <Link href="/library" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]">
            <BookOpen size={16} /> {t('Library')}
          </Link>
          <Link href="/settings" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]">
            <SettingsIcon size={16} /> {t('Settings')}
          </Link>
          <button onClick={() => setPanel((p) => !p)} className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel-2)]" aria-label={t('Toggle side panel')}>
            {panel ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
        </div>
      </header>

      {s.connection === 'taken_over' && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-950/60 px-4 py-2 text-sm">
          {t('Opened in another tab.')} <button className="underline" onClick={() => { useTutor.setState({ connection: 'connecting' }); c?.reconnect(); }}>{t('Use it here')}</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        <main className="flex min-w-0 flex-1 flex-col gap-2">
          <div ref={stageArea} className={`relative min-h-0 flex-1 ${pointer.visible ? '' : 'cursor-none'}`}>
            <Stage
              board={board}
              aside={showAside && asideBoard ? { board: asideBoard, reason: asideTrack!.start.reason } : null}
              theme={settings.theme}
              language={timeline.start?.language ?? settings.language}
              speed={settings.speed}
              instant={instant}
              buffering={status === 'buffering' && !!player.bufferingSince && Date.now() - player.bufferingSince > 400}
              narrationOf={(id) => narrations.get(id) ?? ''}
              onSuggest={(t) => c?.ask(t)}
              overlay={overlay}
              voice={status === 'playing' && !s.muted}
              scanning={status === 'thinking' || !!s.openingClass}
            />
            <motion.div className="pointer-events-none absolute inset-x-0 z-20" animate={{ bottom: dockOpen && hasLesson ? 132 : 72 }} transition={{ duration: 0.25 }}>
              <Captions player={player} show={settings.captions} />
            </motion.div>
            {!needsStart && (
              <PlayerDock
                visible={dockOpen}
                player={player}
                timeline={timeline}
                speed={settings.speed}
                captions={settings.captions}
                generating={s.generating}
                hasLesson={hasLesson}
                inputRef={askInput}
                onHover={(over, type) => (over ? reveal.enter() : reveal.leave(type))}
                onFocusWithin={setDockFocus}
                onWake={reveal.wake}
                onToggle={() => c?.engine.togglePlay()}
                onPrev={() => c?.engine.prev()}
                onNext={() => c?.engine.next()}
                onRestart={() => c?.engine.seek(0)}
                onSpeed={(v) => c?.setSpeed(v)}
                onMenu={setMenuOpen}
                voiceState={orbState}
                onCaptions={() => c?.updateSettings({ captions: !settings.captions })}
                onCancel={() => c?.cancelGeneration()}
                onStop={() => c?.engine.stop()}
                onSeek={(i) => c?.engine.seek(i)}
                onSend={(t) => {
                  void c?.engine.unlock();
                  c?.ask(t);
                }}
                onNew={(t) => {
                  void c?.engine.unlock();
                  c?.askNew(t);
                }}
                onPttDown={() => {
                  void c?.engine.unlock();
                  c?.pttDown();
                }}
                onPttUp={() => c?.pttUp()}
              />
            )}
            <AnimatePresence>
              {needsStart && c && (
                <motion.div key="start" className="absolute inset-0 z-10 flex items-center justify-center bg-black/55 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <StartGate
                    course={s.course}
                    classId={s.classId}
                    label={pendingAsk ?? timeline.start?.title ?? t('Start the lesson')}
                    onStart={() => {
                      void c.engine.unlock().then(() => {
                        // a class or lesson starts by itself once sound is allowed; a question is asked now
                        if (pendingAsk) void c.askWhenReady(pendingAsk);
                        else if (c.engine.snapshot().status === 'idle') c.engine.play();
                        setPendingAsk(null);
                      });
                    }}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>
        {panel && (
          <div className="hidden w-80 shrink-0 lg:block">
            <SidePanel
              course={s.course ? <CoursePanel course={s.course} classId={s.classId} opening={s.openingClass} onOpen={(id) => { void c?.engine.unlock(); void c?.openClass(s.course!.id, id); }} onOpenSection={(id) => { void c?.engine.unlock(); void c?.openSection(s.course!.id, id); }} /> : undefined}
              timeline={timeline} player={player} onSeek={(i) => c?.engine.seek(i)} />
          </div>
        )}
      </div>
      <Notices />
      {debug && <DebugOverlay metrics={s.metrics} player={player} board={board} />}
    </div>
  );
}

const ORB_LABEL: Record<OrbState, string> = {
  idle: 'Ready',
  thinking: 'Thinking',
  buffering: 'Preparing',
  speaking: 'Speaking',
  listening: 'Listening',
  offline: 'Offline',
};

/** The teacher preparing: a big orb on an empty board, or a small glass chip over a board that has content. */
function ThinkingState({ empty, label }: { empty: boolean; label: string }) {
  if (empty)
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-8">
        <Orb state="thinking" size={120} />
        <div className="text-shimmer font-hand text-[40px]">{label}</div>
      </div>
    );
  return (
    <div className="absolute inset-x-0 top-10 flex justify-center">
      <div className="flex items-center gap-4 rounded-full border border-white/15 bg-black/50 py-3 pl-4 pr-7 backdrop-blur-md">
        <Orb state="thinking" size={40} />
        <span className="text-shimmer font-hand text-[30px]">{label}</span>
      </div>
    </div>
  );
}

function EmptyBoard() {
  const t = useT();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 text-[var(--ink)]">
      <div className="font-chalk text-[88px] leading-none">{t('What shall we learn today?')}</div>
      <div className="font-hand text-[30px] text-[var(--ink-soft)]">{t('Hold Space and ask out loud, or type below. Try “Explain how DNS works”.')}</div>
    </div>
  );
}

function StatusPill({ onMute }: { onMute: () => void }) {
  const muted = useTutor((s) => s.muted);
  const connection = useTutor((s) => s.connection);
  const ttsMode = useTutor((s) => s.ttsMode);
  const gen = useTutor((s) => s.gen);
  const source = useTutor((s) => s.source);
  const connected = connection === 'connected';
  const t = useT();
  return (
    <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
      <span className={`flex items-center gap-1 rounded-full px-2 py-1 ${connected ? 'bg-emerald-900/40 text-emerald-300' : 'bg-[var(--panel)]'}`} title={connection === 'offline' ? t('The tutor API is not running; demo lessons work offline.') : t(connection)}>
        {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
        {connected ? (source === 'local' ? t('demo') : (gen?.provider ?? t('connected'))) : connection === 'offline' ? t('offline demo') : t(connection)}
      </span>
      <button onClick={onMute} className="flex items-center gap-1 rounded-full bg-[var(--panel)] px-2 py-1 hover:text-[var(--text)]" title={muted ? t('Unmute (M)') : t('Mute (M)')}>
        {muted ? <VolumeX size={12} /> : ttsMode === 'captions' ? <CaptionsIcon size={12} /> : <Volume2 size={12} />}
        {muted ? t('muted') : ttsMode === 'server' ? t('natural voice') : ttsMode === 'browser' ? t('browser voice') : t('captions only')}
      </button>
    </div>
  );
}
