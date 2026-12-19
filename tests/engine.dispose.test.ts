import { describe, expect, it, vi } from 'vitest';
import { buildTimeline } from '@liveai/protocol';
import { fixtures } from '@liveai/fixtures';
import { PlayerEngine } from '@/lib/player/engine';
import type { AudioOut, TtsQueue } from '@/lib/audio/tts';

/** The classroom closes (route change): its player must stay silent even if late work tries to start it. */
function setup() {
  const audio = { play: vi.fn(async () => 'ended'), stop: vi.fn(), unlock: vi.fn(async () => true), durationOf: () => 100 } as unknown as AudioOut;
  const tts = { request: vi.fn(async (text: string) => ({ kind: 'silent', ms: 10, text })), prefetch: vi.fn(), clear: vi.fn() } as unknown as TtsQueue;
  const onChange = vi.fn();
  const engine = new PlayerEngine({ audio, tts, speed: () => 1, onChange });
  const events = fixtures['dns'].ndjson.split('\n').filter(Boolean).map((l, seq) => ({ ...JSON.parse(l), seq, v: 1, lessonId: 'x', branch: 'main' }));
  return { audio, tts, onChange, engine, timeline: buildTimeline(events) };
}

describe('PlayerEngine.dispose', () => {
  it('plays normally while the classroom is open (control case)', async () => {
    const { engine, onChange, tts, timeline } = setup();
    engine.load(timeline, { generating: false, autoplay: true });
    engine.play();
    await new Promise((r) => setTimeout(r, 50));
    expect(onChange).toHaveBeenCalled();
    expect(tts.request).toHaveBeenCalled();
    engine.dispose();
  });

  it('never plays or reports after the classroom closes', async () => {
    const audio = { play: vi.fn(async () => 'ended'), stop: vi.fn(), unlock: vi.fn(async () => true), durationOf: () => 100 } as unknown as AudioOut;
    const tts = { request: vi.fn(async (text: string) => ({ kind: 'silent', ms: 10, text })), prefetch: vi.fn(), clear: vi.fn() } as unknown as TtsQueue;
    const onChange = vi.fn();
    const engine = new PlayerEngine({ audio, tts, speed: () => 1, onChange });
    engine.dispose();
    onChange.mockClear();
    const events = fixtures['dns'].ndjson.split('\n').filter(Boolean).map((l, seq) => ({ ...JSON.parse(l), seq, v: 1, lessonId: 'x', branch: 'main' }));
    engine.load(buildTimeline(events), { generating: false, autoplay: true });
    engine.play();
    await new Promise((r) => setTimeout(r, 50));
    expect(audio.play).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
