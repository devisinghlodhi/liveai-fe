'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Loader2 } from 'lucide-react';
import type { CourseDetail } from '@liveai/protocol';
import { ClassIcon, hours, ProgressBar } from './shared';
import { useT } from '@/lib/i18n';

/** Side panel tab: the course's sections and classes, with progress; click a class to open it. */
export function CoursePanel({ course, classId, opening, onOpen, onOpenSection }: { course: CourseDetail; classId: string | null; opening: string | null; onOpen: (classId: string) => void; onOpenSection: (sectionId: string) => void }) {
  const t = useT();
  const currentSection = course.classes.find((c) => c.id === classId)?.sectionId;
  const [open, setOpen] = useState<Set<string>>(() => new Set(currentSection ? [currentSection] : course.sections.slice(0, 1).map((s) => s.id)));
  const toggle = (id: string) => setOpen((o) => (o.has(id) ? new Set([...o].filter((x) => x !== id)) : new Set([...o, id])));
  const prereqDone = (ids: string[]) => ids.every((id) => course.classes.find((c) => c.id === id)?.completed ?? true);
  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1 text-base font-semibold leading-snug">{course.title}</div>
          <Link href={`/courses/${course.id}`} className="mt-0.5 text-[var(--muted)] hover:text-[var(--accent)]" title={t('Course overview')}>
            <ExternalLink size={14} />
          </Link>
        </div>
        <div className="mt-1 text-xs text-[var(--muted)]">
          {t('{done} of {total} classes', { done: course.completedCount, total: course.classCount })} · {hours(course.totalMinutes)}
        </div>
        <ProgressBar course={course} className="mt-2" />
      </div>
      <div className="flex flex-col gap-1">
        {course.sections.map((sec, si) => ({ sec, si, classes: course.classes.filter((c) => c.sectionId === sec.id) })).map(({ sec, classes, si }) => {
          const isOpen = open.has(sec.id);
          const done = classes.filter((c) => c.completed).length;
          return (
            <div key={sec.id}>
              <button onClick={() => toggle(sec.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left pointer-coarse:py-2.5 hover:bg-[var(--panel-2)]">
                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="min-w-0 flex-1 truncate font-medium">
                  {si + 1}. {sec.title}
                </span>
                <span className="text-[11px] text-[var(--muted)]">{classes.length ? `${done}/${classes.length}` : hours(sec.minutes)}</span>
              </button>
              {isOpen && classes.length === 0 && (
                <div className="mb-1 ml-3 border-l border-[var(--line)] py-1 pl-3 text-xs text-[var(--muted)]">
                  {sec.state === 'planning' || opening === `section:${sec.id}` ? (
                    <span className="flex items-center gap-2">
                      <Loader2 size={12} className="animate-spin" /> {t('Writing classes…')}
                    </span>
                  ) : (
                    <>
                      <p className="mb-1.5">{sec.topics.length ? `${t('Covers')}: ${sec.topics.slice(0, 5).join(', ')}${sec.topics.length > 5 ? '…' : ''}` : sec.summary}</p>
                      <button onClick={() => onOpenSection(sec.id)} className="rounded-md border border-[var(--line)] px-2 py-1 text-[var(--text)] hover:border-[var(--accent)]">
                        {sec.state === 'failed' ? t('Try again') : t('Start this section')}
                      </button>
                    </>
                  )}
                </div>
              )}
              {isOpen && classes.length > 0 && (
                <ul className="mb-1 ml-3 border-l border-[var(--line)] pl-2">
                  {classes.map((c) => {
                    const current = c.id === classId;
                    return (
                      <li key={c.id}>
                        <button
                          onClick={() => onOpen(c.id)}
                          disabled={opening === c.id}
                          title={!prereqDone(c.prereq) ? t('Builds on earlier classes you have not finished yet') : c.objectives.join(' · ')}
                          className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left pointer-coarse:py-2.5 ${current ? 'bg-[var(--panel-2)] text-[var(--accent)]' : 'hover:bg-[var(--panel-2)]'}`}
                        >
                          <ClassIcon cls={c} current={current} />
                          <span className="min-w-0 flex-1 truncate">{c.title}</span>
                          <span className="text-[11px] text-[var(--muted)]">{opening === c.id ? '…' : `${c.minutes}m`}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
