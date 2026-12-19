'use client';

import { io, type Socket } from 'socket.io-client';
import { WS } from '@liveai/protocol';
import { API_URL, getToken } from './api';

const SESSION_KEY = 'liveai.sessionId';

/** A socket joined to the learner's tutor session, for pages other than the classroom (the course wizard). */
export async function connectTutor(): Promise<Socket> {
  const token = await getToken();
  const socket = io(`${API_URL}${WS.namespace}`, { auth: { token }, transports: ['websocket'], reconnection: true, reconnectionDelay: 500 });
  await new Promise<void>((resolve, reject) => {
    const fail = setTimeout(() => reject(new Error('The tutor API is not reachable.')), 8000);
    socket.on('connect', () => socket.emit(WS.join, { sessionId: localStorage.getItem(SESSION_KEY) ?? undefined }));
    socket.on(WS.joined, (j: { sessionId: string }) => {
      localStorage.setItem(SESSION_KEY, j.sessionId);
      clearTimeout(fail);
      resolve();
    });
  });
  return socket;
}
