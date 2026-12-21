import type { ApiKeyId, ApiKeyStatus, BoardImage, ClassPatch, CourseClassInfo, CourseDetail, CourseSummary, FocusSuggestions, LessonEvent, LessonSummary, ProviderHealth, Settings, SettingsPatch } from '@liveai/protocol';

// a slash at the end would make every address start with //, which the host redirects and the browser then blocks
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000').trim().replace(/\/+$/, '');

const SIGN_IN_KEY = 'liveai.signIn';
/** Fired when the API wants a sign-in; the gate in the layout listens. */
export const SIGN_IN_EVENT = 'liveai:sign-in';

let tokenPromise: Promise<string | null> | null = null;

/**
 * What proves to the API who is asking: on your own computer, the local token our Next.js server reads from the
 * API's data dir; online, the sign-in this browser got for the password.
 */
export function getToken(force = false): Promise<string | null> {
  if (!tokenPromise || force) {
    tokenPromise = fetch('/api/token', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { token: null }))
      .then((j: { token: string | null }) => j.token ?? localStorage.getItem(SIGN_IN_KEY))
      .catch(() => localStorage.getItem(SIGN_IN_KEY));
  }
  return tokenPromise;
}

const LEARNER_KEY = 'liveai.learner';
let learnerToken: string | null = null;

/**
 * This browser's own token: the API keeps a separate library, courses, settings and keys for each. It is the only way
 * back to them, so it is never shown, logged or put in an address.
 */
function getLearner(): string {
  if (learnerToken) return learnerToken;
  try {
    learnerToken = localStorage.getItem(LEARNER_KEY);
  } catch {
    /* storage is blocked: a space for this visit only */
  }
  if (!learnerToken || !/^[\w-]{32,128}$/.test(learnerToken)) {
    learnerToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
    try {
      localStorage.setItem(LEARNER_KEY, learnerToken);
    } catch {
      /* see above */
    }
  }
  return learnerToken;
}

/** Who is asking: sent with every request to the API. */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = await getToken();
  return { 'x-learner': getLearner(), ...(token ? { authorization: `Bearer ${token}` } : {}) };
}

/** Ask for the password if the API uses one. */
export async function needSignIn(): Promise<boolean> {
  const status = await fetch(`${API_URL}/auth/status`, { cache: 'no-store' })
    .then((r) => (r.ok ? (r.json() as Promise<{ password: boolean }>) : null))
    .catch(() => null);
  if (status?.password) window.dispatchEvent(new Event(SIGN_IN_EVENT));
  return !!status?.password;
}

