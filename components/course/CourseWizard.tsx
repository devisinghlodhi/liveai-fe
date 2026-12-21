'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, Loader2, Pencil, Play, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import {
  CLASS_LENGTHS,
  COURSE_DEPTHS,
  COURSE_WS,
  DEFAULT_SETTINGS,
  courseSize,
  LENGTH_SIZING,
  sectionClassCount,
  LEVELS,
  type ClassEvent,
  type ClassLength,
  type CourseDepth,
  type CourseDetail,
  type CourseEventMessage,
  type CourseStartEvent,
  type CourseStatusMessage,
  type FocusSuggestions,
  type Level,
  type SectionEvent,
} from '@liveai/protocol';
import { api } from '@/lib/net/api';
import { connectTutor, type TutorLink } from '@/lib/net/link';
import { Orb } from '../ui/orb';
import { LanguageSwitch } from '../ui/LanguageSwitch';
import { useT } from '@/lib/i18n';
import { btnCls, inputCls, Shell } from '../pages/Shell';
import { DEPTH_LABEL, hours, LENGTH_LABEL, LEVEL_LABEL } from './shared';

type Step = 'topic' | 'shape' | 'plan';

interface LivePlan {
  start: CourseStartEvent | null;
  sections: SectionEvent[];
  classes: ClassEvent[];
  /** The outline's status. */
  status: CourseStatusMessage['state'] | 'idle';
  error: CourseStatusMessage['error'] | null;
  /** Per section: the status of writing its classes. */
  sectionStatus: Record<string, CourseStatusMessage['state']>;
}
const emptyPlan = (): LivePlan => ({ start: null, sections: [], classes: [], status: 'idle', error: null, sectionStatus: {} });

