'use client';

import { useEffect, useRef, useState } from 'react';
import { buildTimeline, dedupeBySeq, StreamProcessor } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { boardOptions, BoardTracker, type BoardState } from '@/lib/board';
import { Stage } from '../stage/Stage';

interface Frame {
  lesson: string;
  title: string;
  scene: string;
  board: BoardState;
}

type CutText = { frame: number; c: string; side: string; px: number; text: string; by: string };
interface ItemResult {
  frame: number;
  c: string;
  /** How far the drawn content goes past its box, as a share of the box (0 = fits). */
  spill: number;
  /** Drawn outside the board itself (cut off on screen). */
  clipped: boolean;
  /** The fit scale applied (1 = none). */
  fit: number;
  /** Smallest text on it, in board pixels (the board is 1600 wide). */
  minFont: number;
}

const BATCH = 10;
const SETTLE_MS = 3400;

/**
 * Query: ?lesson=<id> audits one lesson; ?sample=image shows hand-written picture scenes; ?hold=1 just shows its scenes; ?flow=0 and ?fit=0 switch the new board behaviour off, to compare against the old one.
 * Results go to window.__audit and a <pre id="audit-result"> (read by scripts/audit-boards.sh).
 */
export default function AuditView() {
  const [frames, setFrames] = useState<Frame[] | null>(null);
  const [batch, setBatch] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const results = useRef<{ items: ItemResult[]; overlaps: number; perFrame: number[]; cutText: CutText[] }>({ items: [], overlaps: 0, perFrame: [], cutText: [] });
  const missed = useRef<{ total: number; cues: number; examples: string[] }>({ total: 0, cues: 0, examples: [] });
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    boardOptions.flow = q.get('flow') !== '0';
    boardOptions.fit = q.get('fit') !== '0';
    const only = q.get('lesson');
    if (q.get('sample') === 'image') {
      // hand-written scenes (no AI): a picture alone, beside points, and one with no match (icon fallback)
      const step = (id: string, scene: string, c: string, props: object) => JSON.stringify({ t: 'step', id, scene, c, props, narration: 'Look.' });
      const lines = [
        '{"t":"intent","kind":"lesson","topic":"x"}',
        '{"t":"lesson_start","title":"Sample","level":"beginner","outline":["a","b","c"],"language":"en"}',
        '{"t":"scene","id":"s1","layout":"board","title":"The Taj Mahal","clear":true}',
        step('a', 's1', 'image', { query: 'Taj Mahal', caption: 'White marble, built 1632–1653', icon: 'landmark' }),
        '{"t":"scene","id":"s2","layout":"board","title":"Honeybees","clear":true}',
        step('b', 's2', 'image', { query: 'honeybee on a flower', caption: 'A worker bee collecting nectar', icon: 'flower' }),
        step('c', 's2', 'bullets', { items: [{ id: 'i1', text: 'Collects nectar and pollen' }, { id: 'i2', text: 'Pollinates crops' }, { id: 'i3', text: 'Lives in a colony' }] }),
        '{"t":"scene","id":"s3","layout":"board","title":"No match","clear":true}',
        step('d', 's3', 'image', { query: 'qwzxv nonsense plorg', caption: 'The icon stands in', icon: 'rocket' }),
        '{"t":"lesson_end","summary":["a"],"next":[]}',
      ];
      const p = new StreamProcessor({ lessonId: 'sample' });
      const items = buildTimeline([...p.push(lines.join('\n') + '\n'), ...p.end()]).items;
      const tracker = new BoardTracker();
      const out: Frame[] = [];
      items.forEach((it, i) => {
        const next = items[i + 1];
        if (it.kind === 'step' && (!next || next.kind !== 'step' || next.sceneStart)) out.push({ lesson: 'sample', title: 'Sample', scene: it.step.scene, board: tracker.before(items, i + 1) });
      });
      setFrames(out);
      return;
    }
    void (async () => {
      // a named lesson loads directly (course classes are not in the library list)
      const lessons: { id: string; title: string }[] = only ? [{ id: only, title: only }] : await api.lessons();
      const out: Frame[] = [];
      for (const l of lessons) {
        const { events, lesson } = await api.lesson(l.id);
        l.title = lesson.title;
        const items = buildTimeline(dedupeBySeq(events)).items;
        const tracker = new BoardTracker();
        // cues that pointed at nothing on the board (a lost animation each)
        const last = tracker.before(items, items.length);
        missed.current.total += last.missed.length;
        missed.current.cues += items.reduce((n, it) => n + (it.kind === 'step' ? it.chunks.reduce((m, ch) => m + ch.cues.length, 0) : 0), 0);
        missed.current.examples.push(...last.missed.slice(0, 3).map((m) => `${l.title.slice(0, 24)}: ${m}`));
        items.forEach((it, i) => {
          if (it.kind !== 'step') return;
          const next = items[i + 1];
          const sceneEnds = !next || next.kind !== 'step' || next.sceneStart;
          if (sceneEnds) out.push({ lesson: l.id, title: l.title, scene: it.step.scene, board: tracker.before(items, i + 1) });
        });
      }
      setFrames(out);
    })();
  }, []);

  useEffect(() => {
    if (!frames) return;
    if (new URLSearchParams(location.search).get('hold') === '1') return; // keep the scenes on screen to look at
    if (batch * BATCH >= frames.length) {
      const { items, overlaps, perFrame } = results.current;
      const n = items.length || 1;
      const kinds: Record<string, number> = {};
      items.forEach((i) => (kinds[i.c] = (kinds[i.c] ?? 0) + 1));
      const summary = {
        options: { ...boardOptions },
        frames: frames.length,
        items: items.length,
        itemsPerFrame: +(items.length / Math.max(1, frames.length)).toFixed(2),
        framesWithOneItem: perFrame.filter((x) => x === 1).length,
        spilling: items.filter((i) => i.spill > 0.04).length,
        clipped: items.filter((i) => i.clipped).length,
        shrunk: items.filter((i) => i.fit < 0.97).length,
        shrunkHard: items.filter((i) => i.fit < 0.75).length,
        smallText: items.filter((i) => i.minFont < 22).length,
        overlaps,
        missedCues: `${missed.current.total} of ${missed.current.cues}`,
        missedExamples: missed.current.examples.slice(0, 12),
        notesShare: +((kinds.note ?? 0) / n).toFixed(2),
        kinds,
        smallTextByKind: items.filter((i) => i.minFont < 22).reduce<Record<string, number>>((m, i) => ((m[i.c] = (m[i.c] ?? 0) + 1), m), {}),
        clippedItems: items.filter((i) => i.clipped).map((i) => ({ c: i.c, lesson: frames[i.frame].title, scene: frames[i.frame].scene })),
        // the size text actually ends up at (board px, after fitting), by kind: higher is more readable
        textSize: Object.fromEntries(
          ['bullets', 'note', 'analogy', 'compare', 'diagram', 'title'].map((k) => {
            const xs = items.filter((i) => i.c === k && i.minFont < 99).map((i) => i.minFont);
            return [k, xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null];
          }),
        ),
        cutText: results.current.cutText.length,
        cutTextByKind: results.current.cutText.reduce<Record<string, number>>((m, x) => ((m[x.c] = (m[x.c] ?? 0) + 1), m), {}),
        cutTextExamples: [...results.current.cutText.filter((x) => x.c !== "diagram"), ...results.current.cutText.filter((x) => x.c === "diagram")].slice(0, 25).map(({ frame: f, ...x }) => ({ ...x, lesson: frames[f].title, scene: frames[f].scene })),
        worst: [...items].sort((a, b) => b.spill - a.spill).slice(0, 8).map((i) => ({ ...i, lesson: frames[i.frame].title, scene: frames[i.frame].scene })),
      };
      const text = JSON.stringify(summary, null, 2);
      (window as unknown as { __audit: unknown }).__audit = summary;
      setResult(text);
      return;
    }
    const t = setTimeout(() => {
      const el = root.current;
      if (!el) return;
      el.querySelectorAll<HTMLElement>('[data-frame]').forEach((fr) => {
        const frame = Number(fr.dataset.frame);
        const surface = fr.querySelector<HTMLElement>('.board-surface');
        if (!surface) return;
        const sr = surface.getBoundingClientRect();
        const boxes: DOMRect[] = [];
        const steps = fr.querySelectorAll<HTMLElement>('[data-step]');
        results.current.perFrame.push(steps.length);
        steps.forEach((step) => {
          const box = step.getBoundingClientRect();
          boxes.push(box);
          let x0 = box.left,
            y0 = box.top,
            x1 = box.right,
            y1 = box.bottom;
          let minFont = Infinity;
          const fitEl = step.querySelector<HTMLElement>('[data-fit]');
          const fit = fitEl ? Number(fitEl.dataset.fit) : 1;
          for (const node of step.querySelectorAll<HTMLElement>('*')) {
            if (node.closest('svg') && node.tagName.toLowerCase() !== 'svg') continue;
            const r = node.getBoundingClientRect();
            if (!r.width && !r.height) continue;
            x0 = Math.min(x0, r.left);
            y0 = Math.min(y0, r.top);
            x1 = Math.max(x1, r.right);
            y1 = Math.max(y1, r.bottom);
            if (node.closest('[data-credit], button')) continue; // picture credits and hover controls are small on purpose, not board text
            const hasText = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim());
            // computed sizes are in board pixels (the stage scales the whole board with a transform); the fit scales on top
            if (hasText && getComputedStyle(node).visibility !== 'hidden') minFont = Math.min(minFont, parseFloat(getComputedStyle(node).fontSize) * fit);
          }
          const spill = Math.max((x1 - x0) / box.width, (y1 - y0) / box.height) - 1;
          const clipped = x0 < sr.left - 2 || y0 < sr.top - 2 || x1 > sr.right + 2 || y1 > sr.bottom + 2;
          const c = step.dataset.c ?? '?';
          results.current.items.push({ frame, c, spill: +Math.max(0, spill).toFixed(3), clipped, fit, minFont: Math.round(minFont === Infinity ? 99 : minFont) });
        });
        // text cut off by a parent that clips (overflow hidden, or a mask): the glyph box of each text run must
        // sit inside every clipping ancestor; headers and titles count too
        const walker = document.createTreeWalker(fr, NodeFilter.SHOW_TEXT);
        for (let t = walker.nextNode(); t; t = walker.nextNode()) {
          if (!t.textContent!.trim() || !t.parentElement || t.parentElement.closest('svg, [data-credit], button')) continue;
          const range = document.createRange();
          range.selectNodeContents(t);
          for (const tr of range.getClientRects()) {
            if (!tr.width || !tr.height) continue;
            for (let el: HTMLElement | null = t.parentElement; el && el !== fr; el = el.parentElement) {
              const cs = getComputedStyle(el);
              const masked = cs.maskImage !== 'none' && cs.maskImage !== '';
              // a scrolling panel (code following the highlighted line) hides lines on purpose
              const clips = (o: string) => o === 'hidden' || o === 'clip';
              const clipX = masked || clips(cs.overflowX);
              const clipY = masked || clips(cs.overflowY);
              if (!clipX && !clipY) continue;
              const er = el.getBoundingClientRect();
              const k = er.width / Math.max(1, el.offsetWidth || er.width); // screen px per board px
              const cut = {
                top: clipY ? (er.top - tr.top) / k : 0,
                bottom: clipY ? (tr.bottom - er.bottom) / k : 0,
                left: clipX ? (er.left - tr.left) / k : 0,
                right: clipX ? (tr.right - er.right) / k : 0,
              };
              const [side, px] = Object.entries(cut).sort((a, b) => b[1] - a[1])[0];
              if (px > 3) {
                const c = t.parentElement.closest<HTMLElement>('[data-step]')?.dataset.c ?? 'title';
                results.current.cutText.push({ frame, c, side, px: Math.round(px), text: t.textContent!.trim().slice(0, 40), by: `${el.tagName.toLowerCase()}.${[...el.classList].slice(0, 3).join('.')}${masked ? ' (mask)' : ''}` });
                break;
              }
            }
          }
        }
        for (let a = 0; a < boxes.length; a++)
          for (let b = a + 1; b < boxes.length; b++) {
            const A = boxes[a],
              B = boxes[b];
            const w = Math.min(A.right, B.right) - Math.max(A.left, B.left);
            const h = Math.min(A.bottom, B.bottom) - Math.max(A.top, B.top);
            if (w > 4 && h > 4) results.current.overlaps++;
          }
      });
      setBatch((b) => b + 1);
    }, SETTLE_MS);
    return () => clearTimeout(t);
  }, [frames, batch]);

  if (result) return <pre id="audit-result" className="p-6 text-xs text-white">{result}</pre>;
  if (!frames) return <p className="p-6 text-white">Loading lessons…</p>;
  const shown = frames.slice(batch * BATCH, batch * BATCH + BATCH);
  return (
    <div ref={root} className="grid grid-cols-2 gap-2 p-2">
      <p className="col-span-2 text-sm text-white">
        Batch {batch + 1} of {Math.ceil(frames.length / BATCH)} ({frames.length} scenes)
      </p>
      {shown.map((f, i) => (
        <div key={`${batch}-${i}`} data-frame={batch * BATCH + i} style={{ width: 812, height: 462 }}>
          <Stage board={f.board} aside={null} theme="chalkboard" speed={1} instant buffering={false} narrationOf={() => ''} language="en" />
        </div>
      ))}
    </div>
  );
}
