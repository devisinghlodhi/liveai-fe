import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { fixtures } from '@liveai/fixtures';
import { buildTimeline, StreamProcessor } from '@liveai/protocol';
import { boardAt } from '@/lib/board';
import { registry, StepBoundary } from '@/components/stage/registry';

const items = (id: keyof typeof fixtures) => {
  const p = new StreamProcessor({ lessonId: 'L' });
  return buildTimeline([...p.push(fixtures[id].ndjson), ...p.end()]).items;
};
const box = { x: 0, y: 0, w: 1400, h: 700 };

describe('components render their fixtures', () => {
  for (const id of ['dns', 'binary-search', 'pythagoras', 'rest-vs-graphql', 'components-tour'] as const) {
    it(id, () => {
      const its = items(id);
      its.forEach((it, index) => {
        if (it.kind !== 'step') return;
        const b = boardAt(its, { index, chunk: it.chunks.length - 1 });
        for (const entry of Object.values(b.slots)) {
          const { View } = registry[entry!.c];
          const { unmount, container } = render(<View entry={entry!} box={box} />);
          expect(container.innerHTML.length).toBeGreaterThan(0);
          unmount();
        }
      });
    });
  }

  it('a rendering exception falls back to a note with the narration', () => {
    const Boom = () => {
      throw new Error('boom');
    };
    const { getByText } = render(
      <StepBoundary stepId="x" box={box} fallbackText="keep talking">
        <Boom />
      </StepBoundary>,
    );
    expect(getByText('keep talking')).toBeTruthy();
  });

  it('long text gets a tooltip with the full text', () => {
    const text = 'word '.repeat(200).trim();
    const { View } = registry.note;
    const entry = { stepId: 's', seq: 0, c: 'note' as const, props: { text, tone: 'info' }, allIds: [], drawn: [], progressive: false, complete: true, lines: null, erased: [], dimmed: [] };
    const { container } = render(<View entry={entry} box={box} />);
    expect(container.querySelector(`[title="${text}"]`)).toBeTruthy();
  });
});
