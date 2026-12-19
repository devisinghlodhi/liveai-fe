import {
  targetIdsOf,
  type ComponentName,
  type Cue,
  type Layout,
  type LessonEndEvent,
  type LessonStartEvent,
  type Slot,
  type StepItem,
  type TimelineItem,
} from '@liveai/protocol';

/* The board is a pure function of the timeline and the position:
 *   board = reduce(items[0..index-1] fully) + start(items[index]) + cues(chunks[0..chunk])
 * so seeking anywhere rebuilds exactly the frame sequential play would show. */

export interface SlotEntry {
  stepId: string;
  seq: number;
  c: ComponentName;
  props: Record<string, any>;
  /** Every cue-targetable id in the component, plus edge keys "from>to". */
  allIds: string[];
  drawn: string[];
  progressive: boolean;
  complete: boolean;
  lines: [number, number] | null;
  erased: string[];
  dimmed: string[];
}

export interface Annotation {
  kind: 'circle' | 'underline';
  stepId: string;
  target: string;
  n: number;
}
export interface AdhocArrow {
  stepId: string;
  from: string;
  to: string;
  n: number;
}
export interface TargetRef {
  stepId: string;
  /** '' means the whole component. */
  target: string;
}

export interface BoardState {
  sceneId: string | null;
  sceneTitle: string | null;
  layout: Layout;
  /** Incremented on every board clear (keys the eraser wipe animation). */
  clears: number;
  /**
   * What is on the board, by place. Fixed layouts use their named slots; flowing layouts (board, full) use
   * 'main' for the first item and 'f<seq>' keys for items added beside it, arranged on screen by flowRects.
   */
  slots: Partial<Record<BoardKey, SlotEntry>>;
  /** Places in the order they were last filled, newest last. */
  order: BoardKey[];
  focus: TargetRef | null;
  pointer: TargetRef | null;
  zoom: TargetRef | null;
  annotations: Annotation[];
  arrows: AdhocArrow[];
  agenda: LessonStartEvent | null;
  recap: LessonEndEvent | null;
  currentStepId: string | null;
  /** Cues that could not be applied (missing target etc.), for the debug overlay. */
  missed: string[];
  n: number;
}

export const emptyBoard = (layout: Layout = 'board'): BoardState => ({
  sceneId: null,
  sceneTitle: null,
  layout,
  clears: 0,
  slots: {},
  order: [],
  focus: null,
  pointer: null,
  zoom: null,
  annotations: [],
  arrows: [],
  agenda: null,
  recap: null,
  currentStepId: null,
  missed: [],
  n: 0,
});

/* ------------------------------------------------------------------ slots */

/** A place on the board: a named slot, or a flowing item's key. */
export type BoardKey = Slot | `f${number}`;

/** Layouts where the board builds up like a teacher's whiteboard instead of swapping one item per slot. */
export const FLOW_LAYOUTS: ReadonlySet<Layout> = new Set(['board', 'full', 'code']);
/** Switches for the dev audit page (/audit), which compares the board with and without them. */
export const boardOptions = { flow: true, fit: true };
export const isFlow = (layout: Layout) => boardOptions.flow && FLOW_LAYOUTS.has(layout);
/** At most this many items stay up in a flowing scene; the oldest leaves when another arrives. */
export const FLOW_MAX = 3;
/** Components that hold one idea at a time: a new one replaces the old instead of joining it. */
const REPLACE_KINDS: ReadonlySet<ComponentName> = new Set(['title', 'note', 'analogy', 'code', 'chart', 'math', 'icon', 'html', 'image']);

/**
 * Where a step goes in a flowing scene. The same kind of component sharing ids with one on the board is that
 * one being built up (a diagram repeated with more nodes): it replaces it in place. Otherwise it joins the board.
 */
export function flowKey(state: BoardState, c: ComponentName, allIds: string[], seq: number): { key: BoardKey; drop: BoardKey[] } {
  const entries = state.order.map((k) => [k, state.slots[k]!] as const).filter(([, e]) => e);
  const same = entries.filter(([, e]) => e.c === c);
  const build = same.find(([, e]) => e.allIds.some((id) => allIds.includes(id))) ?? (REPLACE_KINDS.has(c) ? same[same.length - 1] : undefined);
  if (build) return { key: build[0], drop: [] };
  const key: BoardKey = entries.length === 0 ? 'main' : `f${seq}`;
  // a big opening title has done its job once content arrives (the scene title stays in the header)
  const drop: BoardKey[] = c === 'title' ? [] : entries.filter(([, e]) => e.c === 'title').map(([k]) => k);
  const left = entries.filter(([k]) => !drop.includes(k));
  for (let i = 0; left.length - i >= FLOW_MAX; i++) drop.push(left[i][0]);
  return { key, drop };
}

