'use client';

import { CheckCircle2, Circle, CircleDot, Hammer, Loader2, RotateCcw, ListChecks } from 'lucide-react';
import type { ClassLength, CourseClassInfo, CourseDepth, CourseDetail, Level } from '@liveai/protocol';

export const DEPTH_LABEL: Record<CourseDepth, { label: string; blurb: string }> = {
  essentials: { label: 'Essentials', blurb: 'The basics, end to end' },
  proficient: { label: 'Proficient', blurb: 'Solid working knowledge' },
  expert: { label: 'Expert', blurb: 'Deep, expert-level knowledge' },
};
export const LENGTH_LABEL: Record<ClassLength, { label: string; blurb: string }> = {
  short: { label: 'Short', blurb: '~5 min classes' },
  standard: { label: 'Standard', blurb: '~10 min classes' },
  long: { label: 'Long', blurb: '~15 min classes' },
};
export const LEVEL_LABEL: Record<Level, string> = { beginner: 'Beginner', intermediate: 'Some experience', expert: 'Advanced' };

export function hours(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  const h = minutes / 60;
  return `${h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h)} h`;
}

/** Done, current, generating, ready or not started. */
export function ClassIcon({ cls, current, size = 15 }: { cls: CourseClassInfo; current?: boolean; size?: number }) {
  if (cls.completed) return <CheckCircle2 size={size} className="shrink-0 text-emerald-400" aria-label="done" />;
  if (current) return <CircleDot size={size} className="shrink-0 text-[var(--accent)]" aria-label="current" />;
  if (cls.state === 'generating') return <Loader2 size={size} className="shrink-0 animate-spin text-violet-300" aria-label="preparing" />;
  if (cls.kind === 'review') return <ListChecks size={size} className="shrink-0 text-[var(--muted)]" aria-label="review" />;
  if (cls.kind === 'project') return <Hammer size={size} className="shrink-0 text-[var(--muted)]" aria-label="project" />;
  if (cls.state === 'partial') return <RotateCcw size={size} className="shrink-0 text-amber-300" aria-label="interrupted" />;
  return <Circle size={size} className={`shrink-0 ${cls.state === 'ready' ? 'text-sky-300' : 'text-[var(--muted)]'}`} aria-label={cls.state === 'ready' ? 'ready' : 'not started'} />;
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
