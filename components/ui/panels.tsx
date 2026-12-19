'use client';

import { useT } from '@/lib/i18n';
import { useId, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { stripCues, type Timeline } from '@liveai/protocol';
import type { EngineSnapshot } from '@/lib/player/engine';
import type { BoardState } from '@/lib/board';
import { useTutor, type Metrics } from '@/lib/store';

/** Collapsible side panel: outline and transcript. */
export function SidePanel({ timeline, player, onSeek, course }: { timeline: Timeline; player: EngineSnapshot; onSeek: (i: number) => void; course?: ReactNode }) {
  const t = useT();
  const [picked, setTab] = useState<'course' | 'outline' | 'transcript' | null>(null);
  const tab = picked ?? (course ? 'course' : 'outline');
  const current = player.track === 'main' ? player.pos.index : (player.mainPos?.index ?? 0);
  const firstOfScene = new Map<string, number>();
  timeline.items.forEach((it, i) => it.kind === 'step' && it.scene && !firstOfScene.has(it.scene.id) && firstOfScene.set(it.scene.id, i));
  const pill = useId();
  const tabBtn = (t: NonNullable<typeof picked>, label: string) => (
    <button onClick={() => setTab(t)} className={`relative rounded-lg px-3 py-1.5 text-sm transition-colors ${tab === t ? 'text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
      {tab === t && <motion.span layoutId={pill} className="absolute inset-0 rounded-lg border border-[var(--line)] bg-white/[0.07]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
      <span className="relative">{label}</span>
    </button>
  );
  return (
    <aside className="flex h-full min-h-0 flex-col rounded-2xl glass">
      <div className="flex gap-1 border-b border-[var(--line)] p-2" role="tablist">
        {course && tabBtn('course', t('Course'))}
        {tabBtn('outline', t('Outline'))}
        {tabBtn('transcript', t('Transcript'))}
      </div>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto p-3 text-sm">
        {tab === 'course' && course}
        {tab === 'outline' &&
          (timeline.start ? (
            <div className="flex flex-col gap-3">
              <div className="text-base font-semibold">{timeline.start.title}</div>
              {/* a timeline: done steps are filled, the current one glows, the rail fills as the lesson goes */}
              <ol className="relative flex flex-col">
                {timeline.scenes.map((sc, i) => {
                  const idx = firstOfScene.get(sc.id);
                  const nextIdx = timeline.scenes[i + 1] ? (firstOfScene.get(timeline.scenes[i + 1].id) ?? Infinity) : Infinity;
                  const active = idx !== undefined && current >= idx && current < nextIdx;
                  const done = idx !== undefined && current >= nextIdx;
                  const last = i === timeline.scenes.length - 1;
                  return (
                    <li key={sc.id} className="relative pl-7">
                      {!last && (
                        <span className="absolute left-[9px] top-6 h-[calc(100%-12px)] w-px bg-[var(--line)]">
                          <span className="block w-px bg-[image:var(--ai-grad)] transition-[height] duration-500" style={{ height: done ? '100%' : '0%' }} />
                        </span>
                      )}
                      <span
                        className={`absolute left-[4px] top-[13px] h-[11px] w-[11px] rounded-full border transition-all duration-300 ${
                          active ? 'scale-110 border-transparent bg-[image:var(--ai-grad)] shadow-[0_0_12px_var(--ai-1)]' : done ? 'border-transparent bg-[color-mix(in_srgb,var(--ai-2)_70%,transparent)]' : 'border-[var(--line-strong)] bg-transparent'
                        }`}
                      />
                      <button
                        disabled={idx === undefined}
                        onClick={() => idx !== undefined && onSeek(idx)}
                        className={`w-full rounded-lg px-2.5 py-2 text-left transition-colors ${active ? 'bg-white/[0.06] font-medium text-[var(--text)]' : done ? 'text-[var(--muted)] hover:text-[var(--text)]' : 'text-[var(--text)]/80 hover:bg-white/[0.04]'}`}
                      >
                        {sc.title ?? sc.id}
                      </button>
                    </li>
                  );
                })}
              </ol>
              {timeline.start.outline.length > timeline.scenes.length && (
                <div className="text-xs text-[var(--muted)]">Planned: {timeline.start.outline.slice(timeline.scenes.length).join(' · ')}</div>
              )}
              {timeline.asides.length > 0 && (
                <div>
                  <div className="mb-1 mt-2 text-xs uppercase tracking-wide text-[var(--muted)]">{t('Your questions')}</div>
                  {timeline.asides.map((a) => (
                    <div key={a.id} className="rounded-lg px-3 py-1.5 text-[var(--muted)]">
                      • {a.start.reason || t('Side note')}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <p className="text-[var(--muted)]">{t('Ask a question to start a lesson. The outline appears here.')}</p>
          ))}
        {tab === 'transcript' && (
          <div className="flex flex-col gap-2">
            {timeline.items.slice(0, current + 1).map((it, i) =>
              it.kind === 'step' && it.step.narration ? (
                <button key={it.key} onClick={() => onSeek(i)} className={`rounded-lg px-2 py-1 text-left leading-relaxed hover:bg-[var(--panel-2)] ${i === current ? 'text-[var(--text)]' : 'text-[var(--muted)]'}`}>
                  {stripCues(it.step.say && !it.step.narration ? it.step.say : it.step.narration)}
                </button>
              ) : null,
            )}
            {current === 0 && <p className="text-[var(--muted)]">{t('The full transcript appears here as the lesson plays.')}</p>}
          </div>
        )}
      </div>
    </aside>
  );
}

/** Dev overlay (?debug=1): latency metrics and player internals. */
export function DebugOverlay({ metrics, player, board }: { metrics: Metrics; player: EngineSnapshot; board: BoardState }) {
  const s = useTutor();
  const row = (k: string, v: unknown) => (
    <div className="flex justify-between gap-4">
      <span className="text-white/50">{k}</span>
      <span className="tabular-nums">{v === undefined || v === null ? '—' : String(v)}</span>
    </div>
  );
  return (
    <div className="fixed bottom-4 left-4 z-50 w-72 rounded-xl bg-black/85 p-3 font-mono text-[11px] text-white shadow-xl">
      <div className="mb-1 font-bold text-amber-300">debug</div>
      {row('status', player.status)}
      {row('track', player.track)}
      {row('pos', `${player.pos.index}:${player.pos.chunk}`)}
      {row('connection', s.connection)}
      {row('source', s.source)}
      {row('generating', s.generating)}
      {row('events', s.events.length)}
      {row('provider', metrics.provider ?? s.gen?.provider)}
      {row('ttft ms (server)', metrics.ttftMs)}
      {row('first event ms', metrics.firstEventMs)}
      {row('first audio ms', metrics.firstAudioMs)}
      {row('tts', s.ttsMode)}
      {row('board layout', board.layout)}
      {row('missed cues', board.missed.length)}
      {board.missed.length > 0 && <div className="mt-1 truncate text-white/50">{board.missed.slice(-3).join(' ')}</div>}
    </div>
  );
}
