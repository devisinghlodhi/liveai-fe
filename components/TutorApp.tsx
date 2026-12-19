'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Settings as SettingsIcon, Wifi, WifiOff, Volume2, VolumeX, Captions as CaptionsIcon, PanelRightClose, PanelRightOpen } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { StepItem } from '@liveai/protocol';
import { BoardTracker, emptyBoard, type BoardState } from '@/lib/board';
import { TutorController } from '@/lib/controller';
import { useTutor } from '@/lib/store';
import { Stage } from './stage/Stage';
import { Captions, CheckCard, Notices } from './ui/controls';
import { PlayerDock, useAutoHide } from './ui/dock';
import { DebugOverlay, SidePanel } from './ui/panels';
import { LanguageSwitch } from './ui/LanguageSwitch';
import { CourseBar } from './course/CourseBar';
import { CoursePanel } from './course/CoursePanel';
import { NextClassCard } from './course/NextClassCard';
import { StartChoice } from './course/StartChoice';

const isTyping = (t: EventTarget | null) => t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);

export default function TutorApp({ initialLesson, initialCourse, initialClass, initialSection, resume, debug }: { initialLesson?: string; initialCourse?: string; initialClass?: string; initialSection?: string; resume?: boolean; debug?: boolean }) {
  const ctl = useRef<TutorController | null>(null);
  const focusAsk = useRef<(() => void) | null>(null);
  const [ready, setReady] = useState(false);
  const [panel, setPanel] = useState(true);
  const s = useTutor();
  const { player, timeline, settings } = s;

  useEffect(() => {
    const c = new TutorController();
    ctl.current = c;
    void c.init().then(() => {
      setReady(true);
      if (initialCourse && initialSection) void c.openSection(initialCourse, initialSection);
      else if (initialCourse) void c.openClass(initialCourse, initialClass || undefined);
      else if (initialLesson) void c.openLesson(initialLesson, !!resume);
    });
    return () => c.dispose();
  }, [initialLesson, initialCourse, initialClass, initialSection, resume]);
  const [hideNext, setHideNext] = useState<string | null>(null);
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
  const needsStart = ready && player.needsGesture;

  /* ------------------------------------------------- floating controls */
  const stageArea = useRef<HTMLDivElement>(null);
  const askInput = useRef<HTMLInputElement>(null);
  const [overDock, setOverDock] = useState(false);
  const [dockFocus, setDockFocus] = useState(false);
  const watching = status === 'playing' || status === 'buffering';
  const showingNext = inClass && player.finished && !!timeline.end && hideNext !== s.classId;
  // the full controls stay up whenever there is something to do with them
  const pinned = !hasLesson || !watching || overDock || dockFocus || s.voice.active || !!s.error || showingNext || needsStart;
  const dock = useAutoHide(stageArea, pinned);
  const wakeDock = dock.wake;
  useEffect(() => {
    focusAsk.current = () => {
      wakeDock();
      requestAnimationFrame(() => askInput.current?.focus());
    };
  }, [wakeDock]);

  const overlay = (
    <>
      <AnimatePresence>{player.check && status === 'checking' && c && <CheckCard key="check" check={player.check} result={player.checkResult} onAnswer={(a) => c.engine.answerCheck(a)} onSkip={() => c.engine.skipCheck()} />}</AnimatePresence>
      <AnimatePresence>
        {status === 'resumePrompt' && c && (
          <motion.div key="resume" className="absolute bottom-[190px] left-10 flex items-center gap-4 rounded-2xl bg-black/60 px-6 py-4 text-[24px] text-white" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            <span className="font-hand">Shall we continue?</span>
            <button className="rounded-xl bg-[var(--hl)] px-5 py-2 font-semibold text-black" onClick={() => c.engine.continueLesson()}>
              Continue
            </button>
            <span className="text-[16px] text-white/60">or ask another question</span>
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
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)]" />
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)] [animation-delay:120ms]" />
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)] [animation-delay:240ms]" />
            <span className="ml-2">Preparing the next section</span>
          </div>
          <div className="font-hand text-[26px] text-[var(--ink-soft)]">{s.course?.sections.find((x) => `section:${x.id}` === s.openingClass)?.title}</div>
        </div>
      )}
      {status === 'thinking' && !showAside && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="font-hand flex items-center gap-3 text-[34px] text-[var(--ink-soft)]">
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)]" />
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)] [animation-delay:120ms]" />
            <span className="inline-block h-3 w-3 animate-bounce rounded-full bg-[var(--hl)] [animation-delay:240ms]" />
            <span className="ml-2">{player.thinkingSince && Date.now() - player.thinkingSince > 8000 ? 'Still thinking…' : 'Thinking'}</span>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="flex h-dvh flex-col gap-3 p-3">
      <header className="flex items-center gap-3 px-1">
        <div className="font-chalk text-3xl leading-none text-[var(--accent)]">AI Visual Tutor</div>
        <StatusPill onMute={() => ctl.current?.toggleMute()} />
        {inClass && <CourseBar course={s.course!} classId={s.classId!} />}
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2">
            <LanguageSwitch value={settings.language} onChange={(code) => ctl.current?.setLanguage(code)} />
          </span>
          <Link href="/library" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]">
            <BookOpen size={16} /> Library
          </Link>
          <Link href="/settings" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]">
            <SettingsIcon size={16} /> Settings
          </Link>
          <button onClick={() => setPanel((p) => !p)} className="rounded-lg p-2 text-[var(--muted)] hover:bg-[var(--panel)]" aria-label="Toggle side panel">
            {panel ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
          </button>
        </div>
      </header>

      {s.connection === 'taken_over' && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-500/40 bg-amber-950/60 px-4 py-2 text-sm">
          Opened in another tab. <button className="underline" onClick={() => { useTutor.setState({ connection: 'connecting' }); c?.reconnect(); }}>Use it here</button>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-3">
        <main className="flex min-w-0 flex-1 flex-col gap-2">
          <div ref={stageArea} className={`relative min-h-0 flex-1 ${dock.visible ? '' : 'cursor-none'}`}>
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
            />
            <motion.div className="pointer-events-none absolute inset-x-0 z-20" animate={{ bottom: dock.visible && hasLesson ? 132 : 72 }} transition={{ duration: 0.25 }}>
              <Captions player={player} show={settings.captions} />
            </motion.div>
            {!needsStart && (
              <PlayerDock
                visible={dock.visible}
                player={player}
                timeline={timeline}
                speed={settings.speed}
                captions={settings.captions}
                generating={s.generating}
                hasLesson={hasLesson}
                inputRef={askInput}
                onHover={setOverDock}
                onFocusWithin={setDockFocus}
                onWake={dock.wake}
                onToggle={() => c?.engine.togglePlay()}
                onPrev={() => c?.engine.prev()}
                onNext={() => c?.engine.next()}
                onRestart={() => c?.engine.seek(0)}
                onSpeed={(v) => c?.setSpeed(v)}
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
                  <StartChoice
                    language={settings.language}
                    onLanguage={(code) => c.setLanguage(code)}
                    onQuick={() => void c.engine.unlock()}
                    onContinue={(id) => {
                      void c.engine.unlock();
                      void c.openClass(id);
                    }}
                    course={s.course}
                    classId={s.classId}
                    connected={s.connection === 'connected'}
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
              timeline={timeline} player={player} onSeek={(i) => c?.engine.seek(i)} onDemo={(id) => { void c?.engine.unlock(); c?.startDemo(id); }} />
          </div>
        )}
      </div>
      <Notices />
      {debug && <DebugOverlay metrics={s.metrics} player={player} board={board} />}
    </div>
  );
}