export const LAYOUT_SLOTS: Record<Layout, Slot[]> = {
  board: ['main', 'top', 'bottom'],
  full: ['main', 'top', 'bottom'],
  cards: ['main'],
  split: ['left', 'right', 'top', 'bottom'],
  code: ['main', 'right', 'bottom'],
};

export function resolveSlot(state: BoardState, c: ComponentName, wanted: unknown): Slot {
  const valid = LAYOUT_SLOTS[state.layout];
  if (typeof wanted === 'string' && (valid as string[]).includes(wanted)) return wanted as Slot;
  const has = (s: Slot) => Boolean(state.slots[s]);
  switch (state.layout) {
    case 'cards':
      return 'main';
    case 'split': {
      if (c === 'title' && !has('top')) return 'top';
      if (!has('left')) return 'left';
      if (!has('right')) return 'right';
      const li = state.order.lastIndexOf('left');
      const ri = state.order.lastIndexOf('right');
      return li < ri ? 'left' : 'right';
    }
    case 'code':
      return c === 'code' ? 'main' : has('main') ? 'right' : 'main';
    default:
      if (c === 'title') return has('main') ? 'top' : 'main';
      if ((c === 'note' || c === 'analogy') && has('main') && state.slots.main?.c !== 'title') return 'bottom';
      return 'main';
  }
}

export function allIdsOf(c: ComponentName, props: Record<string, any>): string[] {
  const ids = targetIdsOf(c, props);
  if (c === 'diagram') for (const e of props.edges ?? []) ids.push(`${e.from}>${e.to}`);
  if (c === 'sequence') (props.messages ?? []).forEach((m: any, i: number) => !m.id && ids.push(`messages.${i}`));
  return ids;
}

const INDEX_KEYS: Partial<Record<ComponentName, string>> = {
  bullets: 'items',
  diagram: 'nodes',
  math: 'steps',
  compare: 'columns',
  timeline: 'events',
  sequence: 'messages',
  chart: 'series',
};

/** "items.2" -> the id of items[2] (0-based). Plain ids pass through. */
function normalizeId(entry: SlotEntry, id: string): string {
  const m = /^([a-z]+)\.(\d+)$/i.exec(id);
  if (!m) return id;
  const key = INDEX_KEYS[entry.c];
  if (key !== m[1]) return id;
  const item = entry.props[key]?.[Number(m[2])];
  return item?.id ?? id;
}

function entriesNewestFirst(state: BoardState, stepId: string | null): [BoardKey, SlotEntry][] {
  const list: [BoardKey, SlotEntry][] = [];
  const cur = Object.entries(state.slots).find(([, e]) => e?.stepId === stepId) as [BoardKey, SlotEntry] | undefined;
  if (cur) list.push(cur);
  for (let i = state.order.length - 1; i >= 0; i--) {
    const s = state.order[i];
    const e = state.slots[s];
    if (e && e !== cur?.[1] && !list.some(([, x]) => x === e)) list.push([s, e]);
  }
  return list;
}

export function resolveTarget(state: BoardState, stepId: string | null, target: string): { slot: BoardKey; entry: SlotEntry; id: string } | null {
  if (!target) return null;
  for (const [slot, entry] of entriesNewestFirst(state, stepId)) {
    if (entry.stepId === target) return { slot, entry, id: '' };
    const id = normalizeId(entry, target);
    if (entry.allIds.includes(id) && !entry.erased.includes(id)) return { slot, entry, id };
    if (entry.c === 'html') return { slot, entry, id }; // data-id targets live inside the iframe
  }
  return null;
}

/* ---------------------------------------------------------------- reducer */

const PROGRESSIVE = new Set(['draw', 'reveal', 'arrow']);

function cueTargets(item: StepItem): Cue[] {
  return item.chunks.flatMap((c) => c.cues);
}

function withEntry(state: BoardState, slot: BoardKey, entry: SlotEntry): BoardState {
  return { ...state, slots: { ...state.slots, [slot]: entry } };
}

const add = (arr: string[], ...ids: string[]) => {
  const out = [...arr];
  for (const id of ids) if (id && !out.includes(id)) out.push(id);
  return out;
};

