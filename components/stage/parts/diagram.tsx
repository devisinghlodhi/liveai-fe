'use client';

import { motion } from 'motion/react';
import { DynamicIcon, type IconName } from 'lucide-react/dynamic';
import { useEffect, useState } from 'react';
import { RoughArrow, RoughShape, roundedRect } from '../rough';
import { isDrawn, useFocusOpacity, useTiming, type ComponentViewProps } from '../context';

interface DNode {
  id: string;
  label: string;
  icon?: string;
  group?: string;
}
interface DEdge {
  from: string;
  to: string;
  label?: string;
}
export interface DiagramLayout {
  width: number;
  height: number;
  nodes: Record<string, { x: number; y: number; w: number; h: number }>;
  edges: Record<string, [number, number][]>;
  /** Centre of each edge label, placed by elk so it never overlaps nodes. */
  labels: Record<string, { x: number; y: number }>;
}

const LABEL_FONT = 19;
const labelWidth = (text: string) => text.length * LABEL_FONT * 0.5 + 28;

const NODE_H = 84;
const layoutCache = new Map<string, Promise<DiagramLayout>>();
let elkPromise: Promise<any> | null = null;

function nodeWidth(n: DNode) {
  return Math.max(150, Math.min(320, n.label.length * 15 + (n.icon ? 54 : 0) + 44));
}

/** elkjs layered layout. The LLM never gives coordinates. Cached by content. */
export function layoutDiagram(nodes: DNode[], edges: DEdge[], direction: 'LR' | 'TB'): Promise<DiagramLayout> {
  const key = JSON.stringify([nodes.map((n) => [n.id, n.label, !!n.icon]), edges.map((e) => [e.from, e.to, e.label ?? '']), direction]);
  let p = layoutCache.get(key);
  if (p) return p;
  elkPromise ??= import('elkjs/lib/elk.bundled.js').then((m) => new m.default());
  p = elkPromise.then(async (elk) => {
    const graph = await elk.layout({
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': direction === 'TB' ? 'DOWN' : 'RIGHT',
        'elk.spacing.nodeNode': '56',
        'elk.layered.spacing.nodeNodeBetweenLayers': '120',
        'elk.edgeRouting': 'POLYLINE',
        'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
        'elk.edgeLabels.placement': 'CENTER',
        'elk.spacing.edgeLabel': '8',
      },
      children: nodes.map((n) => ({ id: n.id, width: nodeWidth(n), height: NODE_H })),
      edges: edges.map((e, i) => ({
        id: `e${i}`,
        sources: [e.from],
        targets: [e.to],
        labels: e.label ? [{ id: `l${i}`, text: e.label, width: labelWidth(e.label), height: LABEL_FONT + 16 }] : [],
      })),
    });
    const out: DiagramLayout = { width: graph.width ?? 0, height: graph.height ?? 0, nodes: {}, edges: {}, labels: {} };
    for (const c of graph.children ?? []) out.nodes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 };
    (graph.edges ?? []).forEach((e: any, i: number) => {
      const s = e.sections?.[0];
      if (!s) return;
      const pts: [number, number][] = [[s.startPoint.x, s.startPoint.y], ...(s.bendPoints ?? []).map((b: any) => [b.x, b.y] as [number, number]), [s.endPoint.x, s.endPoint.y]];
      const key = `${edges[i].from}>${edges[i].to}`;
      out.edges[key] = pts;
      const l = e.labels?.[0];
      if (l && l.x !== undefined) out.labels[key] = { x: l.x + l.width / 2, y: l.y + l.height / 2 };
    });
    return out;
  });
  p.catch(() => layoutCache.delete(key));
  layoutCache.set(key, p);
  return p;
}

const GROUP_COLORS = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)'];