export async function signIn(password: string): Promise<void> {
  const res = await fetch(`${API_URL}/auth/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
  const body = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!res.ok || !body.token) throw new ApiError(res.status, body.message ?? res.statusText);
  localStorage.setItem(SIGN_IN_KEY, body.token);
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(await authHeaders()), ...(init.headers ?? {}) },
  });
  if (res.status === 401) {
    await getToken(true); // the API restarted with a new token, or the sign-in ran out
    void needSignIn();
  }
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const j = await res.json();
      msg = Array.isArray(j.message) ? j.message.join(', ') : (j.message ?? msg);
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, msg);
  }
  const ct = res.headers.get('content-type') ?? '';
  return (ct.includes('json') ? res.json() : res.arrayBuffer()) as Promise<T>;
}

const imageCache = new Map<string, Promise<BoardImage[]>>();
const imageKey = (q: string, subject?: string) => `${subject?.trim().toLowerCase() ?? ''}|${q.trim().toLowerCase()}`;
/** Addresses that did not load on this page: a site may refuse to show its pictures elsewhere, or have removed one. */
const brokenImages = new Set<string>();
const working = (images: BoardImage[]) => images.filter((i) => !brokenImages.has(i.url));

export const api = {
  /** Freely licensed pictures for a board subject and search phrase, best first (their public addresses are found once by the server). */
  resolveImage: (q: string, subject?: string) => {
    const key = imageKey(q, subject);
    let p = imageCache.get(key);
    if (!p) {
      const params = new URLSearchParams({ q, ...(subject ? { subject } : {}) });
      p = req<{ images: BoardImage[] }>(`/images/resolve?${params}`).then((r) => r.images, () => []);
      imageCache.set(key, p);
      // looked up early and nothing came (perhaps Wikimedia was busy): ask again when the board gets there
      void p.then((images) => !images.length && imageCache.delete(key));
    }
    return p.then(working);
  },
  imageBroken: (url: string) => void brokenImages.add(url),
  /** Find a picture and load it into the browser's cache before the board needs it, passing over ones that don't load. */
  preloadImage: async (q: string, subject?: string) => {
    if (imageCache.has(imageKey(q, subject))) return;
    for (const { url } of await api.resolveImage(q, subject)) {
      const ok = await new Promise<boolean>((resolve) => {
        const img = new Image();
        img.onload = () => resolve(true);
        img.onerror = () => resolve(false);
        img.src = url;
      });
      if (ok) return;
      brokenImages.add(url);
    }
  },
  /** The learner flags a picture as wrong: the server never uses it for this subject again and answers what is left. */
  reportImage: (q: string, subject: string | undefined, source: string) => {
    const p = req<{ images: BoardImage[] }>('/images/report', { method: 'POST', body: JSON.stringify({ q, subject, source }) }).then((r) => r.images);
    imageCache.set(imageKey(q, subject), p.catch(() => []));
    return p.then(working);
  },
  health: () => req<{ ok: boolean; version: string }>('/health'),
  lessons: () => req<LessonSummary[]>('/lessons'),
  lesson: (id: string) => req<{ lesson: LessonSummary; events: LessonEvent[] }>(`/lessons/${encodeURIComponent(id)}`),
  /** What was added after `after`, and whether the lesson is still being written. */
  lessonEvents: (id: string, after: number) => req<{ status: LessonSummary['status']; events: LessonEvent[] }>(`/lessons/${encodeURIComponent(id)}/events?after=${after}`),
  deleteLesson: (id: string) => req<{ ok: true }>(`/lessons/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  savePosition: (id: string, position: { scene?: string; step?: string; chunk?: number }) =>
    req<{ ok: true }>(`/lessons/${encodeURIComponent(id)}/position`, { method: 'PUT', body: JSON.stringify(position) }),
  courses: () => req<CourseSummary[]>('/courses'),
  course: (id: string) => req<CourseDetail>(`/courses/${encodeURIComponent(id)}`),
  deleteCourse: (id: string) => req<{ ok: true }>(`/courses/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  suggestFocus: (topic: string, language: string) => req<FocusSuggestions>('/courses/suggest', { method: 'POST', body: JSON.stringify({ topic, language }) }),
  patchClass: (id: string, cid: string, patch: ClassPatch) =>
    req<CourseDetail>(`/courses/${encodeURIComponent(id)}/classes/${encodeURIComponent(cid)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  completeClass: (id: string, cid: string) =>
    req<{ course: CourseDetail; next: CourseClassInfo | null }>(`/courses/${encodeURIComponent(id)}/classes/${encodeURIComponent(cid)}/complete`, { method: 'POST' }),
  resetClass: (id: string, cid: string) => req<CourseDetail>(`/courses/${encodeURIComponent(id)}/classes/${encodeURIComponent(cid)}/reset`, { method: 'POST' }),
  settings: () => req<Settings>('/settings'),
  saveSettings: (patch: SettingsPatch) => req<Settings>('/settings', { method: 'PUT', body: JSON.stringify(patch) }),
  providersHealth: () => req<ProviderHealth[]>('/providers/health'),
  apiKeys: () => req<ApiKeyStatus[]>('/keys'),
  /** The key goes to the local API only and is never sent back. */
  saveApiKey: (id: ApiKeyId, value: string) => req<ApiKeyStatus>(`/keys/${id}`, { method: 'PUT', body: JSON.stringify({ value }) }),
  removeApiKey: (id: ApiKeyId) => req<ApiKeyStatus>(`/keys/${id}`, { method: 'DELETE' }),
  testApiKey: (id: ApiKeyId) => req<{ ok: boolean; detail?: string; warning?: boolean }>(`/keys/${id}/test`, { method: 'POST' }),
  geminiModels: () => req<string[]>('/providers/gemini/models'),
  voices: (provider?: string) => req<{ id: string; name: string; lang?: string }[]>(`/tts/voices${provider ? `?provider=${provider}` : ''}`),
  tts: (body: { text: string; voice: string; speed: number; lang: string; provider: string }) =>
    req<ArrayBuffer>('/tts', { method: 'POST', body: JSON.stringify(body) }),
  stt: async (audio: Blob, lang: string) => {
    const res = await fetch(`${API_URL}/stt?lang=${encodeURIComponent(lang)}`, {
      method: 'POST',
      body: audio,
      headers: { 'content-type': audio.type || 'audio/webm', ...(await authHeaders()) },
    });
    if (!res.ok) throw new ApiError(res.status, 'speech-to-text failed');
    return (await res.json()) as { text: string };
  },
};
