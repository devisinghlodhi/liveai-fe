import { describe, expect, it, vi } from 'vitest';
import { buildTimeline } from '@liveai/protocol';
import { fixtures } from '@liveai/fixtures';
import { PlayerEngine, type EngineSnapshot } from '@/lib/player/engine';
import { BoardTracker } from '@/lib/board';
import type { AudioOut, Clip, TtsQueue } from '@/lib/audio/tts';

/** Picture and voice start together: an item the player moves on to stays off the board until its first clip is ready. */
function setup() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const audio = { play: vi.fn(async () => 'ended'), stop: vi.fn(), unlock: vi.fn(async () => true), durationOf: () => 100 } as unknown as AudioOut;
  // every clip waits for the gate (a slow voice server)
  const tts = { request: vi.fn(async (text: string) => (await gate, { kind: 'silent', ms: 5, text }) as Clip), prefetch: vi.fn(), clear: vi.fn() } as unknown as TtsQueue;
  const snaps: EngineSnapshot[] = [];
  const engine = new PlayerEngine({ audio, tts, speed: () => 1, onChange: (s) => snaps.push(s) });
  const events = fixtures['dns'].ndjson.split('\n').filter(Boolean).map((l, seq) => ({ ...JSON.parse(l), seq, v: 1, lessonId: 'x', branch: 'main' }));
  return { engine, snaps, audio, release, timeline: buildTimeline(events) };
}
const tick = (ms = 120) => new Promise((r) => setTimeout(r, ms));

describe('voice before picture', () => {
  it('keeps the first item hidden while its voice loads, then shows it', async () => {
    const { engine, snaps, audio, release, timeline } = setup();
    engine.load(timeline, { generating: false, autoplay: true });
    await tick();
    expect(snaps.length).toBeGreaterThan(0);
    expect(snaps.every((s) => s.pos.chunk === -2)).toBe(true); // nothing shown yet
    expect(snaps.at(-1)!.status).toBe('thinking');
    expect(audio.play).not.toHaveBeenCalled();
    release();
    await tick();
    expect(snaps.at(-1)!.pos.chunk).toBeGreaterThanOrEqual(-1);
    expect(audio.play).toHaveBeenCalled();
    engine.dispose();
  });

  it('does not hide an item that is already on screen when Play is pressed', async () => {
    const { engine, snaps, release, timeline } = setup();
    engine.load(timeline, { generating: false, autoplay: false }); // a paused lesson shows its first item
    expect(snaps.at(-1)!.pos.chunk).toBe(-1);
    snaps.length = 0;
    engine.play();
    await tick();
    expect(snaps.some((s) => s.pos.chunk === -2)).toBe(false);
    release();
    engine.dispose();
  });

  it('the board leaves out a hidden item', () => {
    const { timeline } = setup();
    const tracker = new BoardTracker();
    const hidden = tracker.at(timeline.items, { index: 1, chunk: -2 });
    const shown = tracker.at(timeline.items, { index: 1, chunk: -1 });
    expect(hidden).toEqual(tracker.before(timeline.items, 1));
    expect(shown).not.toEqual(hidden);
  });
});
