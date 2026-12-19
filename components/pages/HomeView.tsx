'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Clock, Map, PlayCircle, Settings as SettingsIcon, Sparkles, Zap } from 'lucide-react';
import { DEFAULT_SETTINGS, teachingLanguage, type CourseSummary, type LessonSummary } from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { setUiLanguage, useT } from '@/lib/i18n';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { DEPTH_LABEL, hours, ProgressBar } from '../course/shared';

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
  const card = 'rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6';

  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-[var(--text)]">
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-6 py-4">
        <div className="font-chalk text-3xl leading-none text-[var(--accent)]">AI Visual Tutor</div>
        <nav className="ml-auto flex items-center gap-1">
          <Link href="/library" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]">
            <BookOpen size={16} /> {t('Library')}
          </Link>
          <Link href="/settings" className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel)] hover:text-[var(--text)]">
            <SettingsIcon size={16} /> {t('Settings')}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-16">
        <section className="pb-8 pt-10 text-center">
          <h1 className="font-chalk text-5xl leading-tight sm:text-6xl">{t('What shall we learn today?')}</h1>
          <p className="mt-3 text-[var(--muted)]">{t('An AI teacher that explains out loud while it draws on the board.')}</p>
          <div className="mt-5 flex items-center justify-center gap-3 text-sm text-[var(--muted)]">
            {t('Teach me in')}
            <LanguageSwitch value={language} onChange={changeLanguage} />
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-5">
          {/* quick class: ask right here */}
          <section className={`${card} lg:col-span-3`}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent)] text-black">
                <Zap size={22} />
              </span>
              <div>
                <h2 className="text-xl font-semibold">{t('Quick class')}</h2>
                <p className="text-sm text-[var(--muted)]">{t('Ask anything and learn it in a few minutes.')}</p>
              </div>
            </div>
            <form
              className="mt-5 flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--app-bg)] p-2 focus-within:border-[var(--accent)]"
              onSubmit={(e) => {
                e.preventDefault();
                ask(topic);
              }}
            >
              <input
                autoFocus
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder={t('What would you like explained?')}
                className="h-11 min-w-0 flex-1 bg-transparent px-3 text-base outline-none placeholder:text-[var(--muted)]"
              />
              <button type="submit" className="flex h-11 items-center gap-2 rounded-xl bg-[var(--accent)] px-5 font-semibold text-black hover:brightness-110">
                {topic.trim() ? (t('Teach me')) : t('Open classroom')} <ArrowRight size={16} />
              </button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES[family].map((ex) => (
                <button key={ex} onClick={() => ask(ex)} className="flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1 text-sm text-[var(--muted)] hover:border-[var(--accent)] hover:text-[var(--text)]">
                  <Sparkles size={12} /> {ex}
                </button>
              ))}
            </div>
          </section>

          {/* course */}
          <Link href="/courses/new" className={`${card} group flex flex-col transition hover:-translate-y-0.5 hover:border-emerald-400/70 lg:col-span-2`}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-400 text-black">
                <Map size={22} />
              </span>
              <div>
                <h2 className="text-xl font-semibold">{t('Full course')}</h2>
                <p className="text-sm text-[var(--muted)]">{t('A learning plan in sections and classes.')}</p>
              </div>
            </div>
            <ul className="mt-5 space-y-1.5 text-sm text-[var(--muted)]">
              <li>{t('• From the essentials to expert level (~2.5 to 12 h)')}</li>
              <li>{t('• 5, 10 or 15-minute classes')}</li>
              <li>{t('• Your progress is saved as you go')}</li>
            </ul>
            <span className="mt-auto flex items-center gap-1 pt-5 font-medium text-emerald-300">
              {t('Plan a course')} <ArrowRight size={16} className="transition group-hover:translate-x-0.5" />
            </span>
          </Link>
        </div>

        {offline && <p className="mt-6 text-center text-sm text-amber-300">{t('The tutor API is not reachable; quick classes will use the offline demo teacher.')}</p>}

        {active.length > 0 && (
          <section className="mt-10">
            <SectionHead title={t('Continue your courses')} href="/library?tab=courses" more={t('All courses')} />
            <div className="grid gap-4 md:grid-cols-3">
              {active.map((c) => (
                <div key={c.id} className="flex flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4">
                  <div className="line-clamp-2 font-semibold leading-snug">{c.title}</div>
                  <div className="mt-1 text-xs text-[var(--muted)]">
                    {t(DEPTH_LABEL[c.depth].label)} · {hours(c.totalMinutes)}
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <ProgressBar course={c} className="flex-1" />
                    <span className="text-xs tabular-nums text-[var(--muted)]">
                      {c.completedCount}/{c.classCount}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Link href={courseHref(c)} className="flex items-center gap-1.5 rounded-lg bg-emerald-400 px-3 py-1.5 text-sm font-semibold text-black hover:brightness-110">
                      <PlayCircle size={15} /> {c.completedCount ? (t('Continue')) : t('Start')}
                    </Link>
                    <Link href={`/courses/${c.id}`} className="rounded-lg px-3 py-1.5 text-sm text-[var(--muted)] hover:bg-[var(--panel-2)] hover:text-[var(--text)]">
                      {t('Overview')}
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {recent.length > 0 && (
          <section className="mt-10">
            <SectionHead title={t('Recent quick classes')} href="/library" more={t('Library')} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {recent.map((l) => (
                <Link key={l.id} href={lessonHref(l)} className="group rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 transition hover:border-[var(--accent)]">
                  <div className="line-clamp-2 font-medium leading-snug group-hover:text-[var(--accent)]">{l.title}</div>
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <Clock size={12} /> {new Date(l.createdAt).toLocaleDateString()}
                    {(l.status === 'paused' || l.status === 'incomplete') && <span className="ml-auto text-amber-300">{t('unfinished')}</span>}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function SectionHead({ title, href, more }: { title: string; href: string; more: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <Link href={href} className="ml-auto flex items-center gap-1 text-sm text-[var(--muted)] hover:text-[var(--accent)]">
        {more} <ArrowRight size={14} />
      </Link>
    </div>
  );
}
