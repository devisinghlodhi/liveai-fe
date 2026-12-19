import type { ApiKeyId, ApiKeyStatus, BoardImage, ClassPatch, CourseClassInfo, CourseDetail, CourseSummary, FocusSuggestions, LessonEvent, LessonSummary, ProviderHealth, Settings, SettingsPatch } from '@liveai/protocol';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

let tokenPromise: Promise<string | null> | null = null;

/** The local API token, read by our own Next.js server from the API's data dir. */
export function getToken(force = false): Promise<string | null> {
  if (!tokenPromise || force) {
    tokenPromise = fetch('/api/token', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { token: null }))
      .then((j: { token: string | null }) => j.token)
      .catch(() => null);
  }
  return tokenPromise;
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
  const token = await getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
  });
  if (res.status === 401 && token) {
    await getToken(true); // API restarted with a new token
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

const imageCache = new Map<string, Promise<BoardImage | null>>();
const imageKey = (q: string, subject?: string) => `${subject?.trim().toLowerCase() ?? ''}|${q.trim().toLowerCase()}`;

export const api = {
  /** A freely licensed picture for a board subject and search phrase (found once on the server, then cached). */
  resolveImage: (q: string, subject?: string) => {
    const key = imageKey(q, subject);
    let p = imageCache.get(key);
    if (!p) {
      const params = new URLSearchParams({ q, ...(subject ? { subject } : {}) });
      p = req<{ image: BoardImage | null }>(`/images/resolve?${params}`).then((r) => r.image, () => null);
      imageCache.set(key, p);
    }
    return p;
  },
  /** The learner flags a picture as wrong: the server never uses it for this subject again and answers the next best. */
  reportImage: (q: string, subject: string | undefined, source: string) => {
    const p = req<{ image: BoardImage | null }>('/images/report', { method: 'POST', body: JSON.stringify({ q, subject, source }) }).then((r) => r.image);
    imageCache.set(imageKey(q, subject), p.catch(() => null));
    return p;
  },
  imageUrl: (file: string) => `${API_URL}/images/file/${encodeURIComponent(file)}`,
  health: () => req<{ ok: boolean; version: string }>('/health'),
  lessons: () => req<LessonSummary[]>('/lessons'),
  lesson: (id: string) => req<{ lesson: LessonSummary; events: LessonEvent[] }>(`/lessons/${encodeURIComponent(id)}`),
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
    const token = await getToken();
    const res = await fetch(`${API_URL}/stt?lang=${encodeURIComponent(lang)}`, {
      method: 'POST',
      body: audio,
      headers: { 'content-type': audio.type || 'audio/webm', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new ApiError(res.status, 'speech-to-text failed');
    return (await res.json()) as { text: string };
  },
};
