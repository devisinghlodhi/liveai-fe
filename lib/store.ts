import { create } from 'zustand';
import {
  buildTimeline,
  DEFAULT_SETTINGS,
  type GenStatus,
  type LessonEvent,
  type ServerError,
  type Settings,
  type Timeline,
} from '@liveai/protocol';
import type { TtsMode } from './audio/tts';
import type { EngineSnapshot } from './player/engine';

export type Connection = 'connecting' | 'connected' | 'disconnected' | 'offline' | 'taken_over';

export interface Notice {
  id: number;
  text: string;
  tone: 'info' | 'warn' | 'error';
  action?: { label: string; run: () => void };
}

export interface Metrics {
  askAt?: number;
  ttftMs?: number;
  firstEventMs?: number;
  firstAudioMs?: number;
  provider?: string;
  model?: string;
  events?: number;
}

export interface TutorState {
  settings: Settings;
  connection: Connection;
  /** Where events come from: the API over Socket.IO, or the offline demo player. */
  source: 'socket' | 'local';
  lessonId: string | null;
  events: LessonEvent[];
  timeline: Timeline;
  generating: boolean;
  gen: GenStatus | null;
  error: ServerError | null;
  player: EngineSnapshot;
  ttsMode: TtsMode;
  /** Muted: no audio; chunks are held for their reading time so visuals don't race ahead. */
  muted: boolean;
  ttsDetail: string | null;
  voice: { active: boolean; partial: string; supported: boolean; error: string | null; editable: string | null };
  notices: Notice[];
  metrics: Metrics;
  libraryVersion: number;
}

export const emptyTimeline = (): Timeline => buildTimeline([]);

export const initialPlayer: EngineSnapshot = {
  status: 'idle',
  track: 'main',
  pos: { index: 0, chunk: -1 },
  mainPos: null,
  caption: null,
  check: null,
  checkResult: null,
  bufferingSince: null,
  thinkingSince: null,
  needsGesture: true,
  speed: 1,
  seeking: false,
  finished: false,
};

export const useTutor = create<TutorState>(() => ({
  settings: DEFAULT_SETTINGS,
  connection: 'connecting',
  source: 'socket',
  lessonId: null,
  events: [],
  timeline: emptyTimeline(),
  generating: false,
  gen: null,
  error: null,
  player: initialPlayer,
  ttsMode: 'browser',
  muted: false,
  ttsDetail: null,
  voice: { active: false, partial: '', supported: true, error: null, editable: null },
  notices: [],
  metrics: {},
  libraryVersion: 0,
}));

let noticeId = 0;
export function notify(text: string, tone: Notice['tone'] = 'info', action?: Notice['action'], ttlMs = 6000) {
  const id = ++noticeId;
  useTutor.setState((s) => ({ notices: [...s.notices.slice(-3), { id, text, tone, action }] }));
  if (ttlMs > 0) setTimeout(() => dismissNotice(id), ttlMs);
  return id;
}
export function dismissNotice(id: number) {
  useTutor.setState((s) => ({ notices: s.notices.filter((n) => n.id !== id) }));
}
