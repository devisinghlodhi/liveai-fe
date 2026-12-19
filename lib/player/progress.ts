import { estimateSpeechMs, type Timeline, type TimelineItem } from '@liveai/protocol';
import type { Position } from '../board';
import type { Caption } from './engine';

/**
 * Lesson progress by time, not by step count. Counting steps made the line shrink while the lesson was
 * still being written (1 of 1, then 1 of 3, then 2 of 6). Here every item weighs its estimated playing time,
 * steps not written yet are estimated from the outline, and the current sentence fills in as it is spoken.
 */

/** Rough time a step needs besides its words (pauses, drawing), at 1x. */
const STEP_EXTRA_MS = 900;
const SCENE_EXTRA_MS = 700;
const CUE_MS = 400;
const CHECK_MS = 6000;
/** A scene's length before any scene has finished, to estimate the ones still to come. */
const DEFAULT_SCENE_MS = 45_000;
const END_MS = 8000;

function chunkMs(item: TimelineItem): number[] {
  if (item.kind === 'cue' || item.kind === 'check') return [];
  return item.chunks.map((c) => (c.speak ? estimateSpeechMs(c.speak) : 0) + 150);
}

/** Estimated playing time of one item at 1x. */
export function itemMs(item: TimelineItem): number {
  if (item.kind === 'cue') return CUE_MS;
  if (item.kind === 'check') return CHECK_MS;
  const speech = chunkMs(item).reduce((a, b) => a + b, 0);
  if (item.kind === 'step') return speech + STEP_EXTRA_MS + (item.sceneStart ? SCENE_EXTRA_MS : 0);
  return speech + 400;
}

/** Estimated length of the whole lesson, including what has not been written yet. */
export function lessonMs(timeline: Timeline, weights = timeline.items.map(itemMs)): number {
  const known = weights.reduce((a, b) => a + b, 0);
  if (timeline.end) return Math.max(1, known);

  // time per scene, from the scenes already written in full (all but the last, which may still grow)
  const sceneMs = new Map<string, number>();
  const order: string[] = [];
  timeline.items.forEach((it, i) => {
    const id = it.kind === 'start' || it.kind === 'end' ? null : it.scene?.id;
    if (!id) return;
    if (!sceneMs.has(id)) order.push(id);
    sceneMs.set(id, (sceneMs.get(id) ?? 0) + weights[i]);
  });
  const finished = order.slice(0, -1).map((id) => sceneMs.get(id)!);
  const avg = finished.length ? finished.reduce((a, b) => a + b, 0) / finished.length : DEFAULT_SCENE_MS;
  const planned = timeline.start?.outline.length ?? 0;
  // the scene being written counts as at least an average one
  const current = order.length ? Math.max(0, avg - sceneMs.get(order[order.length - 1])!) : 0;
  const remaining = Math.max(0, planned - order.length) * avg;
  return known + current + remaining + END_MS;
}

/**
 * How far through the lesson the main track is, 0..1. `now` and a playing caption give the part of the
 * current sentence already spoken, so the value moves continuously while the teacher talks.
 */
export function lessonFraction(timeline: Timeline, pos: Position, caption: Caption | null, now: number, live: boolean): number {
  const items = timeline.items;
  if (!items.length) return 0;
  const weights = items.map(itemMs);
  const total = lessonMs(timeline, weights);
  const index = Math.min(pos.index, items.length);
  let done = 0;
  for (let i = 0; i < index; i++) done += weights[i];

  const item = items[index];
  if (item) {
    const chunks = chunkMs(item);
    const k = pos.chunk ?? -1;
    if (k >= 0 && chunks.length) {
      // the step's extra time comes first (the drawing that leads it), then its sentences
      done += weights[index] - chunks.reduce((a, b) => a + b, 0);
      for (let c = 0; c < Math.min(k, chunks.length); c++) done += chunks[c];
      if (live && caption && k < chunks.length) {
        const spoken = Math.min(1, Math.max(0, (now - caption.startedAt) / Math.max(1, caption.durationMs)));
        done += spoken * chunks[k];
      }
    }
  }
  return Math.min(1, Math.max(0, done / total));
}
