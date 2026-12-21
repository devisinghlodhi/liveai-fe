import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinPieces, VoiceInput } from '@/lib/voice/ptt';

/** A recogniser driven by hand. */
class FakeSR {
  static all: FakeSR[] = [];
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  stopped = false;
  constructor() {
    FakeSR.all.push(this);
  }
  start() {}
  stop() {
    this.stopped = true;
  }
  abort() {}
  say(...pieces: [string, boolean][]) {
    this.onresult?.({ results: pieces.map(([transcript, isFinal]) => Object.assign([{ transcript, confidence: 0.9 }], { isFinal })) });
  }
}
const last = () => FakeSR.all[FakeSR.all.length - 1];

const setup = () => {
  const onFinal = vi.fn();
  const onError = vi.fn();
  return { onFinal, onError, v: new VoiceInput({ lang: () => 'en-IN', mode: () => 'webspeech', onPartial: () => {}, onFinal, onError }) };
};

beforeEach(() => {
  vi.useFakeTimers();
  FakeSR.all = [];
  (window as unknown as Record<string, unknown>).SpeechRecognition = FakeSR;
});
afterEach(() => vi.useRealTimers());

describe('voice input', () => {
  it('joins pieces with spaces and drops Android’s repeats', () => {
    expect(joinPieces(['explain', ' how DNS', 'works'])).toBe('explain how DNS works');
    expect(joinPieces(['explain', 'explain how', 'explain how DNS works'])).toBe('explain how DNS works');
  });

  it('after a tap, sends the question once the speaker pauses', () => {
    const { v, onFinal } = setup();
    v.start();
    v.listenHandsFree();
    last().onstart!();
    vi.advanceTimersByTime(3000);
    last().say(['explain', false]);
    vi.advanceTimersByTime(1000);
    last().say(['explain DNS', false]);
    vi.advanceTimersByTime(1000);
    expect(last().stopped).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(last().stopped).toBe(true);
    last().onend!();
    expect(onFinal).toHaveBeenCalledWith('explain DNS', false);
  });

  it('says so when nothing was heard, but not when cancelled', () => {
    const a = setup();
    a.v.start();
    last().onstart!();
    a.v.stop();
    last().onend!();
    expect(a.onError).toHaveBeenCalledWith('nothing', expect.any(String));
    expect(a.onFinal).toHaveBeenCalledWith('', false);
    const b = setup();
    b.v.start();
    b.v.cancel();
    expect(b.onError).not.toHaveBeenCalled();
  });

  it('keeps listening while held when the browser ends by itself', () => {
    const { v, onFinal } = setup();
    v.start();
    vi.advanceTimersByTime(1000);
    last().say(['how does', true]);
    last().onend!();
    expect(FakeSR.all).toHaveLength(2);
    expect(onFinal).not.toHaveBeenCalled();
    last().say(['DNS work', true]);
    v.stop();
    last().onend!();
    expect(onFinal).toHaveBeenCalledWith('how does DNS work', false);
  });

  it('does not restart after a refusal, and does not hang when the browser never reports the end', () => {
    const a = setup();
    a.v.start();
    last().onerror!({ error: 'not-allowed' });
    last().onend!();
    expect(FakeSR.all).toHaveLength(1);
    expect(a.onError).toHaveBeenCalledTimes(1);
    const b = setup();
    b.v.start();
    last().say(['hello', false]);
    b.v.stop();
    vi.advanceTimersByTime(3100);
    expect(b.onFinal).toHaveBeenCalledWith('hello', false);
  });
});
