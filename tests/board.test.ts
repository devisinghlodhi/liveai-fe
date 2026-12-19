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
  for (const id of ['dns', 'binary-search', 'pythagoras', 'rest-vs-graphql', 'components-tour', 'broken', 'seasons'] as const) {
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

describe('flowing board', () => {
  const lesson = (steps: string[]) => {
    const lines = [
      '{"t":"intent","kind":"lesson","topic":"x"}',
      '{"t":"lesson_start","title":"X","level":"beginner","outline":["a","b","c"],"language":"en"}',
      '{"t":"scene","id":"s1","layout":"board","title":"S","clear":true}',
      ...steps,
      '{"t":"lesson_end","summary":["a"],"next":[]}',
    ];
    const p = new StreamProcessor({ lessonId: 'L' });
    const items = buildTimeline([...p.push(lines.join('\n') + '\n'), ...p.end()]).items;
    return boardAt(items, { index: items.length, chunk: -1 });
  };
  const step = (id: string, c: string, props: object) => JSON.stringify({ t: 'step', id, scene: 's1', c, props, narration: 'Look at this.' });
  const diagram = (ids: string[]) => ({ nodes: ids.map((id) => ({ id, label: id })), edges: [] });
  const kinds = (b: ReturnType<typeof lesson>) => b.order.map((k) => b.slots[k]!.c);

  it('keeps earlier items and adds new ones beside them', () => {
    const b = lesson([step('a', 'diagram', diagram(['x', 'y'])), step('b', 'note', { text: 'A note' })]);
    expect(kinds(b)).toEqual(['diagram', 'note']);
    expect(b.slots.main?.stepId).toBe('a');
  });

  it('builds a repeated diagram up in place', () => {
    const b = lesson([step('a', 'diagram', diagram(['x', 'y'])), step('b', 'note', { text: 'n' }), step('c', 'diagram', diagram(['x', 'y', 'z']))]);
    expect(kinds(b)).toEqual(['note', 'diagram']);
    expect(b.slots.main?.stepId).toBe('c');
  });

  it('replaces a note with the next note, and drops the opening title once content arrives', () => {
    const b = lesson([step('t', 'title', { text: 'Hello' }), step('a', 'note', { text: 'one' }), step('b', 'note', { text: 'two' })]);
    expect(kinds(b)).toEqual(['note']);
    expect(Object.values(b.slots)[0]?.stepId).toBe('b');
  });

  it('keeps at most three items, the oldest leaving first', () => {
    const b = lesson([
      step('a', 'diagram', diagram(['p'])),
      step('b', 'bullets', { items: [{ id: 'i1', text: 'one' }] }),
      step('c', 'note', { text: 'n' }),
      step('d', 'compare', { columns: [{ id: 'l', title: 'L', points: [] }, { id: 'r', title: 'R', points: [] }] }),
    ]);
    expect(b.order.length).toBe(3);
    expect(kinds(b)).toEqual(['bullets', 'note', 'compare']);
  });
});