/** Course wizard: what to learn, how deep, then the plan streams in live and can be reviewed before starting. */
export default function CourseWizard() {
  const router = useRouter();
  const t = useT();
  const [step, setStep] = useState<Step>('topic');
  const [topic, setTopic] = useState('');
  const [goal, setGoal] = useState('');
  const [known, setKnown] = useState('');
  const [language, setLanguage] = useState(DEFAULT_SETTINGS.language);
  const [suggest, setSuggest] = useState<FocusSuggestions | null>(null);
  const [suggesting, setSuggesting] = useState(false);
  const [focus, setFocus] = useState<string[]>([]);
  const [customFocus, setCustomFocus] = useState('');
  const [level, setLevel] = useState<Level>('beginner');
  const [depth, setDepth] = useState<CourseDepth>('essentials');
  const [length, setLength] = useState<ClassLength>('standard');
  const [practice, setPractice] = useState(true);
  const [courseId, setCourseId] = useState<string | null>(null);
  const [plan, setPlan] = useState<LivePlan>(emptyPlan);
  const [detail, setDetail] = useState<CourseDetail | null>(null);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const link = useRef<TutorLink | null>(null);
  const courseRef = useRef<string | null>(null);

  useEffect(() => {
    api
      .settings()
      .then((s) => {
        setLanguage(s.language);
        setLevel(s.level);
      })
      .catch(() => {});
    return () => {
      link.current?.close();
    };
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await api.course(id));
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  const ensureLink = async () => {
    if (link.current?.connected) return link.current;
    const s = await connectTutor();
    s.on(COURSE_WS.event, (m: CourseEventMessage) => {
      if (m.courseId !== courseRef.current) return;
      setPlan((p) => {
        const e = m.event;
        if (e.t === 'course_start') return { ...p, start: e };
        if (e.t === 'section') return { ...p, sections: [...p.sections, e] };
        if (e.t === 'class') return { ...p, classes: [...p.classes, e] };
        return p;
      });
    });
    s.on(COURSE_WS.status, (m: CourseStatusMessage) => {
      if (m.courseId !== courseRef.current) return;
      if (m.sectionId) setPlan((p) => ({ ...p, sectionStatus: { ...p.sectionStatus, [m.sectionId!]: m.state }, ...(m.error ? { error: m.error } : {}) }));
      else setPlan((p) => ({ ...p, status: m.state, error: m.error ?? null }));
      if (m.state === 'done' || m.state === 'error' || m.state === 'cancelled') void loadDetail(m.courseId);
    });
    link.current = s;
    return s;
  };

  const goShape = async () => {
    if (topic.trim().length < 2) return;
    setStep('shape');
    setSuggesting(true);
    setSuggest(null);
    try {
      const r = await api.suggestFocus(topic.trim(), language);
      setSuggest(r);
      if (r.recommendedLevel) setLevel(r.recommendedLevel);
    } catch {
      setSuggest({ suggestions: [] });
    } finally {
      setSuggesting(false);
    }
  };

  const startPlan = async (mode: 'create' | 'regenerate' | 'continue') => {
    setError(null);
    setDetail(null);
    setEditing(null);
    if (mode !== 'continue') setPlan({ ...emptyPlan(), status: 'thinking' });
    else setPlan((p) => ({ ...p, status: 'thinking', error: null }));
    setStep('plan');
    try {
      const s = await ensureLink();
      if (mode === 'create') {
        const request = { topic: topic.trim(), goal: goal.trim() || undefined, knownAlready: known.trim() || undefined, focus, level, depth, classLength: length, practice, language };
        const r = await s.request(COURSE_WS.create, { request });
        if (!r.ok) throw new Error(r.message);
        courseRef.current = r.courseId as string;
        setCourseId(r.courseId as string);
        if (r.saved) {
          // the same course was planned before: it is ready, and nothing will stream
          await loadDetail(r.courseId as string);
          setPlan((p) => ({ ...p, status: 'done' }));
        }
      } else {
        const ack = await s.request(mode === 'regenerate' ? COURSE_WS.regenerate : COURSE_WS.continuePlan, { courseId: courseRef.current, note: note.trim() || undefined });
        if (!ack.ok) throw new Error(ack.message);
        setNote('');
      }
    } catch (e) {
      setPlan((p) => ({ ...p, status: 'error' }));
      setError((e as Error).message);
    }
  };

  const cancelPlan = () => link.current?.emit(COURSE_WS.cancel, { courseId: courseRef.current });

  const prepareAll = async () => {
    const s = await ensureLink();
    const r = await s.request(COURSE_WS.prepareAll, { courseId: courseRef.current }).catch(() => null);
    if (r?.ok && courseRef.current) void loadDetail(courseRef.current);
  };

  const patch = async (classId: string, body: { title?: string; removed?: boolean }) => {
    if (!courseId) return;
    try {
      setDetail(await api.patchClass(courseId, classId, body));
    } catch (e) {
      setError((e as Error).message);
    }
    setEditing(null);
  };

  const est = courseSize(depth, length);
  const busy = (st?: string) => st === 'thinking' || st === 'streaming';
  const planning = busy(plan.status) || Object.values(plan.sectionStatus).some(busy);
  // while streaming, show the live events; once done, the saved course (with edits)
  const sections = detail
    ? detail.sections.map((x) => ({ ...x, state: busy(plan.sectionStatus[x.id]) ? ('planning' as const) : x.state }))
    : plan.sections.map((x) => ({ ...x, state: busy(plan.sectionStatus[x.id]) ? ('planning' as const) : plan.sectionStatus[x.id] === 'done' ? ('ready' as const) : ('planned' as const) }));
  // the saved course (with edits), plus classes still streaming in for a section being written
  const saved = detail ? detail.classes.map((c) => ({ id: c.id, section: c.sectionId, title: c.title, objectives: c.objectives, kind: c.kind, minutes: c.minutes })) : [];
  const classes = detail ? [...saved, ...plan.classes.filter((c) => !saved.some((x) => x.id === c.id) && busy(plan.sectionStatus[c.section]))] : plan.classes;
  const totalMinutes = sections.reduce((a, x) => a + x.minutes, 0);
  const unplanned = sections.filter((x) => x.state === 'planned' || x.state === 'failed').length;
  const refused = plan.start?.refused || detail?.status === 'refused';

  const pill = (active: boolean) => `rounded-xl border px-3 py-2 text-sm transition ${active ? 'border-[var(--accent)] bg-[var(--accent)]/15 text-[var(--text)]' : 'border-[var(--line)] text-[var(--muted)] hover:border-[var(--accent)]/60 hover:text-[var(--text)]'}`;

  return (
    <Shell title={t('New course')}>
      <ol className="mb-8 flex items-center gap-2 text-sm max-sm:mb-5">
        {(['topic', 'shape', 'plan'] as Step[]).map((st, i) => {
          const idx = ['topic', 'shape', 'plan'].indexOf(step);
          return (
            <li key={st} className="flex items-center gap-2">
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all duration-300 ${
                  i < idx ? 'bg-emerald-400 text-black' : i === idx ? 'bg-[var(--accent)] text-black shadow-[var(--glow-accent)] ring-4 ring-[color-mix(in_srgb,var(--accent)_18%,transparent)]' : 'border border-[var(--line)] text-[var(--muted)]'
                }`}
              >
                {i < idx ? <Check size={13} /> : i + 1}
              </span>
              <span className={`transition-colors ${i === idx ? 'font-medium text-[var(--text)]' : 'text-[var(--muted)] max-sm:sr-only'}`}>{[t('What to learn'), t('Shape of the course'), t('Your plan')][i]}</span>
              {i < 2 && (
                <span className="relative mx-1 h-px w-10 max-sm:w-5 overflow-hidden bg-[var(--line)]">
                  <span className="absolute inset-y-0 left-0 bg-emerald-400 transition-[width] duration-500" style={{ width: i < idx ? '100%' : '0%' }} />
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {error && <div className="mb-4 rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-2 text-sm text-red-200">{error}</div>}

      {step === 'topic' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-5">
          <label className="flex flex-col gap-2">
            <span className="font-chalk text-4xl max-sm:text-3xl">{t('What do you want to learn?')}</span>
            <input autoFocus className={`${inputCls} py-3 text-lg`} placeholder={t('e.g. Python, Machine learning, System design, Spoken English…')} value={topic} maxLength={200} onChange={(e) => setTopic(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void goShape()} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('Your goal')} <span className="text-[var(--muted)]">{t('(optional)')}</span></span>
            <input className={inputCls} placeholder={t('e.g. automate small tasks at work, crack backend interviews')} value={goal} maxLength={500} onChange={(e) => setGoal(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{t('I already know')} <span className="text-[var(--muted)]">{t('(optional: those parts are skipped or kept short)')}</span></span>
            <input className={inputCls} placeholder={t('e.g. variables and loops')} value={known} maxLength={500} onChange={(e) => setKnown(e.target.value)} />
          </label>
          <div className="flex items-center gap-3 max-sm:flex-wrap">
            <span className="text-sm text-[var(--muted)]">{t('Teach me in')}</span>
            <LanguageSwitch value={language} onChange={setLanguage} />
            <button disabled={topic.trim().length < 2} onClick={() => void goShape()} className="ml-auto btn-primary px-5 py-2.5 max-sm:w-full">
              {t('Next')} <ArrowRight size={16} />
            </button>
          </div>
        </motion.div>
      )}

      {step === 'shape' && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-7">
          <section>
            <h2 className="mb-1 flex items-center gap-2 text-base font-semibold">
              <Sparkles size={16} className="text-[var(--accent)]" /> {t('Focus on')} <span className="font-normal text-[var(--muted)]">{t('(optional: pick any)')}</span>
            </h2>
            {suggesting && (
              <p className="flex items-center gap-2 text-sm text-[var(--muted)]">
                <Loader2 size={14} className="animate-spin" /> {t('Looking at “{topic}”…', { topic })}
              </p>
            )}
            {suggest?.clarify && <p className="mb-2 rounded-lg bg-amber-950/40 px-3 py-2 text-sm text-amber-200">{suggest.clarify}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {[...(suggest?.suggestions ?? []).map((s) => s.label), ...focus.filter((f) => !suggest?.suggestions.some((s) => s.label === f))].map((label) => {
                const on = focus.includes(label);
                const why = suggest?.suggestions.find((s) => s.label === label)?.why;
                return (
                  <button key={label} title={why} onClick={() => setFocus((f) => (on ? f.filter((x) => x !== label) : f.length < 6 ? [...f, label] : f))} className={pill(on)}>
                    {on && <Check size={13} className="mr-1 inline" />}
                    {label}
                  </button>
                );
              })}
              <input
                className={`${inputCls} w-48 max-sm:w-full`}
                placeholder={t('+ add your own')}
                value={customFocus}
                maxLength={60}
                onChange={(e) => setCustomFocus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customFocus.trim() && focus.length < 6) {
                    setFocus((f) => [...new Set([...f, customFocus.trim()])]);
                    setCustomFocus('');
                  }
                }}
              />
            </div>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">{t('Where do you start?')}</h2>
            <div className="flex flex-wrap gap-2">
              {LEVELS.map((l) => (
                <button key={l} onClick={() => setLevel(l)} className={pill(level === l)}>
                  {LEVEL_LABEL[l]}
                </button>
              ))}
            </div>
          </section>

          <section className="flex flex-wrap items-start gap-8 max-sm:gap-4">
            <div>
              <h2 className="mb-1 text-base font-semibold">{t('How long should each class be?')}</h2>
              <p className="mb-2 text-xs text-[var(--muted)]">{t('Shorter classes don’t mean less to learn, just more, smaller classes.')}</p>
              <div className="flex gap-2 max-sm:flex-wrap">
                {CLASS_LENGTHS.map((l) => (
                  <button key={l} onClick={() => setLength(l)} className={pill(length === l)} title={LENGTH_LABEL[l].blurb}>
                    {LENGTH_LABEL[l].label} <span className="text-xs opacity-70">~{hours(LENGTH_SIZING[l].minutes)}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="mt-9 max-sm:mt-0 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={practice} onChange={(e) => setPractice(e.target.checked)} /> {t('Practice: quick checks and a review class after each section')}
            </label>
          </section>

          <section>
            <h2 className="mb-2 text-base font-semibold">{t('How deep should it go?')}</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              {COURSE_DEPTHS.map((d) => {
                const e = courseSize(d, length);
                return (
                  <button key={d} onClick={() => setDepth(d)} className={`rounded-2xl border p-4 text-left transition ${depth === d ? 'border-[var(--accent)] bg-[var(--accent)]/10' : 'border-[var(--line)] hover:border-[var(--accent)]/60'}`}>
                    <div className="flex items-baseline gap-2">
                      <span className="text-lg font-semibold">{DEPTH_LABEL[d].label}</span>
                      <span className="ml-auto text-lg font-semibold text-[var(--accent)]">~{hours(e.minutes)}</span>
                    </div>
                    <div className="text-sm text-[var(--muted)]">{DEPTH_LABEL[d].blurb}</div>
                    <div className="mt-3 text-xs text-[var(--muted)]">
                      {t('~{sections} sections · ~{classes} classes of {len}', { sections: e.sections, classes: e.classes, len: hours(LENGTH_SIZING[length].minutes) })}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="flex items-center gap-3 max-sm:flex-wrap border-t border-[var(--line)] pt-5">
            <button onClick={() => setStep('topic')} className={btnCls}>
              <ArrowLeft size={14} /> {t('Back')}
            </button>
            <span className="text-sm text-[var(--muted)] max-sm:flex-1">
              {t('About {total} in total: ~{classes} classes of {len}', { total: hours(est.minutes), classes: est.classes, len: hours(LENGTH_SIZING[length].minutes) })}
            </span>
            <button onClick={() => void startPlan('create')} className="ml-auto btn-primary px-5 py-2.5 max-sm:w-full">
              <Sparkles size={16} /> {t('Create my plan')}
            </button>
          </div>
        </motion.div>
      )}

      {step === 'plan' && (
        <div className="flex flex-col gap-5">
          <div className="rounded-2xl glass p-5">
            <div className="flex items-start gap-3 max-sm:flex-col">
              <div className="min-w-0 flex-1">
                <h2 className="font-chalk text-4xl leading-tight">{plan.start?.title ?? detail?.title ?? topic}</h2>
                {(plan.start?.description || detail?.description) && <p className="mt-1 text-sm text-[var(--muted)]">{detail?.description || plan.start?.description}</p>}
                <p className="mt-2 flex flex-wrap gap-2 text-xs text-[var(--muted)]">
                  <span>{DEPTH_LABEL[depth].label}</span>·<span>{LEVEL_LABEL[level]}</span>·<span>{LENGTH_LABEL[length].blurb}</span>
                  {sections.length > 0 && (
                    <>
                      ·<span>
                        {t('{n} sections · {planned} planned (target {target})', { n: sections.length, planned: hours(totalMinutes), target: hours(est.minutes) })}
                      </span>
                    </>
                  )}
                </p>
                {(detail?.skipped.length ?? plan.start?.skipped.length ?? 0) > 0 && <p className="mt-2 text-xs text-[var(--muted)]">{t('Skipped because you know them:')} {(detail?.skipped ?? plan.start?.skipped ?? []).join(', ')}</p>}
              </div>
              {planning && (
                <span className="flex items-center gap-2 rounded-full border border-[var(--line)] bg-white/[0.04] py-1 pl-1.5 pr-3 text-sm">
                  <Orb state="thinking" size={18} live={false} />
                  <span className="text-shimmer">{busy(plan.status) ? (plan.status === 'thinking' ? t('Thinking about your course…') : t('Writing the sections…')) : t('Writing classes…')}</span>
                  <button onClick={cancelPlan} className="ml-1 hover:text-[var(--text)]" aria-label={t('Stop')}>
                    <X size={14} />
                  </button>
                </span>
              )}
            </div>
          </div>

          {refused && <div className="rounded-xl border border-amber-700/50 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">{plan.start?.reason ?? detail?.reason ?? t('This topic cannot be planned.')}</div>}

          {plan.status === 'error' && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-800/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              <span className="flex-1">{t(plan.error?.message ?? 'The plan could not be finished.')}</span>
              {plan.error?.action === 'switch_provider' && (
                <Link className={btnCls} href="/settings">
                  {t('Switch provider')}
                </Link>
              )}
              {classes.length > 0 && courseId ? (
                <button className={btnCls} onClick={() => void startPlan('continue')}>
                  {t('Continue planning')}
                </button>
              ) : (
                courseId && (
                  <button className={btnCls} onClick={() => void startPlan('regenerate')}>
                    {t('Try again')}
                  </button>
                )
              )}
            </div>
          )}

          <div className="flex flex-col gap-4">
            {sections.map((sec, si) => {
              const list = classes.filter((c) => c.section === sec.id);
              return (
                <motion.section key={sec.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="rounded-2xl glass p-4">
                  <h3 className="flex items-baseline gap-2 max-sm:flex-wrap text-lg font-semibold">
                    <span className="text-[var(--accent)]">{si + 1}.</span> {sec.title}
                    <span className="ml-auto text-xs font-normal text-[var(--muted)]">
                      {hours(sec.minutes)} · {t('~{n} classes', { n: sectionClassCount(sec.minutes, length, practice).total })}
                    </span>
                  </h3>
                  {sec.summary && <p className="mb-2 text-sm text-[var(--muted)]">{sec.summary}</p>}
                  {list.length === 0 && (
                    <div className="mt-2 rounded-lg bg-[var(--panel-2)] px-3 py-2 text-xs text-[var(--muted)]">
                      {sec.state === 'planning' ? (
                        <span className="flex items-center gap-2">
                          <Loader2 size={12} className="animate-spin" /> {t('Writing this section’s classes…')}
                        </span>
                      ) : (
                        <>
                          {sec.state === 'failed' ? t('Writing this section failed; it will be tried again when you reach it.') : t('Classes are written when you reach this section.')}{' '}
                          {sec.topics.length > 0 && <span>{t('Covers')}: {sec.topics.join(' · ')}</span>}
                        </>
                      )}
                    </div>
                  )}
                  <ul className="flex flex-col">
                    {list.map((c) => (
                      <motion.li key={c.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="group flex items-start gap-3 rounded-lg px-2 py-2 max-sm:gap-2 max-sm:px-0 hover:bg-[var(--panel-2)]">
                        <span className={`mt-0.5 rounded-md px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${c.kind === 'review' ? 'bg-sky-900/50 text-sky-200' : c.kind === 'project' ? 'bg-emerald-900/50 text-emerald-200' : 'bg-[var(--panel-2)] text-[var(--muted)]'}`}>
                          {c.kind === 'lesson' ? `${classes.indexOf(c) + 1}` : t(c.kind)}
                        </span>
                        <div className="min-w-0 flex-1">
                          {editing?.id === c.id ? (
                            <input
                              autoFocus
                              className={inputCls}
                              value={editing.title}
                              maxLength={120}
                              onChange={(e) => setEditing({ id: c.id, title: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && editing.title.trim()) void patch(c.id, { title: editing.title.trim() });
                                if (e.key === 'Escape') setEditing(null);
                              }}
                              onBlur={() => setEditing(null)}
                            />
                          ) : (
                            <div className="font-medium">{c.title}</div>
                          )}
                          {c.objectives.length > 0 && <div className="text-xs text-[var(--muted)]">{c.objectives.join(' · ')}</div>}
                        </div>
                        <span className="text-xs text-[var(--muted)]">{t('{n} min', { n: c.minutes })}</span>
                        {detail && (
                          <span className="flex gap-1 opacity-0 transition group-hover:opacity-100 pointer-coarse:opacity-100">
                            <button className="rounded p-1 text-[var(--muted)] pointer-coarse:p-2.5 hover:text-[var(--text)]" aria-label={t('Rename {title}', { title: c.title })} onClick={() => setEditing({ id: c.id, title: c.title })}>
                              <Pencil size={13} />
                            </button>
                            <button className="rounded p-1 text-[var(--muted)] pointer-coarse:p-2.5 hover:text-red-300" aria-label={t('Remove {title}', { title: c.title })} onClick={() => void patch(c.id, { removed: true })}>
                              <Trash2 size={13} />
                            </button>
                          </span>
                        )}
                      </motion.li>
                    ))}
                  </ul>
                </motion.section>
              );
            })}
          </div>

          {detail && !refused && detail.classes.length > 0 && !busy(plan.status) && (
            <div className="sticky bottom-4 flex flex-wrap items-center gap-3 rounded-2xl glass p-4 max-sm:static max-sm:*:w-full shadow-2xl backdrop-blur">
              <input className={`${inputCls} min-w-[16rem] flex-1 max-sm:flex-none`} placeholder={t('Not quite right? e.g. more practical, less theory, add testing')} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
              <button className={btnCls} onClick={() => void startPlan('regenerate')}>
                <RefreshCw size={14} /> {t('Regenerate plan')}
              </button>
              {unplanned > 0 && (
                <button className={btnCls} onClick={() => void prepareAll()} title={t('Write every section’s classes now instead of as you go')}>
                  {t('Prepare all sections now')}
                </button>
              )}
              <button onClick={() => router.push(`/learn?course=${encodeURIComponent(detail.id)}&class=${encodeURIComponent(detail.classes[0].id)}`)} className="btn-primary px-5 py-2.5">
                <Play size={16} /> {t('Start course')}
              </button>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}
