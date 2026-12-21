import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { connection } from 'next/server';

/** Hands the API's local token to this (same-origin) page. The API writes it on first run. */
export async function GET() {
  await connection();
  // online there is no local token, and one must never be handed to visitors: they sign in instead
  if (process.env.VERCEL) return Response.json({ token: null }, { status: 404, headers: { 'cache-control': 'no-store' } });
  const file = process.env.LIVEAI_TOKEN_FILE ?? resolve(process.cwd(), '../liveai-be/data/local-token');
  try {
    const token = (await readFile(file, 'utf8')).trim();
    return Response.json({ token }, { headers: { 'cache-control': 'no-store' } });
  } catch {
    return Response.json({ token: null }, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
}
