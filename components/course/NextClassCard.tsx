'use client';

import { motion } from 'motion/react';
import { ArrowRight, PartyPopper, Trophy } from 'lucide-react';
import { nextClass, nextUnplannedSection, type CourseDetail } from '@liveai/protocol';
import { classNumber } from './shared';
import { useT } from '@/lib/i18n';

/** Shown when a class finishes: the next class is one click away. */
export function NextClassCard({ compact, course, classId, onOpen, onOpenSection, onClose }: { /** beside the board on a phone, not on it */ compact?: boolean; course: CourseDetail; classId: string; onOpen: (id: string) => void; onOpenSection: (sectionId: string) => void; onClose: () => void }) {
  const t = useT();
  const next = nextClass(course, classId);
  const nextSection = !next ? nextUnplannedSection(course, classId) : null;
  const allDone = course.classes.every((c) => c.completed);
  return (
    <motion.div
      key="next-class"
      className={`${compact ? 'w-full max-w-xl p-4' : 'absolute bottom-[190px] right-6 z-10 w-[25rem] max-w-[calc(100%-3rem)] p-5'} rounded-2xl glass text-[var(--text)]`}
      initial={{ opacity: 0, x: 40, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ type: 'spring', stiffness: 360, damping: 32 }}
    >
      <div className="mb-3 flex items-center gap-2 text-sm text-emerald-300">
        {next || nextSection ? <PartyPopper size={16} /> : <Trophy size={16} />}
        {next || nextSection ? t('Class complete') : allDone ? t('Course complete. Well done!') : t('That was the last class in the plan')}
        <span className="ml-auto text-xs text-[var(--muted)]">
          {course.completedCount}/{course.classCount}
        </span>
      </div>
      {next ? (
        <>
          <div className="text-xs uppercase tracking-wide text-[var(--muted)]">
            {t('Up next · class {n}', { n: classNumber(course, next.id) })}
            {next.kind !== 'lesson' ? ` · ${t(next.kind)}` : ''}
          </div>
          <div className="mt-1 text-lg font-semibold leading-snug">{next.title}</div>
          {next.objectives.length > 0 && <div className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{next.objectives.join(' · ')}</div>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button onClick={() => onOpen(next.id)} className="btn-primary px-4 py-2">
              {t('Next class')} <ArrowRight size={16} />
            </button>
            <span className="text-xs text-[var(--muted)]">{next.state === 'ready' || next.state === 'generating' ? t('Ready to start') : `~${t('{n} min', { n: next.minutes })}`}</span>
            <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)] pointer-coarse:p-2.5">
              {t('Stay here')}
            </button>
          </div>
        </>
      ) : nextSection ? (
        <>
          <div className="text-xs uppercase tracking-wide text-[var(--muted)]">{t('Up next · new section')}</div>
          <div className="mt-1 text-lg font-semibold leading-snug">{nextSection.title}</div>
          {nextSection.summary && <div className="mt-1 line-clamp-2 text-sm text-[var(--muted)]">{nextSection.summary}</div>}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button onClick={() => onOpenSection(nextSection.id)} className="btn-primary px-4 py-2">
              {t('Start section')} <ArrowRight size={16} />
            </button>
            <span className="text-xs text-[var(--muted)]">{nextSection.state === 'planning' ? t('Being prepared…') : t('Its classes are written first (a few seconds)')}</span>
            <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)] pointer-coarse:p-2.5">
              {t('Stay here')}
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <a href={`/courses/${course.id}`} className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm hover:border-[var(--accent)]">
            {t('Course overview')}
          </a>
          <button onClick={onClose} className="ml-auto text-xs text-[var(--muted)] hover:text-[var(--text)] pointer-coarse:p-2.5">
            {t('Close')}
          </button>
        </div>
      )}
    </motion.div>
  );
}
