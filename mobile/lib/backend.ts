// Client for the managed-AI backend (the developer's key lives server-side).
// Configured via EXPO_PUBLIC_AI_BACKEND_URL, or derived from the Supabase
// project's Edge Function (`/functions/v1/ai`). When unset, the app falls back
// to the offline previews in lib/ai.ts and lib/lang.ts.

import { env, features } from './env';

export class BackendError extends Error {}

function backendUrl(): string {
  if (env.aiBackendUrl) return env.aiBackendUrl;
  if (features.supabase) return `${env.supabaseUrl.replace(/\/$/, '')}/functions/v1/ai`;
  return '';
}

export function aiBackendEnabled(): boolean {
  return !!backendUrl();
}

export type Choice = 'send' | 'local' | 'cancel';

/** 送る直前に利用者へ見せて選んでもらう側(lib/consent.tsx) */
export interface Approve {
  ask(req: { kind: string; input: Record<string, unknown> }): Promise<Choice>;
  /** 送ったのに結果を使えなかったとき(コインを戻す) */
  failed(): void;
}

let inFlight = false;

/**
 * 外部へ送る唯一の入口。利用者が「送る」を選んだときだけ、画面に見せた input をそのまま送る。
 * null は「やめる」か、送信中の二重の操作。sent:false は端末の中で作る。
 */
export async function sendIfApproved<T>(
  kind: string,
  input: Record<string, unknown>,
  approve: Approve | undefined,
): Promise<{ sent: true; data: T } | { sent: false } | null> {
  if (!aiBackendEnabled() || !approve) return { sent: false };
  if (inFlight) return null;
  inFlight = true;
  try {
    const choice = await approve.ask({ kind, input });
    if (choice === 'cancel') return null;
    if (choice === 'local') return { sent: false };
    try {
      return { sent: true, data: await post<T>(kind, input) };
    } catch (e) {
      approve.failed();
      throw e;
    }
  } finally {
    inFlight = false;
  }
}

/** POST { kind, input } to the backend and return its JSON body. */
async function post<T>(kind: string, input: unknown): Promise<T> {
  const url = backendUrl();
  if (!url) throw new BackendError('backend not configured');

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  // When hitting Supabase Edge Functions, the anon key authorizes the request.
  if (!env.aiBackendUrl && features.supabase) {
    headers.Authorization = `Bearer ${env.supabaseAnonKey}`;
    headers.apikey = env.supabaseAnonKey;
  }
  // Shared-secret to deter direct abuse of the (no-JWT) function. Obfuscation,
  // not strong auth — the real gate is the server checking APP_SHARED_SECRET.
  if (env.appToken) headers['x-app-token'] = env.appToken;

  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ kind, input }) });
  } catch {
    throw new BackendError('ネットワークに接続できませんでした。');
  }
  if (!res.ok) {
    const raw = await res.text().catch(() => '');
    throw new BackendError(`生成に失敗しました（${res.status}）。${raw.slice(0, 120)}`);
  }
  return res.json() as Promise<T>;
}
