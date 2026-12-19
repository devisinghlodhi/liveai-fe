'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Map, PlayCircle, Zap } from 'lucide-react';
import { teachingLanguage, type CourseDetail, type CourseSummary } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { ProgressBar, classNumber } from './shared';

/** Start overlay: Quick class or Course (plus "continue" for an unfinished course), and the teaching language. */
export function StartChoice({
  language,
  onLanguage,
  onQuick,
  onContinue,
  course,
  classId,
  connected,
}: {
  language: string;
  onLanguage: (code: string) => void;
  onQuick: () => void;
  onContinue: (courseId: string) => void;
  /** A course class opened from a link: just start it. */
  course: CourseDetail | null;
  classId: string | null;
  connected: boolean;
}) {
  const hi = teachingLanguage(language).code === 'hi-IN';
  const [active, setActive] = useState<CourseSummary | null>(null);
  useEffect(() => {
    if (!connected || course) return;
    let live = true;
    api
      .courses()
      .then((cs) => live && setActive(cs.find((c) => c.status === 'ready' && c.classCount > 0 && c.completedCount < c.classCount) ?? null))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [connected, course]);

  const cls = course?.classes.find((c) => c.id === classId);
  if (course && cls) {
    return (
      <div className="flex flex-col items-center gap-4 text-center text-white">
        <div className="text-sm text-white/70">
          {course.title} · class {classNumber(course, cls.id)} of {course.classes.length}
        </div>
        <button onClick={onQuick} className="font-chalk flex items-center gap-3 rounded-2xl bg-[var(--accent)] px-10 py-5 text-4xl text-black shadow-2xl transition hover:scale-105">
          <PlayCircle size={34} /> {cls.title}
        </button>
      </div>
    );
  }

  const card = 'group flex w-72 flex-col gap-2 rounded-2xl border border-white/15 bg-white/[0.07] p-5 text-left text-white shadow-xl transition hover:-translate-y-0.5 hover:border-[var(--accent)] hover:bg-white/[0.11]';
  return (
    <div className="flex flex-col items-center gap-6">
      <div className="font-chalk text-5xl text-white">{hi ? 'आज क्या सीखें?' : 'How would you like to learn?'}</div>
      <div className="flex flex-wrap justify-center gap-4">
        <button onClick={onQuick} className={card}>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-black">
            <Zap size={20} />
          </span>
          <span className="text-xl font-semibold">{hi ? 'क्विक क्लास' : 'Quick class'}</span>
          <span className="text-sm text-white/70">{hi ? 'कुछ भी पूछें, कुछ ही मिनटों में समझें।' : 'Ask anything, learn it in a few minutes.'}</span>
          <span className="mt-1 flex items-center gap-1 text-sm text-[var(--accent)]">
            {hi ? 'शुरू करें' : 'Start'} <ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
          </span>
        </button>
        <Link href="/courses/new" className={card}>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400 text-black">
            <Map size={20} />
          </span>
          <span className="text-xl font-semibold">{hi ? 'पूरा कोर्स' : 'Course'}</span>
          <span className="text-sm text-white/70">{hi ? 'पूरा लर्निंग प्लान, क्लास दर क्लास।' : 'A full learning plan, class by class, from basics to as deep as you want.'}</span>
          <span className="mt-1 flex items-center gap-1 text-sm text-emerald-300">
            {hi ? 'प्लान बनाएँ' : 'Plan a course'} <ArrowRight size={14} className="transition group-hover:translate-x-0.5" />
          </span>
        </Link>
      </div>
      {active && (
        <button onClick={() => onContinue(active.id)} className="flex w-[37rem] max-w-full items-center gap-4 rounded-2xl border border-white/15 bg-black/30 px-5 py-3 text-left text-white hover:border-emerald-400">
          <PlayCircle size={22} className="shrink-0 text-emerald-300" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">
              {hi ? 'जारी रखें' : 'Continue'} “{active.title}” · {active.completedCount}/{active.classCount}
            </span>
            <ProgressBar course={active} className="mt-1.5" />
          </span>
        </button>
      )}
      <div className="flex flex-col items-center gap-2">
        <span className="text-sm text-white/70">Teach me in · मुझे इसमें पढ़ाएँ</span>
        <LanguageSwitch size="lg" value={language} onChange={onLanguage} />
      </div>
    </div>
  );
}
