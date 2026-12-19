'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Play, RotateCcw, Trash2, RefreshCw, Plus, GraduationCap } from 'lucide-react';
import type { CourseSummary, LessonSummary } from '@liveai/protocol';
import { DEPTH_LABEL, hours, ProgressBar } from '../course/shared';
import { api } from '@/lib/net/api';
import { btnCls, Card, Shell } from './Shell';

const STATUS: Record<LessonSummary['status'], { label: string; cls: string }> = {
  complete: { label: 'complete', cls: 'text-emerald-300 border-emerald-700/60' },
  incomplete: { label: 'incomplete', cls: 'text-amber-300 border-amber-700/60' },
  paused: { label: 'paused', cls: 'text-sky-300 border-sky-700/60' },
  generating: { label: 'generating', cls: 'text-violet-300 border-violet-700/60' },
};

function minutes(ms: number | null) {
  if (!ms) return null;
  const m = Math.max(1, Math.round(ms / 60000));
  return `~${m} min`;
}

/** Past lessons: resume where you left off, restart, or delete. */
export default function LibraryView() {
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [tab, setTab] = useState<'courses' | 'quick'>('quick');
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read the tab from the URL once
    if (new URLSearchParams(window.location.search).get('tab') === 'courses') setTab('courses');
  }, []);

  const load = useCallback(async () => {
    try {
      const [ls, cs] = await Promise.all([api.lessons(), api.courses()]);
      setLessons(ls);
      setCourses(cs);
      setError(null);
    } catch (e) {
      setError((e as Error).message || 'The tutor API is not reachable.');
      setLessons([]);
      setCourses([]);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on mount
    void load();
  }, [load]);

  const remove = async (id: string) => {
    setConfirm(null);
    await api.deleteLesson(id).catch((e: Error) => setError(e.message));
    void load();
  };

  return (
    <Shell
      title="Library"
      actions={
        <button className={btnCls} onClick={() => void load()}>
          <RefreshCw size={14} /> Refresh
        </button>
      }
    >
      {error && (
        <Card title="Can't load lessons" hint="Start the API (pnpm dev from the project root). The demo lessons in the classroom still work offline.">
          <p className="text-sm text-amber-300">{error}</p>
        </Card>
      )}
      <div className="mb-5 flex items-center gap-1 border-b border-[var(--line)]">
        {(['courses', 'quick'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`-mb-px border-b-2 px-4 py-2 text-sm ${tab === t ? 'border-[var(--accent)] text-[var(--text)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--text)]'}`}>
            {t === 'courses' ? `Courses${courses ? ` (${courses.length})` : ''}` : `Quick classes${lessons ? ` (${lessons.length})` : ''}`}
          </button>
        ))}
        {tab === 'courses' && (
          <Link href="/courses/new" className={`${btnCls} mb-1 ml-auto`}>
            <Plus size={14} /> New course
          </Link>
        )}
      </div>
      {tab === 'courses' && (
        <>
          {courses?.length === 0 && !error && (
            <p className="text-[var(--muted)]">
              No courses yet. <Link className="text-[var(--accent)] underline" href="/courses/new">Plan your first course</Link>: pick a topic and how deep to go.
            </p>
          )}
          <ul className="space-y-3">
            {courses?.map((c) => (
              <li key={c.id} className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
                <div className="flex flex-wrap items-start gap-3">
                  <GraduationCap size={20} className="mt-1 text-[var(--accent)]" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/courses/${c.id}`} className="truncate text-lg font-semibold hover:text-[var(--accent)]">
                      {c.title}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                      <span>{DEPTH_LABEL[c.depth].label}</span>
                      <span>· {c.language.startsWith('hi') ? 'हिन्दी' : 'English'}</span>
                      <span>
                        · {c.classCount} classes, {hours(c.totalMinutes)}
                      </span>
                      {c.status !== 'ready' && <span className="rounded-full border border-amber-700/60 px-2 py-0.5 text-amber-300">{c.status}</span>}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <ProgressBar course={c} className="max-w-xs flex-1" />
                      <span className="text-xs text-[var(--muted)]">
                        {c.completedCount}/{c.classCount}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {c.classCount > 0 && (
                      <Link className={btnCls} href={`/?course=${encodeURIComponent(c.id)}${c.lastClassId ? `&class=${encodeURIComponent(c.lastClassId)}` : ''}`}>
                        <Play size={14} /> {c.completedCount ? 'Continue' : 'Start'}
                      </Link>
                    )}
                    <Link className={btnCls} href={`/courses/${c.id}`}>
                      Overview
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === 'quick' && lessons === null && <p className="text-[var(--muted)]">Loading…</p>}
      {tab === 'quick' && lessons?.length === 0 && !error && (
        <p className="text-[var(--muted)]">
          No lessons yet. <Link className="text-[var(--accent)] underline" href="/">Ask the teacher something</Link> and it will show up here.
        </p>
      )}
      {tab === 'quick' && <ul className="space-y-3">
        {lessons?.map((l) => {
          const st = STATUS[l.status];
          const canResume = !!l.lastPosition?.step;
          return (
            <li key={l.id} className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-semibold">{l.title}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span className={`rounded-full border px-2 py-0.5 ${st.cls}`}>{st.label}</span>
                    <span>{new Date(l.createdAt).toLocaleString()}</span>
                    {minutes(l.durationMs) && <span>· {minutes(l.durationMs)}</span>}
                    {!!l.questionCount && <span>· {l.questionCount} question{l.questionCount === 1 ? '' : 's'}</span>}
                    <span>
                      · {l.provider}
                      {l.model ? ` / ${l.model}` : ''}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {canResume && (
                    <Link className={btnCls} href={`/?lesson=${encodeURIComponent(l.id)}&resume=1`}>
                      <Play size={14} /> Resume
                    </Link>
                  )}
                  <Link className={btnCls} href={`/?lesson=${encodeURIComponent(l.id)}`}>
                    <RotateCcw size={14} /> {canResume ? 'Restart' : 'Play'}
                  </Link>
                  {confirm === l.id ? (
                    <>
                      <button className={`${btnCls} border-red-700 text-red-300`} onClick={() => void remove(l.id)}>
                        Delete for good
                      </button>
                      <button className={btnCls} onClick={() => setConfirm(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <button className={btnCls} aria-label={`Delete ${l.title}`} onClick={() => setConfirm(l.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>}
    </Shell>
  );
}
