'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { Orb } from '../ui/orb';
import { spotlight } from '@/lib/ui/spotlight';
import { Play, RotateCcw, Trash2, RefreshCw, Plus, GraduationCap } from 'lucide-react';
import { teachingLanguage, type CourseSummary, type LessonSummary } from '@liveai/protocol';
import { DEPTH_LABEL, hours, ProgressBar } from '../course/shared';
import { api } from '@/lib/net/api';
import { btnCls, Card, Shell } from './Shell';
import { tr, useT } from '@/lib/i18n';

const STATUS: Record<LessonSummary['status'], { label: string; cls: string }> = {
  complete: { label: 'complete', cls: 'text-emerald-300 border-emerald-700/60' },
  incomplete: { label: 'incomplete', cls: 'text-amber-300 border-amber-700/60' },
  paused: { label: 'paused', cls: 'text-sky-300 border-sky-700/60' },
  generating: { label: 'generating', cls: 'text-violet-300 border-violet-700/60' },
};

function minutes(ms: number | null) {
  if (!ms) return null;
  const m = Math.max(1, Math.round(ms / 60000));
  return `~${tr('{n} min', { n: m })}`;
}

/** Past lessons: resume where you left off, restart, or delete. */
export default function LibraryView() {
  const t = useT();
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
      title={t('Library')}
      actions={
        <button className={btnCls} onClick={() => void load()}>
          <RefreshCw size={14} /> {t('Refresh')}
        </button>
      }
    >
      {error && (
        <Card title={t('Can’t load lessons')} hint={t('Start the API (pnpm dev from the project root). The demo lessons in the classroom still work offline.')}>
          <p className="text-sm text-amber-300">{error}</p>
        </Card>
      )}
      <div className="mb-6 flex items-center gap-2 max-sm:mb-4 max-sm:flex-wrap">
        <div className="glass-soft flex items-center gap-1 rounded-xl p-1 max-sm:w-full" role="tablist">
          {(['courses', 'quick'] as const).map((k) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`relative rounded-lg px-4 py-1.5 text-sm max-sm:flex-1 max-sm:px-2 max-sm:py-2.5 transition-colors ${tab === k ? 'text-[var(--text)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>
              {tab === k && <motion.span layoutId="library-tab" className="absolute inset-0 rounded-lg border border-[var(--line)] bg-white/[0.08]" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
              <span className="relative">{k === 'courses' ? `${t('Courses')}${courses ? ` (${courses.length})` : ''}` : `${t('Quick classes')}${lessons ? ` (${lessons.length})` : ''}`}</span>
            </button>
          ))}
        </div>
        {tab === 'courses' && (
          <Link href="/courses/new" className="btn-primary ml-auto px-3.5 py-1.5 text-sm max-sm:w-full max-sm:py-2.5">
            <Plus size={14} /> {t('New course')}
          </Link>
        )}
      </div>
      {tab === 'courses' && (
        <>
          {courses === null && !error && <Skeletons />}
          {courses?.length === 0 && !error && (
            <Empty>
              {t('No courses yet.')} <Link className="text-[var(--accent)] underline" href="/courses/new">{t('Plan your first course')}</Link>: {t('pick a topic and how deep to go.')}
            </Empty>
          )}
          <ul className="space-y-3">
            {courses?.map((c) => (
              <li key={c.id} onPointerMove={spotlight} className="spotlight glass rounded-2xl p-4" style={{ ['--spot' as string]: '#34d399' }}>
                <div className="flex flex-wrap items-start gap-3">
                  <GraduationCap size={20} className="mt-1 text-[var(--accent)]" />
                  <div className="min-w-0 flex-1 max-sm:basis-[70%]">
                    <Link href={`/courses/${c.id}`} className="text-lg font-semibold hover:text-[var(--accent)] max-sm:line-clamp-2 sm:block sm:truncate">
                      {c.title}
                    </Link>
                    <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                      <span>{DEPTH_LABEL[c.depth].label}</span>
                      <span title={t('Teaching language')}>· {teachingLanguage(c.language).native}</span>
                      <span>
                        · {t('{n} classes, {time}', { n: c.classCount, time: hours(c.totalMinutes) })}
                      </span>
                      {c.status !== 'ready' && <span className="rounded-full border border-amber-700/60 px-2 py-0.5 text-amber-300">{t(c.status)}</span>}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <ProgressBar course={c} className="max-w-xs flex-1" />
                      <span className="text-xs text-[var(--muted)]">
                        {c.completedCount}/{c.classCount}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 max-sm:w-full max-sm:*:flex-1">
                    {c.classCount > 0 && (
                      <Link className={btnCls} href={`/learn?course=${encodeURIComponent(c.id)}${c.lastClassId ? `&class=${encodeURIComponent(c.lastClassId)}` : ''}`}>
                        <Play size={14} /> {c.completedCount ? t('Continue') : t('Start')}
                      </Link>
                    )}
                    <Link className={btnCls} href={`/courses/${c.id}`}>
                      {t('Overview')}
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === 'quick' && lessons === null && !error && <Skeletons />}
      {tab === 'quick' && lessons?.length === 0 && !error && (
        <Empty>
          {t('No lessons yet.')} <Link className="text-[var(--accent)] underline" href="/">{t('Ask the teacher something')}</Link> {t('and it will show up here.')}
        </Empty>
      )}
      {tab === 'quick' && <ul className="space-y-3">
        {lessons?.map((l) => {
          const st = STATUS[l.status];
          const canResume = !!l.lastPosition?.step;
          return (
            <li key={l.id} onPointerMove={spotlight} className="spotlight glass rounded-2xl p-4">
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1 max-sm:basis-full">
                  <h2 className="max-sm:line-clamp-2 sm:truncate text-lg font-semibold">{l.title}</h2>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                    <span className={`rounded-full border px-2 py-0.5 ${st.cls}`}>{t(st.label)}</span>
                    <span>{new Date(l.createdAt).toLocaleString()}</span>
                    {minutes(l.durationMs) && <span>· {minutes(l.durationMs)}</span>}
                    {!!l.questionCount && <span>· {l.questionCount === 1 ? t('1 question') : t('{n} questions', { n: l.questionCount })}</span>}
                    <span>
                      · {l.provider}
                      {l.model ? ` / ${l.model}` : ''}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 max-sm:w-full max-sm:flex-wrap max-sm:[&>a]:grow">
                  {canResume && (
                    <Link className={btnCls} href={`/learn?lesson=${encodeURIComponent(l.id)}&resume=1`}>
                      <Play size={14} /> {t('Resume')}
                    </Link>
                  )}
                  <Link className={btnCls} href={`/learn?lesson=${encodeURIComponent(l.id)}`}>
                    <RotateCcw size={14} /> {canResume ? t('Restart') : t('Play')}
                  </Link>
                  {confirm === l.id ? (
                    <>
                      <button className={`${btnCls} border-red-700 text-red-300`} onClick={() => void remove(l.id)}>
                        {t('Delete for good')}
                      </button>
                      <button className={btnCls} onClick={() => setConfirm(null)}>
                        {t('Keep')}
                      </button>
                    </>
                  ) : (
                    <button className={btnCls} aria-label={t('Delete {title}', { title: l.title })} onClick={() => setConfirm(l.id)}>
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

function Skeletons() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-24" />
      ))}
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="glass-soft flex flex-col items-center gap-4 rounded-3xl px-6 py-12 text-center text-[var(--muted)]">
      <Orb state="idle" size={44} live={false} />
      <p className="max-w-md">{children}</p>
    </div>
  );
}
