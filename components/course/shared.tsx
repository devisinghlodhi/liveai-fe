'use client';

import { CheckCircle2, Circle, CircleDot, Hammer, Loader2, RotateCcw, ListChecks } from 'lucide-react';
import { tr } from '@/lib/i18n';
import type { ClassLength, CourseClassInfo, CourseDepth, CourseDetail, Level } from '@liveai/protocol';

export const DEPTH_LABEL: Record<CourseDepth, { label: string; blurb: string }> = {
  essentials: label('Essentials', 'The basics, end to end'),
  proficient: label('Proficient', 'Solid working knowledge'),
  expert: label('Expert', 'Deep, expert-level knowledge'),
};
export const LENGTH_LABEL: Record<ClassLength, { label: string; blurb: string }> = {
  short: label('Short', '~5 min classes'),
  standard: label('Standard', '~10 min classes'),
  long: label('Long', '~15 min classes'),
};
export const LEVEL_LABEL: Record<Level, string> = {
  get beginner() {
    return tr('Beginner');
  },
  get intermediate() {
    return tr('Some experience');
  },
  get expert() {
    return tr('Advanced');
  },
};

/** Labels read in the app language each time they are rendered. */
function label(en: string, blurb: string) {
  return {
    get label() {
      return tr(en);
    },
    get blurb() {
      return tr(blurb);
    },
  };
}

export function hours(minutes: number) {
  if (minutes < 60) return tr('{n} min', { n: minutes });
  const h = minutes / 60;
  return tr('{n} h', { n: h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h) });
}

/** Done, current, generating, ready or not started. */
export function ClassIcon({ cls, current, size = 15 }: { cls: CourseClassInfo; current?: boolean; size?: number }) {
  if (cls.completed) return <CheckCircle2 size={size} className="shrink-0 text-emerald-400" aria-label={tr('done')} />;
  if (current) return <CircleDot size={size} className="shrink-0 text-[var(--accent)]" aria-label={tr('current')} />;
  if (cls.state === 'generating') return <Loader2 size={size} className="shrink-0 animate-spin text-violet-300" aria-label={tr('preparing')} />;
  if (cls.kind === 'review') return <ListChecks size={size} className="shrink-0 text-[var(--muted)]" aria-label={tr('review')} />;
  if (cls.kind === 'project') return <Hammer size={size} className="shrink-0 text-[var(--muted)]" aria-label={tr('project')} />;
  if (cls.state === 'partial') return <RotateCcw size={size} className="shrink-0 text-amber-300" aria-label={tr('interrupted')} />;
  return <Circle size={size} className={`shrink-0 ${cls.state === 'ready' ? 'text-sky-300' : 'text-[var(--muted)]'}`} aria-label={cls.state === 'ready' ? tr('ready') : tr('not started')} />;
}

export function ProgressBar({ course, className = '' }: { course: Pick<CourseDetail, 'classCount' | 'completedCount'>; className?: string }) {
  const pct = course.classCount ? Math.round((course.completedCount / course.classCount) * 100) : 0;
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-[var(--panel-2)] ${className}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-gradient-to-r from-[var(--accent)] to-emerald-400 transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Classes grouped by section, in order. */
export function sectionsOf(course: CourseDetail) {
  return course.sections
    .map((sec) => ({ sec, classes: course.classes.filter((c) => c.sectionId === sec.id) }))
    .filter((x) => x.classes.length > 0);
}

/** "Class 3 of 12": position among the course's classes. */
export function classNumber(course: CourseDetail, classId: string) {
  return course.classes.findIndex((c) => c.id === classId) + 1;
}