export function applyItemStart(state: BoardState, item: TimelineItem): BoardState {
  let s: BoardState = { ...state, n: state.n + 1 };
  switch (item.kind) {
    case 'start':
      return { ...s, agenda: item.start };
    case 'end':
      return { ...s, recap: item.end, pointer: null, focus: null, zoom: null };
    case 'check':
      return s;
    case 'cue':
      return item.cue ? applyCue(s, s.currentStepId, item.cue) : { ...s, missed: [...s.missed, item.event.action] };
    case 'step': {
      const step = item.step;
      if (item.sceneStart && item.scene) {
        const sc = item.scene;
        const changeLayout = sc.layout !== s.layout;
        const clear = sc.clear || changeLayout || s.sceneId === null;
        s = {
          ...s,
          sceneId: sc.id,
          sceneTitle: sc.title ?? null,
          layout: sc.layout,
          agenda: null,
          ...(clear ? { slots: {}, order: [], annotations: [], arrows: [], clears: s.clears + (sc.clear && s.sceneId ? 1 : 0) } : {}),
        };
      } else if (item.sceneStart) s = { ...s, agenda: null };
      const allIds = allIdsOf(step.c, step.props);
      let slot: BoardKey;
      if (isFlow(s.layout)) {
        const placed = flowKey(s, step.c, allIds, item.seq);
        slot = placed.key;
        if (placed.drop.length) {
          const slots = { ...s.slots };
          const gone = placed.drop.map((k) => slots[k]?.stepId);
          for (const k of placed.drop) delete slots[k];
          s = {
            ...s,
            slots,
            order: s.order.filter((o) => !placed.drop.includes(o)),
            annotations: s.annotations.filter((a) => !gone.includes(a.stepId)),
            arrows: s.arrows.filter((a) => !gone.includes(a.stepId)),
          };
        }
      } else slot = resolveSlot(s, step.c, step.props.slot);
      const prev = s.slots[slot];
      const targets = cueTargets(item);
      const draft: SlotEntry = { stepId: step.id, seq: item.seq, c: step.c, props: step.props, allIds, drawn: [], progressive: false, complete: false, lines: null, erased: [], dimmed: [] };
      const progressive = targets.some((cue) => {
        if (!PROGRESSIVE.has(cue.action)) return false;
        if (cue.action === 'arrow') return allIds.includes(`${cue.from}>${cue.to}`);
        const id = normalizeId(draft, cue.target);
        return allIds.includes(id) || id === step.id;
      });
      const inherited = prev && prev.c === step.c ? prev.drawn.filter((id) => allIds.includes(id)) : [];
      const entry: SlotEntry = { ...draft, progressive, drawn: progressive ? inherited : allIds };
      const removed = prev ? prev.stepId : null;
      return {
        ...withEntry(s, slot, entry),
        order: [...s.order.filter((o) => o !== slot), slot],
        currentStepId: step.id,
        focus: null,
        pointer: null,
        annotations: removed ? s.annotations.filter((a) => a.stepId !== removed) : s.annotations,
        arrows: removed ? s.arrows.filter((a) => a.stepId !== removed) : s.arrows,
      };
    }
  }
}

export function applyItemEnd(state: BoardState, item: TimelineItem): BoardState {
  if (item.kind !== 'step') return state;
  const found = Object.entries(state.slots).find(([, e]) => e?.stepId === item.step.id) as [BoardKey, SlotEntry] | undefined;
  if (!found) return state;
  const [slot, e] = found;
  if (e.complete) return state;
  return withEntry(state, slot, { ...e, complete: true, drawn: e.allIds.filter((id) => !e.erased.includes(id)) });
}

