'use client';

import { PlayCircle } from 'lucide-react';
import type { CourseDetail } from '@liveai/protocol';
import { classNumber } from './shared';
import { Orb } from '../ui/orb';
import { useT } from '@/lib/i18n';

/**
 * Shown only when the browser blocks sound until a click (the classroom was opened directly, not from the home page):
 * one button that starts what the page was opened for.
 */
export function StartGate({ course, classId, label, onStart }: { course: CourseDetail | null; classId: string | null; label: string; onStart: () => void }) {
  const t = useT();
  const cls = course?.classes.find((c) => c.id === classId);
  return (
    <div className="flex flex-col items-center gap-5 px-6 text-center text-white">
      <Orb state="idle" size={72} live={false} />
      {course && cls && (
        <div className="text-sm text-white/70">
          {course.title} · {t('Class {n} of {total}', { n: classNumber(course, cls.id), total: course.classes.length })}
        </div>
      )}
      <button onClick={onStart} autoFocus className="btn-primary font-chalk start-pulse max-w-3xl gap-3 rounded-2xl px-10 py-5 text-4xl">
        <PlayCircle size={34} className="shrink-0" /> <span className="line-clamp-2">{cls?.title ?? label}</span>
      </button>
      <div className="text-sm text-white/60">{t('Click to start (your browser needs a click before the teacher can speak)')}</div>
    </div>
  );
}
