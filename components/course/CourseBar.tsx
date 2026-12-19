'use client';

import Link from 'next/link';
import { ChevronRight, GraduationCap } from 'lucide-react';
import type { CourseDetail } from '@liveai/protocol';
import { classNumber } from './shared';
import { useT } from '@/lib/i18n';

/** Header breadcrumb while a course class is on the board: Course › Section › Class n of N. */
export function CourseBar({ course, classId }: { course: CourseDetail; classId: string }) {
  const t = useT();
  const cls = course.classes.find((c) => c.id === classId);
  if (!cls) return null;
  const si = course.sections.findIndex((s) => s.id === cls.sectionId);
  return (
    <nav className="flex min-w-0 items-center gap-1.5 rounded-full bg-[var(--panel)] px-3 py-1 text-xs text-[var(--muted)]" aria-label={t('Course position')}>
      <GraduationCap size={14} className="shrink-0 text-[var(--accent)]" />
      <Link href={`/courses/${course.id}`} className="max-w-[16rem] truncate font-medium text-[var(--text)] hover:text-[var(--accent)]">
        {course.title}
      </Link>
      {si >= 0 && (
        <>
          <ChevronRight size={12} className="shrink-0" />
          <span className="hidden max-w-[12rem] truncate md:inline">
            {si + 1}. {course.sections[si].title}
          </span>
          <ChevronRight size={12} className="hidden shrink-0 md:inline" />
        </>
      )}
      <span className="max-w-[18rem] truncate">
        {t('Class {n} of {total}', { n: classNumber(course, cls.id), total: course.classes.length })}: <span className="text-[var(--text)]">{cls.title}</span>
      </span>
    </nav>
  );
}