export function DiagramView({ entry, box }: ComponentViewProps) {
  const nodes = entry.props.nodes as DNode[];
  const edges = (entry.props.edges ?? []) as DEdge[];
  const direction = (entry.props.direction ?? 'LR') as 'LR' | 'TB';
  const [layouts, setLayouts] = useState<{ asked: NonNullable<DiagramLayout | null>; other: NonNullable<DiagramLayout | null> } | null>(null);
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);

  useEffect(() => {
    let live = true;
    // lay it out both ways: the board slot may suit the other direction better (bigger, more readable labels)
    const other = direction === 'TB' ? 'LR' : 'TB';
    Promise.all([layoutDiagram(nodes, edges, direction), layoutDiagram(nodes, edges, other)])
      .then(([asked, alt]) => live && setLayouts({ asked: asked!, other: alt! }))
      .catch((e) => console.warn('[diagram] layout failed', e));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(nodes), JSON.stringify(edges), direction]);

  if (!layouts) return <div className="h-full w-full" />;
  const pad = 30;
  const fitOf = (l: { width: number; height: number }) => Math.min(1.5, (box.w - pad * 2) / Math.max(1, l.width), (box.h - pad * 2) / Math.max(1, l.height));
  // keep the teacher's direction unless the other one is clearly more readable in this slot
  const layout = fitOf(layouts.other) > fitOf(layouts.asked) * 1.1 ? layouts.other : layouts.asked;
  const scale = fitOf(layout);
  const ox = (box.w - layout.width * scale) / 2;
  const oy = (box.h - layout.height * scale) / 2;
  const groups = [...new Set(nodes.map((n) => n.group ?? ''))];
  const colorOf = (n: DNode) => GROUP_COLORS[Math.max(0, groups.indexOf(n.group ?? '')) % GROUP_COLORS.length];

  return (
    <div className="relative h-full w-full">
      <svg width={box.w} height={box.h} className="absolute inset-0 overflow-visible">
        <g transform={`translate(${ox} ${oy}) scale(${scale})`}>
          {edges.map((e) => {
            const key = `${e.from}>${e.to}`;
            const pts = layout.edges[key];
            if (!pts || !isDrawn(entry, key)) return null;
            return (
              <g key={key} opacity={Math.max(op(e.from), op(e.to))}>
                <RoughArrow points={pts} seed={`${entry.stepId}-${key}`} stroke="var(--ink-soft)" draw={t.draw} duration={t.dur(0.6)} strokeWidth={2.2} />
              </g>
            );
          })}
        </g>
      </svg>
      {nodes.map((n) => {
        const r = layout.nodes[n.id];
        if (!r) return null;
        const drawn = isDrawn(entry, n.id);
        const x = ox + r.x * scale;
        const w = r.w * scale;
        // labels keep a readable size when a big diagram is scaled down: a box too short for its label grows
        // around its centre (edges still meet it there) instead of letting the text spill out of it
        const font = Math.max(22, 24 * scale);
        const iconRoom = n.icon && w >= 130 ? Math.max(30, 42 * scale) + 12 : 0;
        const lines = Math.min(2, Math.ceil((n.label.length * font * 0.52) / Math.max(40, w - 32 - iconRoom)));
        const h = Math.max(r.h * scale, lines * font * 1.4 + 14);
        const y = oy + r.y * scale - (h - r.h * scale) / 2;
        return (
          <motion.div
            key={n.id}
            data-target={n.id}
            className="absolute"
            initial={false}
            animate={{ left: x, top: y, width: w, height: h, opacity: drawn ? op(n.id) : 0 }}
            transition={{ duration: t.instant ? 0 : t.dur(0.5) }}
            style={{ left: x, top: y, width: w, height: h }}
          >
            {drawn && (
              <>
                <motion.div
                  className="board-card absolute inset-0"
                  style={{ ['--tone' as string]: colorOf(n) }}
                  initial={t.instant ? false : { opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: t.dur(0.25), duration: t.dur(0.45), ease: 'easeOut' }}
                />
                <svg className="absolute inset-0 overflow-visible" width={w} height={h}>
                  <RoughShape shape={{ kind: 'path', d: roundedRect(1.5, 1.5, w - 3, h - 3, 16) }} seed={`${entry.stepId}-${n.id}`} stroke={colorOf(n)} draw={t.draw} duration={t.dur(0.7)} roughness={0.7} strokeWidth={2.4} />
                </svg>
                <motion.div
                  className="font-hand relative flex h-full items-center justify-center gap-3 px-4 text-center text-[var(--ink)]"
                  style={{ fontSize: font }}
                  initial={t.instant ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: t.dur(0.35), duration: t.dur(0.3) }}
                >
                  {/* in a box shrunk with a big diagram the label needs the room: the icon goes first */}
                  {n.icon && w >= 130 && (
                    <span
                      className="flex shrink-0 items-center justify-center rounded-full"
                      style={{ width: Math.max(30, 42 * scale), height: Math.max(30, 42 * scale), background: `color-mix(in srgb, ${colorOf(n)} 26%, transparent)`, color: colorOf(n) }}
                    >
                      <DynamicIcon name={n.icon as IconName} size={Math.max(16, 24 * scale)} strokeWidth={2} fallback={() => null} />
                    </span>
                  )}
                  <span title={n.label} className="line-clamp-2 min-w-0 leading-normal [overflow-wrap:anywhere]">
                    {n.label}
                  </span>
                </motion.div>
              </>
            )}
          </motion.div>
        );
      })}
      {edges.map((e) => {
        const key = `${e.from}>${e.to}`;
        const pts = layout.edges[key];
        if (!e.label || !pts || !isDrawn(entry, key)) return null;
        const mid = pts[Math.floor(pts.length / 2)];
        const prev = pts[Math.floor(pts.length / 2) - 1] ?? pts[0];
        const at = layout.labels[key] ?? { x: (mid[0] + prev[0]) / 2, y: (mid[1] + prev[1]) / 2 };
        return (
          <motion.div
            key={`label-${key}`}
            className="font-hand pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full px-3 py-0.5 text-[var(--ink)]"
            style={{
              left: ox + at.x * scale,
              top: oy + at.y * scale,
              fontSize: Math.max(14, LABEL_FONT * scale),
              background: 'color-mix(in srgb, var(--board) 88%, var(--ink) 12%)',
              boxShadow: '0 0 0 1px color-mix(in srgb, var(--ink) 18%, transparent)',
              opacity: Math.max(op(e.from), op(e.to)),
            }}
            initial={t.instant ? false : { opacity: 0, scale: 0.8 }}
            animate={{ opacity: Math.max(op(e.from), op(e.to)), scale: 1 }}
            transition={{ delay: t.dur(0.5), duration: t.dur(0.3) }}
          >
            {e.label}
          </motion.div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- sequence */

export function SequenceView({ entry, box }: ComponentViewProps) {
  const actors = entry.props.actors as string[];
  const messages = entry.props.messages as { id?: string; from: string; to: string; text: string }[];
  const t = useTiming();
  const op = useFocusOpacity(entry.stepId);
  const colW = box.w / actors.length;
  const xOf = (a: string) => colW * actors.indexOf(a) + colW / 2;
  const headH = 64;
  const rowH = Math.min(70, (box.h - headH - 30) / Math.max(1, messages.length));
  return (
    <div className="relative h-full w-full">
      <svg width={box.w} height={box.h} className="absolute inset-0 overflow-visible">
        {actors.map((a, i) => (
          <g key={a} data-target={a}>
            <rect x={xOf(a) - Math.min(110, colW / 2 - 10)} y={4} width={Math.min(220, colW - 20)} height={headH - 12} rx={14} fill={`color-mix(in srgb, var(--c${(i % 5) + 1}) 16%, transparent)`} />
            <RoughShape shape={{ kind: 'path', d: roundedRect(xOf(a) - Math.min(110, colW / 2 - 10), 4, Math.min(220, colW - 20), headH - 12, 14) }} seed={`${entry.stepId}-${a}`} stroke={`var(--c${(i % 5) + 1})`} draw={t.draw} duration={t.dur(0.5)} roughness={0.7} />
            <RoughShape shape={{ kind: 'line', x1: xOf(a), y1: headH, x2: xOf(a), y2: box.h - 6 }} seed={`${entry.stepId}-${a}-life`} stroke="var(--ink-soft)" strokeWidth={1.4} roughness={0.5} draw={t.draw} duration={t.dur(0.6)} />
            <text x={xOf(a)} y={headH / 2 + 6} textAnchor="middle" className="font-hand" fontSize={24} fill="var(--ink)">
              {(entry.props.actorLabels as Record<string, string> | undefined)?.[a] ?? a}
            </text>
          </g>
        ))}
        {messages.map((m, i) => {
          const id = m.id ?? `messages.${i}`;
          if (!isDrawn(entry, id)) return null;
          const y = headH + 20 + rowH * (i + 0.6);
          const x1 = xOf(m.from);
          const x2 = xOf(m.to);
          const self = x1 === x2;
          const pts: [number, number][] = self ? [[x1, y - 12], [x1 + 60, y - 12], [x1 + 60, y + 12], [x1 + 4, y + 12]] : [[x1, y], [x2 + (x2 > x1 ? -6 : 6), y]];
          return (
            <g key={id} opacity={op(id)}>
              <RoughArrow points={pts} seed={`${entry.stepId}-${id}`} stroke={`var(--c${(i % 5) + 1})`} draw={t.draw} duration={t.dur(0.5)} />
              <motion.text x={self ? x1 + 70 : (x1 + x2) / 2} y={y - 10} textAnchor={self ? 'start' : 'middle'} className="font-hand" fontSize={Math.min(22, rowH * 0.4)} fill="var(--ink)" initial={t.instant ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: t.dur(0.3) }}>
                {m.text}
              </motion.text>
            </g>
          );
        })}
      </svg>
      {messages.map((m, i) => {
        const id = m.id ?? `messages.${i}`;
        const y = headH + 20 + rowH * (i + 0.6);
        const x1 = xOf(m.from);
        const x2 = xOf(m.to);
        return <div key={id} data-target={id} className="pointer-events-none absolute" style={{ left: Math.min(x1, x2), top: y - rowH / 2, width: Math.max(60, Math.abs(x2 - x1)), height: rowH * 0.8 }} />;
      })}
    </div>
  );
}
