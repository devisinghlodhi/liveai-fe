/* Player states from the build plan. `aside` is a substate of playing (tracked by the
 * engine's `track`), so it is not a separate status here. */

export const PLAYER_STATES = ['idle', 'listening', 'thinking', 'playing', 'buffering', 'paused', 'checking', 'resumePrompt', 'error'] as const;
export type PlayerStatus = (typeof PLAYER_STATES)[number];

export type PlayerEvent =
  | { type: 'PTT_DOWN' }
  | { type: 'PTT_CANCEL' } // empty transcript or cancelled
  | { type: 'ASK' } // a question was sent (typed or final transcript)
  | { type: 'READY' } // first playable step has audio
  | { type: 'STARVED' } // next step or audio not ready
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'CHECK' }
  | { type: 'ANSWERED' }
  | { type: 'ASIDE_END' }
  | { type: 'CONTINUE' }
  | { type: 'FINISHED' }
  | { type: 'FAIL' }
  | { type: 'RETRY' }
  | { type: 'STOP' };

export interface MachineState {
  status: PlayerStatus;
  /** Where to go back to when push-to-talk ends with nothing to send. */
  resumeTo: PlayerStatus | null;
}

export const initialMachine: MachineState = { status: 'idle', resumeTo: null };

/** Pure transition function. Invalid events leave the state unchanged. */
export function transition(m: MachineState, e: PlayerEvent): MachineState {
  const to = (status: PlayerStatus, resumeTo: PlayerStatus | null = null): MachineState => ({ status, resumeTo });
  const s = m.status;
  switch (e.type) {
    case 'STOP':
      return to('idle');
    case 'PTT_DOWN':
      if (s === 'listening') return m;
      // playback is ducked/paused while listening; remember where to return
      return to('listening', s === 'playing' || s === 'buffering' ? 'paused' : s);
    case 'PTT_CANCEL':
      if (s !== 'listening') return m;
      return to(m.resumeTo === 'paused' ? 'playing' : (m.resumeTo ?? 'idle'));
    case 'ASK':
      if (s === 'idle' || s === 'listening' || s === 'paused' || s === 'playing' || s === 'buffering' || s === 'resumePrompt' || s === 'error' || s === 'checking' || s === 'thinking')
        return to('thinking');
      return m;
    case 'READY':
      return s === 'thinking' || s === 'buffering' ? to('playing') : m;
    case 'STARVED':
      return s === 'playing' ? to('buffering') : m;
    case 'PAUSE':
      return s === 'playing' || s === 'buffering' ? to('paused') : m;
    case 'RESUME':
      return s === 'paused' ? to('playing') : m;
    case 'CHECK':
      return s === 'playing' || s === 'buffering' ? to('checking') : m;
    case 'ANSWERED':
      return s === 'checking' ? to('playing') : m;
    case 'ASIDE_END':
      return s === 'playing' || s === 'buffering' ? to('resumePrompt') : m;
    case 'CONTINUE':
      return s === 'resumePrompt' || s === 'paused' ? to('playing') : m;
    case 'FINISHED':
      return s === 'playing' || s === 'buffering' ? to('idle') : m;
    case 'FAIL':
      return s === 'thinking' || s === 'playing' || s === 'buffering' ? to('error') : m;
    case 'RETRY':
      return s === 'error' ? to('thinking') : m;
  }
}
