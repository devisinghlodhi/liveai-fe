'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Clock, Map, PlayCircle, Settings as SettingsIcon, Sparkles, Zap } from 'lucide-react';
import { DEFAULT_SETTINGS, teachingLanguage, type CourseSummary, type LessonSummary } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { setUiLanguage, useT } from '@/lib/i18n';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { DEPTH_LABEL, hours, ProgressRing } from '../course/shared';
import { Orb } from '../ui/orb';
import { spotlight } from '@/lib/ui/spotlight';
import { AnimatePresence, motion } from 'motion/react';

const SETTINGS_KEY = 'liveai.settings';

const EXAMPLES = {
  en: ['How does DNS work?', 'Explain binary search', 'Why is the sky blue?'],
  hi: ['DNS कैसे काम करता है?', 'बाइनरी सर्च समझाइए', 'आसमान नीला क्यों है?'],
  hinglish: ['API kaise kaam karti hai?', 'Git branching samjhaiye', 'Database index kya hota hai?'],
};

const courseHref = (c: CourseSummary) => `/learn?course=${encodeURIComponent(c.id)}${c.lastClassId ? `&class=${encodeURIComponent(c.lastClassId)}` : ''}`;
const lessonHref = (l: LessonSummary) => `/learn?lesson=${encodeURIComponent(l.id)}${l.status === 'paused' || l.status === 'incomplete' ? '&resume=1' : ''}`;

