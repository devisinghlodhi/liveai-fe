import { describe, expect, it } from 'vitest';
import { PLAYER_STATES, transition, type PlayerEvent, type PlayerStatus } from '@/lib/player/machine';

const at = (status: PlayerStatus, resumeTo: PlayerStatus | null = null) => ({ status, resumeTo });
const go = (s: PlayerStatus, e: PlayerEvent['type'], resumeTo: PlayerStatus | null = null) => transition(at(s, resumeTo), { type: e } as PlayerEvent).status;

describe('player machine (plan state table)', () => {
  it('idle -> listening (PTT) or thinking (typed ask)', () => {
    expect(go('idle', 'PTT_DOWN')).toBe('listening');
    expect(go('idle', 'ASK')).toBe('thinking');
  });
  it('listening -> thinking, or back to the previous state on an empty transcript', () => {
    expect(go('listening', 'ASK')).toBe('thinking');
    expect(transition(at('playing'), { type: 'PTT_DOWN' })).toEqual(at('listening', 'paused'));
    expect(go('listening', 'PTT_CANCEL', 'paused')).toBe('playing');
    expect(go('listening', 'PTT_CANCEL', 'idle')).toBe('idle');
    expect(go('listening', 'PTT_CANCEL', 'checking')).toBe('checking');
    expect(go('listening', 'PTT_CANCEL', 'resumePrompt')).toBe('resumePrompt');
  });
  it('thinking -> playing or error', () => {
    expect(go('thinking', 'READY')).toBe('playing');
    expect(go('thinking', 'FAIL')).toBe('error');
  });
  it('playing -> buffering, paused, listening, checking, idle, resumePrompt', () => {
    expect(go('playing', 'STARVED')).toBe('buffering');
    expect(go('playing', 'PAUSE')).toBe('paused');
    expect(go('playing', 'PTT_DOWN')).toBe('listening');
    expect(go('playing', 'CHECK')).toBe('checking');
    expect(go('playing', 'FINISHED')).toBe('idle');
    expect(go('playing', 'ASIDE_END')).toBe('resumePrompt');
  });
  it('buffering -> playing', () => expect(go('buffering', 'READY')).toBe('playing'));
  it('paused -> playing or listening', () => {
    expect(go('paused', 'RESUME')).toBe('playing');
    expect(go('paused', 'PTT_DOWN')).toBe('listening');
  });
  it('checking -> playing', () => expect(go('checking', 'ANSWERED')).toBe('playing'));
  it('resumePrompt -> playing or thinking', () => {
    expect(go('resumePrompt', 'CONTINUE')).toBe('playing');
    expect(go('resumePrompt', 'ASK')).toBe('thinking');
  });
  it('error -> thinking (retry) or idle', () => {
    expect(go('error', 'RETRY')).toBe('thinking');
    expect(go('error', 'STOP')).toBe('idle');
  });
  it('an interrupt (PTT) is accepted in every state', () => {
    for (const s of PLAYER_STATES) expect(go(s, 'PTT_DOWN')).toBe('listening');
  });
  it('ignores invalid events', () => {
    expect(go('idle', 'RESUME')).toBe('idle');
    expect(go('paused', 'READY')).toBe('paused');
  });
});
