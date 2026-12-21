'use client';

import { COURSE_WS, WS } from '@liveai/protocol';
import { API_URL, getToken, needSignIn } from './api';

const SESSION_KEY = 'liveai.sessionId';
const RETRY_MS = 3000;

type Handler = (data: never) => void;
export type Ack = { ok: boolean; code?: string; message?: string; [k: string]: unknown };

interface Reply {
  action: string;
  abort: AbortController;
  /** Carries a lesson: every reply except a prefetch, whose class is silent until the learner opens it. */
  live: boolean;
  /** A newer question replaced it: its last statuses must not overwrite the new one's. */
  superseded: boolean;
}

/** This learner's tutor session: one generation at a time, across reloads. */
export function sessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id || !/^[\w-]{8,64}$/.test(id)) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

/**
 * The connection to the tutor API. Every action is one request, and everything it causes streams back in the
 * reply (lesson events, statuses, plan events), so no connection stays open between questions. If the page goes
 * away, the API finishes and saves the work.
 */
export class TutorLink {
  connected = false;
  private closed = false;
  private handlers = new Map<string, Set<Handler>>();
  private replies = new Set<Reply>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  on<T>(event: string, fn: (data: T) => void): this {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(fn as Handler);
    return this;
  }

  private dispatch(event: string, data?: unknown) {
    if (!this.closed) this.handlers.get(event)?.forEach((fn) => fn(data as never));
  }

  /** Whether a reply is open that may still bring lesson events. */
  get streaming(): boolean {
    return [...this.replies].some((r) => r.live && !r.superseded);
  }

  /** Check that the API answers and accepts us; keeps trying until it does. */
  async connect(): Promise<void> {
    if (this.closed) return;
    if (this.timer) clearTimeout(this.timer);
    try {
      const token = await getToken();
      const res = await fetch(`${API_URL}/settings`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      if (res.status === 401) {
        await getToken(true);
        void needSignIn();
      }
      if (!res.ok) throw new Error(String(res.status));
      if (this.closed || this.connected) return;
      this.connected = true;
      this.dispatch('connect');
    } catch {
      this.lost();
    }
  }

  private lost() {
    if (this.closed) return;
    this.connected = false;
    this.dispatch('disconnect');
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.connect(), RETRY_MS);
  }

  /** Send an action without waiting for its answer; a failure arrives as an error event. */
  emit(action: string, payload: unknown) {
    void this.request(action, payload).catch((e: Error) => this.dispatch(WS.error, { code: 'unavailable', message: e.message, retryable: true, action: 'retry' }));
  }

  /** Send an action; resolves with its answer. What it causes keeps arriving as events after that. */
  request(action: string, payload: unknown, timeoutMs = 20_000): Promise<Ack> {
    if (action === WS.ask || action === WS.continue) for (const r of this.replies) if (r.live) r.superseded = true;
    const reply: Reply = { action, abort: new AbortController(), live: action !== COURSE_WS.prefetch, superseded: false };
    this.replies.add(reply);
    return new Promise<Ack>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The tutor API did not answer.')), timeoutMs);
      const settle = (fn: () => void) => {
        clearTimeout(timer);
        fn();
      };
      this.read(reply, payload, (ack) => settle(() => resolve(ack)))
        .then(() => settle(() => reject(new Error('The tutor API did not answer.')))) // no effect once acknowledged
        .catch((e: Error) => {
          settle(() => reject(e));
          if (!reply.abort.signal.aborted) void this.connect(); // finds out whether the API is still there
        })
        .finally(() => this.replies.delete(reply));
    });
  }

  private async read(reply: Reply, payload: unknown, onAck: (a: Ack) => void) {
    const token = await getToken();
    const res = await fetch(`${API_URL}/tutor/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ sessionId: sessionId(), action: reply.action, payload }),
      signal: reply.abort.signal,
    }).catch((e: Error) => {
      if (!reply.abort.signal.aborted) this.connected = false;
      throw e;
    });
    if (!res.ok || !res.body) throw new Error(res.status === 401 ? 'Sign in first' : `The tutor API answered ${res.status}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      buf += value;
      const lines = buf.split('\n');
      buf = lines.pop()!;
      for (const line of lines) {
        if (!line) continue; // keep-alive
        const m = JSON.parse(line) as { e: string; d?: unknown };
        if (m.e === 'ack') onAck(m.d as Ack);
        else if (m.e !== 'end') {
          if (m.e === WS.status || m.e === WS.event) reply.live = true;
          if (reply.superseded && (m.e === WS.status || m.e === WS.error)) continue;
          this.dispatch(m.e, m.d);
        }
      }
    }
  }

  close() {
    this.closed = true;
    this.connected = false;
    if (this.timer) clearTimeout(this.timer);
    this.handlers.clear();
    for (const r of this.replies) r.abort.abort();
  }
}

/** A connected link, for pages other than the classroom (the course pages). */
export async function connectTutor(): Promise<TutorLink> {
  const link = new TutorLink();
  await new Promise<void>((resolve, reject) => {
    const fail = setTimeout(() => {
      link.close();
      reject(new Error('The tutor API is not reachable.'));
    }, 8000);
    link.on('connect', () => {
      clearTimeout(fail);
      resolve();
    });
    void link.connect();
  });
  return link;
}