/** The first page: choose how to learn, pick up where you left off, or open the library. */
export default function HomeView() {
  const router = useRouter();
  const [language, setLanguage] = useState(DEFAULT_SETTINGS.language);
  const [topic, setTopic] = useState('');
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const [lessons, setLessons] = useState<LessonSummary[] | null>(null);
  const [offline, setOffline] = useState(false);
  const t = useT();
  // example questions are for the teacher, so they follow the teaching language
  const family = teachingLanguage(language).family;

  useEffect(() => {
    let live = true;
    try {
      const local = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? 'null');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read the saved language once on mount
      if (local?.language) setLanguage(local.language);
    } catch {
      /* no saved settings */
    }
    Promise.all([api.settings(), api.courses(), api.lessons()])
      .then(([s, cs, ls]) => {
        if (!live) return;
        setLanguage(s.language);
        setUiLanguage(s.uiLanguage);
        setCourses(cs);
        setLessons(ls);
      })
      .catch(() => {
        if (!live) return;
        setOffline(true);
        setCourses([]);
        setLessons([]);
      });
    return () => {
      live = false;
    };
  }, []);

  const changeLanguage = (code: string) => {
    setLanguage(code);
    try {
      const local = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}');
      localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, ...local, language: code }));
    } catch {
      /* storage unavailable */
    }
    if (!offline) void api.saveSettings({ language: code }).catch(() => {});
  };

  const ask = (text: string) => {
    const t = text.trim();
    router.push(t ? `/learn?ask=${encodeURIComponent(t)}` : '/learn');
  };

  const active = (courses ?? []).filter((c) => c.classCount > 0 && c.completedCount < c.classCount).slice(0, 3);
  const recent = (lessons ?? []).slice(0, 4);
  const loading = courses === null || lessons === null;
  const rise = (i: number) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.5, delay: 0.05 + i * 0.07, ease: [0.22, 1, 0.36, 1] as const } });

  return (
    <div className="min-h-screen text-[var(--text)]">
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4 max-sm:gap-2 max-sm:px-4 max-sm:py-3">
        <Orb state="idle" size={22} live={false} />
        <div className="font-chalk whitespace-nowrap text-3xl leading-none text-[var(--accent)] max-sm:text-2xl">AI Visual Tutor</div>
        <nav className="ml-auto flex items-center gap-1">
          <Link href="/library" className="btn-ghost px-3 py-1.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11">
            <BookOpen size={16} className="max-sm:size-5" /> <span className="max-sm:sr-only">{t('Library')}</span>
          </Link>
          <Link href="/settings" className="btn-ghost px-3 py-1.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11">
            <SettingsIcon size={16} className="max-sm:size-5" /> <span className="max-sm:sr-only">{t('Settings')}</span>
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20 max-sm:px-4 max-sm:pb-12">
        {/* hero: the teacher, the question, the language */}
        <section className="flex flex-col items-center pb-10 pt-8 text-center max-sm:pb-8 max-sm:pt-4">
          <motion.div {...rise(0)} className="mb-6">
            <Orb state="idle" size={84} live={false} />
          </motion.div>
          <motion.h1 {...rise(1)} className="font-chalk text-5xl leading-tight max-sm:text-[2.6rem] sm:text-6xl">
            {t('What shall we learn today?')}
          </motion.h1>
          <motion.p {...rise(2)} className="mt-3 text-[var(--muted)]">
            {t('An AI teacher that explains out loud while it draws on the board.')}
          </motion.p>

          <motion.form
            {...rise(3)}
            className="glow-ring glass mt-8 flex w-full max-w-3xl items-center gap-2 rounded-[22px] p-2 max-sm:mt-6 max-sm:flex-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              ask(topic);
            }}
          >
            <Sparkles size={18} className="ml-3 shrink-0 text-[var(--ai-1)]" aria-hidden />
            <div className="relative min-w-0 flex-1 max-sm:min-w-[70%]">
              <input
                autoFocus
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                aria-label={t('What would you like explained?')}
                className="h-12 w-full bg-transparent px-2 text-lg outline-none focus-visible:shadow-none"
              />
              {!topic && <CyclingHint items={[t('What would you like explained?'), ...EXAMPLES[family]]} />}
            </div>
            <button type="submit" className="btn-primary h-12 shrink-0 px-5 max-sm:w-full">
              {topic.trim() ? t('Teach me') : t('Open classroom')} <ArrowRight size={16} />
            </button>
          </motion.form>

          <motion.div {...rise(4)} className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {EXAMPLES[family].map((ex) => (
              <button key={ex} onClick={() => ask(ex)} className="glass-soft flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm text-[var(--muted)] pointer-coarse:min-h-10 transition hover:-translate-y-0.5 hover:border-[var(--line-strong)] hover:text-[var(--text)]">
                <Zap size={12} className="text-[var(--accent)]" /> {ex}
              </button>
            ))}
          </motion.div>
          <motion.div {...rise(5)} className="mt-5 flex items-center justify-center gap-3 text-sm text-[var(--muted)]">
            {t('Teach me in')}
            <LanguageSwitch value={language} onChange={changeLanguage} />
          </motion.div>
        </section>

        {/* two ways to learn */}
        <motion.div {...rise(6)} className="grid gap-4 md:grid-cols-2">
          <button
            type="button"
            onPointerMove={spotlight}
            onClick={() => ask(topic)}
            className="spotlight glass group flex flex-col rounded-3xl p-6 text-left max-sm:p-5 hover:-translate-y-0.5"
            style={{ ['--spot' as string]: 'var(--accent)' }}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--accent)] text-black shadow-[var(--glow-accent)]">
                <Zap size={22} />
              </span>
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{t('Quick class')}</h2>
                <p className="text-sm text-[var(--muted)]">{t('Ask anything and learn it in a few minutes.')}</p>
              </div>
            </div>
            <ul className="mt-4 space-y-1 text-sm text-[var(--muted)]">
              <li>{t('• Any topic, explained and drawn live')}</li>
              <li>{t('• Interrupt with a question any time, by voice or text')}</li>
              <li>{t('• Saved to your library to watch again')}</li>
            </ul>
            <span className="mt-auto flex items-center gap-1 pt-5 text-sm font-medium text-[var(--accent)]">
              {t('Open classroom')} <ArrowRight size={16} className="transition group-hover:translate-x-1" />
            </span>
          </button>
          <Link
            href="/courses/new"
            onPointerMove={spotlight}
            className="spotlight glass group flex flex-col rounded-3xl p-6 max-sm:p-5 hover:-translate-y-0.5"
            style={{ ['--spot' as string]: '#34d399' }}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-black shadow-[0_8px_30px_-8px_rgba(52,211,153,0.7)]">
                <Map size={22} />
              </span>
              <div>
                <h2 className="text-xl font-semibold tracking-tight">{t('Full course')}</h2>
                <p className="text-sm text-[var(--muted)]">{t('A learning plan in sections and classes.')}</p>
              </div>
            </div>
            <ul className="mt-4 space-y-1 text-sm text-[var(--muted)]">
              <li>{t('• From the essentials to expert level (~2.5 to 12 h)')}</li>
              <li>{t('• 5, 10 or 15-minute classes')}</li>
              <li>{t('• Your progress is saved as you go')}</li>
            </ul>
            <span className="mt-auto flex items-center gap-1 pt-5 text-sm font-medium text-emerald-300">
              {t('Plan a course')} <ArrowRight size={16} className="transition group-hover:translate-x-1" />
            </span>
          </Link>
        </motion.div>

        {offline && <p className="mt-6 text-center text-sm text-amber-300">{t('The tutor API is not reachable; quick classes will use the offline demo teacher.')}</p>}

        {loading && (
          <section className="mt-12 grid gap-4 md:grid-cols-3" aria-hidden>
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-32" />
            ))}
          </section>
        )}

        {active.length > 0 && (
          <motion.section {...rise(7)} className="mt-12">
            <SectionHead title={t('Continue your courses')} href="/library?tab=courses" more={t('All courses')} />
            <div className="grid gap-4 md:grid-cols-3">
              {active.map((c) => (
                <div key={c.id} onPointerMove={spotlight} className="spotlight glass flex flex-col rounded-2xl p-4" style={{ ['--spot' as string]: '#34d399' }}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="line-clamp-2 font-semibold leading-snug">{c.title}</div>
                      <div className="mt-1 text-xs text-[var(--muted)]">
                        {t(DEPTH_LABEL[c.depth].label)} · {hours(c.totalMinutes)} · {c.completedCount}/{c.classCount}
                      </div>
                    </div>
                    <ProgressRing course={c} />
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Link href={courseHref(c)} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-1.5 text-sm font-semibold text-black shadow-[0_6px_20px_-8px_rgba(52,211,153,0.8)] transition hover:brightness-110">
                      <PlayCircle size={15} /> {c.completedCount ? t('Continue') : t('Start')}
                    </Link>
                    <Link href={`/courses/${c.id}`} className="btn-ghost px-3 py-1.5 text-sm pointer-coarse:min-h-11 pointer-coarse:min-w-11">
                      {t('Overview')}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </motion.section>
        )}

        {recent.length > 0 && (
          <motion.section {...rise(8)} className="mt-12">
            <SectionHead title={t('Recent quick classes')} href="/library" more={t('Library')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recent.map((l) => (
                <Link key={l.id} href={lessonHref(l)} onPointerMove={spotlight} className="spotlight glass group flex flex-col rounded-2xl p-4 hover:-translate-y-0.5">
                  <div className="line-clamp-2 font-medium leading-snug transition-colors group-hover:text-white">{l.title}</div>
                  <div className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-[var(--muted)]">
                    <Clock size={12} /> {new Date(l.createdAt).toLocaleDateString()}
                    {(l.status === 'paused' || l.status === 'incomplete') && <span className="ml-auto rounded-full bg-amber-400/10 px-2 py-0.5 text-amber-300">{t('unfinished')}</span>}
                    {l.status !== 'paused' && l.status !== 'incomplete' && <PlayCircle size={14} className="ml-auto opacity-0 transition group-hover:opacity-100" />}
                  </div>
                </Link>
              ))}
            </div>
          </motion.section>
        )}
      </main>
    </div>
  );
}

/** The input's placeholder, cycling softly through example questions. */
function CyclingHint({ items }: { items: string[] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % items.length), 3200);
    return () => clearInterval(id);
  }, [items.length]);
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center overflow-hidden px-2 text-lg text-[var(--muted)]" aria-hidden>
      <AnimatePresence mode="wait">
        <motion.span key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35 }} className="truncate">
          {items[i % items.length]}
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

function SectionHead({ title, href, more }: { title: string; href: string; more: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-3">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <Link href={href} className="ml-auto flex items-center gap-1 text-sm text-[var(--muted)] pointer-coarse:-my-2.5 pointer-coarse:py-2.5 transition hover:text-[var(--text)]">
        {more} <ArrowRight size={14} />
      </Link>
    </div>
  );
}
