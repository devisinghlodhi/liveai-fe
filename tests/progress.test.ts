import { describe, expect, it } from 'vitest';
import { fixtures } from '@liveai/fixtures';
import { buildTimeline, StreamProcessor, type LessonEvent } from '@liveai/protocol';
import { lessonFraction } from '@/lib/player/progress';

const events = (id: keyof typeof fixtures): LessonEvent[] => {
  const p = new StreamProcessor({ lessonId: 'L' });
  return [...p.push(fixtures[id].ndjson), ...p.end()];
};

/** Every position in play order: before the item, then each chunk. */
function positions(items: ReturnType<typeof buildTimeline>['items']) {
  return items.flatMap((it, index) => [{ index, chunk: -1 }, ...('chunks' in it ? it.chunks.map((_, chunk) => ({ index, chunk })) : [])]);
}

describe('lesson progress', () => {
  for (const id of ['dns', 'seasons', 'pythagoras'] as const) {
    it(`${id}: only moves forward through a complete lesson, from 0 to 1`, () => {
      const tl = buildTimeline(events(id));
      const values = [...positions(tl.items), { index: tl.items.length, chunk: -1 }].map((pos) => lessonFraction(tl, pos, null, 0, false));
      for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
      expect(values[0]).toBe(0);
      expect(values.at(-1)!).toBe(1);
    });

    it(`${id}: while the lesson is still being written, the first steps never look nearly done`, () => {
      const all = events(id);
      const firstStep = all.findIndex((e) => e.t === 'step');
      for (let n = firstStep + 1; n < all.length; n++) {
        const tl = buildTimeline(all.slice(0, n));
        const at = tl.items.findIndex((i) => i.kind === 'step');
        const f = lessonFraction(tl, { index: at, chunk: 0 }, null, 0, false);
        // the old step count said 100% at this point (1 of 1)
        expect(f).toBeLessThan(0.35);
      }
    });
  }

  it('fills in the sentence being spoken, without passing its end', () => {
    const tl = buildTimeline(events('dns'));
    const index = tl.items.findIndex((i) => i.kind === 'step');
    const pos = { index, chunk: 0 };
    const caption = { text: 'x', startedAt: 1000, durationMs: 4000 };
    const at = (now: number) => lessonFraction(tl, pos, caption, now, true);
    expect(at(1000)).toBeLessThan(at(3000));
    expect(at(3000)).toBeLessThan(at(5000));
    expect(at(9000)).toBe(at(5000));
    // paused: the spoken part stops counting
    expect(lessonFraction(tl, pos, caption, 3000, false)).toBe(at(1000));
  });
});
