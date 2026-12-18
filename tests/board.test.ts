import { describe, expect, it } from 'vitest';
import { fixtures } from '@liveai/fixtures';
import { buildTimeline, StreamProcessor, type TimelineItem } from '@liveai/protocol';
import { applyCue, boardAt, BoardTracker, emptyBoard, partialItem, playItem, resolveSlot } from '@/lib/board';

const timeline = (id: keyof typeof fixtures) => {
  const p = new StreamProcessor({ lessonId: 'L' });
  return buildTimeline([...p.push(fixtures[id].ndjson), ...p.end()]);
};

function positions(items: TimelineItem[]) {
  const out: { index: number; chunk: number }[] = [];
  items.forEach((it, index) => {
    out.push({ index, chunk: -1 });
    const n = 'chunks' in it ? it.chunks.length : 0;
    for (let chunk = 0; chunk < n; chunk++) out.push({ index, chunk });
  });
  return out;
}

describe('board reducer', () => {
  for (const id of ['dns', 'binary-search', 'pythagoras', 'rest-vs-graphql', 'components-tour', 'broken'] as const) {
    it(`${id}: seeking to any position gives the same frame as sequential play`, () => {
      const items = timeline(id).items;
      const tracker = new BoardTracker();
      const all = positions(items);
      // random seek order, including going backwards
      const order = [...all].sort((a, b) => ((a.index * 31 + a.chunk * 7) % 11) - ((b.index * 31 + b.chunk * 7) % 11));
      for (const pos of order) {
        const { n: _a, ...seek } = tracker.at(items, pos);
        const { n: _b, ...seq } = boardAt(items, pos);
        expect(seek).toEqual(seq);
      }
    });
  }

  it('draws progressively and inherits drawn nodes across diagram steps', () => {
    const items = timeline('dns').items;
    const i3 = items.findIndex((i) => i.kind === 'step' && i.step.id === 'st3');
    const start = boardAt(items, { index: i3, chunk: -1 });
    expect(start.slots.main?.drawn).toEqual([]); // nothing until the cues fire
    const after = playItem(boardAt(items, { index: i3, chunk: -1 }), items[i3]);
    expect(after.slots.main?.drawn).toEqual(expect.arrayContaining(['browser', 'resolver', 'browser>resolver']));
    expect(after.annotations.some((a) => a.kind === 'circle' && a.target === 'resolver')).toBe(true);
    const s4 = partialItem(after, items[i3 + 1], -1);
    expect(s4.slots.main?.drawn).toEqual(['browser', 'resolver', 'browser>resolver']);
    expect(s4.slots.main?.stepId).toBe('st4');
  });

  it('skips cues with missing targets and records them', () => {
    const b = applyCue(emptyBoard(), null, { action: 'circle', target: 'ghost', raw: '[[circle:ghost]]' });
    expect(b.missed).toEqual(['[[circle:ghost]]']);
  });

  it('highlights a single focus and handles code line cues', () => {
    const items = timeline('binary-search').items;
    const idx = items.findIndex((i) => i.kind === 'step' && i.step.c === 'code');
    const b = boardAt(items, { index: idx, chunk: 3 });
    expect(b.slots.main?.lines).toEqual([7, 10]);
  });

  it('clears the board on a scene with clear', () => {
    const items = timeline('dns').items;
    const idx = items.findIndex((i) => i.kind === 'step' && i.step.id === 'st5');
    const b = boardAt(items, { index: idx, chunk: -1 });
    expect(Object.keys(b.slots)).toEqual(['left']);
    expect(b.layout).toBe('split');
    expect(b.clears).toBe(2);
  });

  it('places steps in layout slots', () => {
    const b = { ...emptyBoard('split') };
    expect(resolveSlot(b, 'bullets', undefined)).toBe('left');
    expect(resolveSlot(b, 'note', 'right')).toBe('right');
    expect(resolveSlot({ ...emptyBoard('code') }, 'code', 'aside')).toBe('main');
  });
});