function EmptyBoard() {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-6 text-[var(--ink)]">
      <div className="font-chalk text-[88px] leading-none">What shall we learn today?</div>
      <div className="font-hand text-[30px] text-[var(--ink-soft)]">Hold Space and ask out loud, or type below. Try “Explain how DNS works”.</div>
    </div>
  );
}

function StatusPill({ onMute }: { onMute: () => void }) {
  const muted = useTutor((s) => s.muted);
  const connection = useTutor((s) => s.connection);
  const ttsMode = useTutor((s) => s.ttsMode);
  const gen = useTutor((s) => s.gen);
  const status = useTutor((s) => s.player.status);
  const source = useTutor((s) => s.source);
  const connected = connection === 'connected';
  return (
    <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
      <span className={`flex items-center gap-1 rounded-full px-2 py-1 ${connected ? 'bg-emerald-900/40 text-emerald-300' : 'bg-[var(--panel)]'}`} title={connection === 'offline' ? 'The tutor API is not running; demo lessons work offline.' : connection}>
        {connected ? <Wifi size={12} /> : <WifiOff size={12} />}
        {connected ? (source === 'local' ? 'demo' : (gen?.provider ?? 'connected')) : connection === 'offline' ? 'offline demo' : connection}
      </span>
      <button onClick={onMute} className="flex items-center gap-1 rounded-full bg-[var(--panel)] px-2 py-1 hover:text-[var(--text)]" title={muted ? 'Unmute (M)' : 'Mute (M)'}>
        {muted ? <VolumeX size={12} /> : ttsMode === 'captions' ? <CaptionsIcon size={12} /> : <Volume2 size={12} />}
        {muted ? 'muted' : ttsMode === 'server' ? 'natural voice' : ttsMode === 'browser' ? 'browser voice' : 'captions only'}
      </button>
      <span className="rounded-full bg-[var(--panel)] px-2 py-1">{status}</span>
    </div>
  );
}
