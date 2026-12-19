'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { Loader2, Play, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { COURSE_WS, resumeClass, type CourseDetail } from '@liveai/protocol';
import { connectTutor } from '@/lib/net/tutorSocket';
import { useT } from '@/lib/i18n';
import { api } from '@/lib/net/api';
import { btnCls, Card, Shell } from '../pages/Shell';
import { ClassIcon, DEPTH_LABEL, hours, LENGTH_LABEL, LEVEL_LABEL, ProgressBar } from './shared';

const playUrl = (courseId: string, classId: string) => `/learn?course=${encodeURIComponent(courseId)}&class=${encodeURIComponent(classId)}`;

/** One course: description, sections with objectives, progress, and per-class actions. */
export default function CourseOverview({ id }: { id: string }) {
  const router = useRouter();
  const t = useT();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      setCourse(await api.course(id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- data fetch on mount
    void load();
  }, [load]);

  const act = async (fn: () => Promise<CourseDetail>) => {
    try {
      setCourse(await fn());
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async () => {
    await api.deleteCourse(id).catch((e: Error) => setError(e.message));
    router.push('/library?tab=courses');
  };

  /** Write every remaining section now; the page refreshes as each one finishes. */
  const prepareAll = async () => {
    try {
      const sock = await connectTutor();
      sock.on(COURSE_WS.status, (m: { courseId: string; sectionId?: string; state: string }) => {
        if (m.courseId === id && m.sectionId && m.state !== 'streaming') void load();
      });
      await sock.timeout(15000).emitWithAck(COURSE_WS.prepareAll, { courseId: id });
      void load();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const unplanned = course?.sections.filter((x) => x.state === 'planned' || x.state === 'failed').length ?? 0;

  const resume = course && resumeClass(course);
  return (
    <Shell
      title={t('Course')}
      actions={
        <button className={btnCls} onClick={() => void load()}>
          <RefreshCw size={14} /> {t('Refresh')}
        </button>
      }
    >
      {error && <p className="mb-4 rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-2 text-sm text-red-200">{error}</p>}
      {!course && !error && <p className="text-[var(--muted)]">{t('Loading…')}</p>}
      {course && (
        <>
          <section className="mb-6 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5">
            <h2 className="font-chalk text-5xl leading-tight">{course.title}</h2>
            {course.description && <p className="mt-2 text-[var(--muted)]">{course.description}</p>}
            <p className="mt-3 flex flex-wrap gap-2 text-xs text-[var(--muted)]">
              <span>{DEPTH_LABEL[course.depth].label}</span>·<span>{t('starts: {level}', { level: LEVEL_LABEL[course.level] })}</span>·<span>{LENGTH_LABEL[course.classLength].blurb}</span>·
              <span>
                {t('{n} classes, {time}', { n: course.classCount, time: hours(course.totalMinutes) })}
              </span>
              {course.goal && <>· <span>{t('goal: {goal}', { goal: course.goal })}</span></>}
            </p>
            <div className="mt-4 flex items-center gap-3">
              <ProgressBar course={course} className="flex-1" />
              <span className="text-sm text-[var(--muted)]">
                {course.completedCount}/{course.classCount}
              </span>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {resume && (
                <Link href={playUrl(course.id, resume.id)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-2.5 font-semibold text-black">
                  <Play size={16} /> {course.completedCount ? t('Continue') : t('Start')}: {resume.title}
                </Link>
              )}
              {unplanned > 0 && (
                <button className={btnCls} onClick={() => void prepareAll()} title={t('Write every section’s classes now instead of as you go')}>
                  {t('Prepare all sections now')} ({unplanned})
                </button>
              )}
              {course.status === 'failed' && <span className="text-sm text-amber-300">{t('The plan was cut off. Open the wizard again to continue it, or delete and re-create the course.')}</span>}
              <span className="ml-auto">
                {confirmDelete ? (
                  <span className="flex gap-2">
                    <button className={`${btnCls} border-red-700 text-red-300`} onClick={() => void remove()}>
                      {t('Delete course and its classes for good')}
                    </button>
                    <button className={btnCls} onClick={() => setConfirmDelete(false)}>
                      {t('Keep')}
                    </button>
                  </span>
                ) : (
                  <button className={btnCls} onClick={() => setConfirmDelete(true)}>
                    <Trash2 size={14} /> {t('Delete')}
                  </button>
                )}
              </span>
            </div>
          </section>

          {course.sections.map((sec, si) => ({ sec, si, classes: course.classes.filter((c) => c.sectionId === sec.id) })).map(({ sec, classes, si }) => (
            <Card key={sec.id} title={`${si + 1}. ${sec.title} · ${hours(sec.minutes)}`} hint={sec.summary || undefined}>
              {sec.objectives.length > 0 && <p className="-mt-2 mb-3 text-xs text-[var(--muted)]">{t('You will:')} {sec.objectives.join(' · ')}</p>}
              {classes.length === 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-lg bg-[var(--panel-2)] px-3 py-2 text-sm text-[var(--muted)]">
                  {sec.state === 'planning' ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={14} className="animate-spin" /> {t('Writing this section’s classes…')}
                    </span>
                  ) : (
                    <>
                      <span className="flex-1">{sec.topics.length ? `${t('Covers')}: ${sec.topics.join(' · ')}` : t('Classes are written when you reach this section.')}</span>
                      <Link href={`/learn?course=${encodeURIComponent(course.id)}&section=${encodeURIComponent(sec.id)}`} className={btnCls}>
                        <Play size={13} /> {t('Start this section')}
                      </Link>
                    </>
                  )}
                </div>
              )}
              <ul className="flex flex-col">
                {classes.map((c) => (
                  <li key={c.id} className="group flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-[var(--panel-2)]">
                    <span className="mt-0.5">
                      <ClassIcon cls={c} current={c.id === course.lastClassId && !c.completed} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">
                        {c.title}
                        {c.kind !== 'lesson' && <span className="ml-2 text-[10px] uppercase tracking-wide text-[var(--muted)]">{t(c.kind)}</span>}
                      </div>
                      {c.objectives.length > 0 && <div className="text-xs text-[var(--muted)]">{c.objectives.join(' · ')}</div>}
                    </div>
                    <span className="text-xs text-[var(--muted)]">{t('{n} min', { n: c.minutes })}</span>
                    <span className="flex items-center gap-1">
                      {c.lessonId && (
                        <button className="rounded p-1 text-[var(--muted)] opacity-0 hover:text-[var(--text)] group-hover:opacity-100" title={t('Forget this class’s lesson; it is written again next time')} onClick={() => void act(() => api.resetClass(course.id, c.id))}>
                          <RotateCcw size={14} />
                        </button>
                      )}
                      <Link href={playUrl(course.id, c.id)} className={btnCls}>
                        <Play size={13} /> {c.completed ? t('Replay') : c.lessonId ? t('Open') : t('Start')}
                      </Link>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </>
      )}
    </Shell>
  );
}
