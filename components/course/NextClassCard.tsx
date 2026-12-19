'use client';

import { motion } from 'motion/react';
import { ArrowRight, PartyPopper, Trophy } from 'lucide-react';
import { nextClass, nextUnplannedSection, type CourseDetail } from '@liveai/protocol';
import { classNumber } from './shared';

/** Shown when a class finishes: the next class is one click away. */
export function NextClassCard({ course, classId, onOpen, onOpenSection, onClose }: { course: CourseDetail; classId: string; onOpen: (id: string) => void; onOpenSection: (sectionId: string) => void; onClose: () => void }) {
  const next = nextClass(course, classId);
  const nextSection = !next ? nextUnplannedSection(course, classId) : null;
  const allDone = course.classes.every((c) => c.completed);
  return (
    <motion.div
      key="next-class"
      className="absolute bottom-[190px] right-6 z-10 w-[25rem] max-w-[calc(100%-3rem)] rounded-2xl border border-[var(--line)] bg-[var(--panel)]/95 p-5 text-[var(--text)] shadow-2xl backdrop-blur"
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 12 }}
    >
      <div className="mb-3 flex items-center gap-2 text-sm text-emerald-300">
        {next || nextSection ? <PartyPopper size={16} /> : <Trophy size={16} />}
        {next || nextSection ? 'Class complete' : allDone ? 'Course complete. Well done!' : 'That was the last class in the plan'}
        <span className="ml-auto text-xs text-[var(--muted)]">
          {course.completedCount}/{course.classCount}
        </span>
      </div>
      {next ? (
        <>
          <div className="text-xs uppercase tracking-wide text-[var(--muted)]">
            Up next · class {classNumber(course, next.id)}
            {next.kind !== 'lesson' ? ` · ${next.kind}` : ''}
          </div>
          <div className="mt-1 text-lg font-semibold leading-snug">{next.title}</div>
          {next.objectives.length > 0 && <div className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{next.objectives.join(' · ')}</div>}
          <div className="mt-4 flex items-center gap-2">
            <button onClick={() => onOpen(next.id)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-black hover:brightness-110">
              Next class <ArrowRight size={16} />
            </button>
            <span className="text-xs text-[var(--muted)]">{next.state === 'ready' || next.state === 'generating' ? 'Ready to start' : `~${next.minutes} min`}</span>
            <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)]">
              Stay here
            </button>
          </div>
        </>
      ) : nextSection ? (
        <>
          <div className="text-xs uppercase tracking-wide text-[var(--muted)]">Up next · new section</div>
          <div className="mt-1 text-lg font-semibold leading-snug">{nextSection.title}</div>
          {nextSection.summary && <div className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{nextSection.summary}</div>}
          <div className="mt-4 flex items-center gap-2">
            <button onClick={() => onOpenSection(nextSection.id)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-black hover:brightness-110">
              Start section <ArrowRight size={16} />
            </button>
            <span className="text-xs text-[var(--muted)]">{nextSection.state === 'planning' ? 'Being prepared…' : 'Its classes are written first (a few seconds)'}</span>
            <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)]">
              Stay here
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <a href={`/courses/${course.id}`} className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm hover:border-[var(--accent)]">
            Course overview
          </a>
          <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)]">
            Close
          </button>
        </div>
      )}
    </motion.div>
  );
}