export function applyCue(state: BoardState, stepId: string | null, cue: Cue): BoardState {
  const s = { ...state, n: state.n + 1 };
  const miss = () => ({ ...s, missed: [...s.missed, cue.raw] });
  switch (cue.action) {
    case 'pause':
      return s;
    case 'zoom': {
      if (!cue.target || cue.target === 'reset') return { ...s, zoom: null };
      const r = resolveTarget(s, stepId, cue.target);
      return r ? { ...s, zoom: { stepId: r.entry.stepId, target: r.id } } : miss();
    }
    case 'dim': {
      if (!cue.target) {
        const slots = Object.fromEntries(Object.entries(s.slots).map(([k, e]) => [k, e ? { ...e, dimmed: [] } : e]));
        return { ...s, slots, focus: null };
      }
      const r = resolveTarget(s, stepId, cue.target);
      return r ? withEntry(s, r.slot, { ...r.entry, dimmed: add(r.entry.dimmed, r.id || '*') }) : miss();
    }
    case 'erase': {
      if (!cue.target) return { ...s, slots: {}, order: [], annotations: [], arrows: [], clears: s.clears + 1, focus: null, pointer: null, zoom: null };
      const r = resolveTarget(s, stepId, cue.target);
      if (!r) return miss();
      if (!r.id) {
        const slots = { ...s.slots };
        delete slots[r.slot];
        return { ...s, slots, order: s.order.filter((o) => o !== r.slot) };
      }
      return withEntry(s, r.slot, { ...r.entry, erased: add(r.entry.erased, r.id), drawn: r.entry.drawn.filter((d) => d !== r.id) });
    }
    case 'lines': {
      const code =
        (cue.target && resolveTarget(s, stepId, cue.target)) ||
        entriesNewestFirst(s, stepId)
          .filter(([, e]) => e.c === 'code')
          .map(([slot, entry]) => ({ slot, entry, id: '' }))[0];
      if (!code || code.entry.c !== 'code' || !cue.lines) return miss();
      return { ...withEntry(s, code.slot, { ...code.entry, lines: cue.lines }), pointer: { stepId: code.entry.stepId, target: `line-${cue.lines[0]}` } };
    }
    case 'arrow': {
      for (const [slot, entry] of entriesNewestFirst(s, stepId)) {
        const from = normalizeId(entry, cue.from!);
        const to = normalizeId(entry, cue.to!);
        if (entry.allIds.includes(`${from}>${to}`)) {
          return { ...withEntry(s, slot, { ...entry, drawn: add(entry.drawn, from, to, `${from}>${to}`) }), pointer: { stepId: entry.stepId, target: to } };
        }
        if (entry.allIds.includes(from) && entry.allIds.includes(to)) {
          return {
            ...withEntry(s, slot, { ...entry, drawn: add(entry.drawn, from, to) }),
            arrows: [...s.arrows, { stepId: entry.stepId, from, to, n: s.n }],
            pointer: { stepId: entry.stepId, target: to },
          };
        }
      }
      return miss();
    }
    default: {
      const r = resolveTarget(s, stepId, cue.target);
      if (!r) return miss();
      const ref = { stepId: r.entry.stepId, target: r.id };
      const drawn = r.id ? add(r.entry.drawn, r.id) : r.entry.allIds.filter((i) => !r.entry.erased.includes(i));
      let next: BoardState = withEntry(s, r.slot, { ...r.entry, drawn });
      next = { ...next, pointer: ref };
      if (cue.action === 'highlight') next.focus = ref;
      if (cue.action === 'circle' || cue.action === 'underline') {
        next.annotations = [...next.annotations, { kind: cue.action, ...ref, n: s.n }];
      }
      return next;
    }
  }
}

/* ------------------------------------------------------------- positions */

export interface Position {
  index: number;
  /** Chunks of items[index] whose cues have fired: -1 = item started, none fired; -2 = not shown yet (its voice is loading). */
  chunk: number;
}

/** Board after fully playing items[0..index-1]. Memoized per item key prefix. */
export class BoardTracker {
  private keys: string[] = [];
  private snaps: BoardState[] = [];

  constructor(private readonly initial: () => BoardState = () => emptyBoard()) {}

  before(items: TimelineItem[], index: number): BoardState {
    let valid = 0;
    while (valid < this.keys.length && valid < items.length && this.keys[valid] === items[valid].key) valid++;
    this.keys.length = valid;
    this.snaps.length = Math.min(this.snaps.length, valid + 1);
    if (this.snaps.length === 0) this.snaps.push(this.initial());
    while (this.snaps.length <= index && this.snaps.length - 1 < items.length) {
      const i = this.snaps.length - 1;
      this.snaps.push(playItem(this.snaps[i], items[i]));
      this.keys[i] = items[i].key;
    }
    return this.snaps[Math.min(index, this.snaps.length - 1)];
  }

  at(items: TimelineItem[], pos: Position): BoardState {
    const base = this.before(items, pos.index);
    const item = items[pos.index];
    if (!item || pos.chunk < -1) return base;
    return partialItem(base, item, pos.chunk);
  }
}

export function partialItem(base: BoardState, item: TimelineItem, chunk: number): BoardState {
  let s = applyItemStart(base, item);
  if (item.kind === 'step') {
    const stepId = item.step.id;
    for (let k = 0; k <= Math.min(chunk, item.chunks.length - 1); k++) {
      for (const cue of item.chunks[k].cues) s = applyCue(s, stepId, cue);
    }
  }
  return s;
}

export function playItem(base: BoardState, item: TimelineItem): BoardState {
  const n = item.kind === 'step' ? item.chunks.length - 1 : 0;
  return applyItemEnd(partialItem(base, item, n), item);
}

/** Reference implementation: sequential play from scratch (used by tests). */
export function boardAt(items: TimelineItem[], pos: Position, initial = emptyBoard()): BoardState {
  let s = initial;
  for (let i = 0; i < pos.index && i < items.length; i++) s = playItem(s, items[i]);
  return items[pos.index] && pos.chunk >= -1 ? partialItem(s, items[pos.index], pos.chunk) : s;
}
