'use client';

import Link from 'next/link';
import { ArrowLeft, BookOpen, Captions as CaptionsIcon, ChevronLeft, ChevronRight, Loader2, Maximize, MoreVertical, Pause, Play, RotateCcw, Settings as SettingsIcon, Volume2, VolumeX, Wifi, WifiOff, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { AskField, MicButton, SeekBar, useAsk } from './controls';
import { SpeedMenu, type DockProps } from './dock';
import { LanguageSwitch } from './LanguageSwitch';
import { Orb, type OrbState } from './orb';

/** The controls under the board on an upright phone: always there, large enough for a thumb. */
export function StackedControls({ asking, ...p }: DockProps & { /** a question card is up: on a short screen it needs the room */ asking?: boolean }) {
  const t = useT();
  const st = p.player.status;
  const playing = st === 'playing' || st === 'buffering';
  const ask = useAsk({ onSend: p.onSend, onNew: p.onNew, onOpen: () => {} });
  const btn = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text)] active:bg-white/10 disabled:opacity-30';
  return (
    <div className="relative z-30 flex shrink-0 flex-col px-3">
      {p.hasLesson && (
        <div className={asking ? '[@media(max-height:640px)]:hidden' : ''}>
          <div className="px-2">
            <SeekBar timeline={p.timeline} player={p.player} onSeek={p.onSeek} />
          </div>
          <div className="mx-auto flex w-full max-w-md items-center justify-between pb-2">
            {p.generating ? (
              <button className={btn} onClick={p.onCancel} aria-label={t('Stop generating')}>
                <X size={18} />
              </button>
            ) : (
              <button className={btn} onClick={p.onRestart} aria-label={t('Restart')}>
                <RotateCcw size={18} />
              </button>
            )}
            <button className={btn} onClick={p.onPrev} aria-label={t('Previous step (J)')}>
              <ChevronLeft size={26} />
            </button>
            <button className="flex h-13 w-13 shrink-0 items-center justify-center rounded-full bg-[var(--text)] text-black transition active:scale-95" onClick={p.onToggle} aria-label={playing ? t('Pause (K)') : t('Play (K)')}>
              {st === 'thinking' ? <Loader2 className="animate-spin" size={22} /> : playing ? <Pause size={22} /> : <Play size={22} className="ml-0.5" />}
            </button>
            <button className={btn} onClick={p.onNext} aria-label={t('Next step (L)')}>
              <ChevronRight size={26} />
            </button>
            <SpeedMenu speed={p.speed} onSpeed={p.onSpeed} onOpenChange={p.onMenu} />
            <button className={`${btn} ${p.captions ? '!text-[var(--accent)]' : ''}`} onClick={p.onCaptions} aria-pressed={p.captions} aria-label={t('Captions (C)')}>
              <CaptionsIcon size={20} />
            </button>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 pb-3 pt-1">
        <MicButton ask={ask} onPttDown={p.onPttDown} onPttUp={p.onPttUp} />
        <div className="min-w-0 flex-1 rounded-full border border-[var(--line)]">
          <AskField ask={ask} inputRef={p.inputRef} canNew={p.hasLesson} tabbable onClose={() => {}} />
        </div>
      </div>
    </div>
  );
}

/** Opens the big sideways board (see useTheater). */
export function TheaterButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button onClick={onClick} className="absolute bottom-1 right-1 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white active:scale-95" aria-label={t('Full screen, sideways')}>
      <Maximize size={18} />
    </button>
  );
}

export interface PhoneHeaderProps {
  title: string;
  detail: string;
  orb: OrbState;
  language: string;
  muted: boolean;
  connected: boolean;
  onLanguage: (code: string) => void;
  onMute: () => void;
}

/** One line on an upright phone: back, what is playing, and everything else in a menu. */
export function PhoneHeader(p: PhoneHeaderProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: globalThis.PointerEvent) => !menu.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  const row = 'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-sm active:bg-white/10';
  return (
    <header className="relative z-40 flex shrink-0 items-center gap-1 px-1 py-1">
      <Link href="/" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] active:bg-white/10" aria-label={t('Back to the home page')}>
        <ArrowLeft size={20} />
      </Link>
      <Orb state={p.orb} size={20} />
      <div className="ml-2 min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold leading-tight">{p.title}</div>
        <div className="truncate text-xs text-[var(--muted)]">{p.detail}</div>
      </div>
      <div ref={menu}>
        <button onClick={() => setOpen(!open)} className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--muted)] active:bg-white/10" aria-label={t('More')} aria-haspopup="menu" aria-expanded={open}>
          <MoreVertical size={20} />
        </button>
        {open && (
          <div className="absolute right-2 top-full w-64 rounded-2xl border border-[var(--line)] bg-[var(--panel-solid)] p-2 shadow-[var(--shadow-lg)]">
            <div className="px-3 pb-1 pt-1 text-xs text-[var(--muted)]">{t('Teaching language')}</div>
            <div className="mb-1 flex px-2 pb-1">
              <LanguageSwitch value={p.language} onChange={p.onLanguage} />
            </div>
            <button className={row} onClick={p.onMute}>
              {p.muted ? <VolumeX size={18} /> : <Volume2 size={18} />} {p.muted ? t('Unmute') : t('Mute')}
            </button>
            <Link className={row} href="/library">
              <BookOpen size={18} /> {t('Library')}
            </Link>
            <Link className={row} href="/settings">
              <SettingsIcon size={18} /> {t('Settings')}
            </Link>
            <div className="flex items-center gap-2 px-3 py-1.5 text-xs text-[var(--muted)]">
              {p.connected ? <Wifi size={13} className="text-emerald-300" /> : <WifiOff size={13} />} {p.connected ? t('connected') : t('offline demo')}
            </div>
          </div>
        )}
      </div>
    </header>
  );
}
