import type { WriteKind, WritePreview } from './writeTypes';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const TOKEN_KEY = 'fresh-write-token';

export function getWriteToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setWriteToken(token: string) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

async function post<T>(path: string, data: unknown, token?: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Store-Token': token } : {}) },
    body: JSON.stringify(data),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || '写入失败');
  return result as T;
}

function missingToken() {
  const error = new Error('请先在经营约束里设置门店写入口令');
  error.name = 'WriteTokenMissing';
  return error;
}

export async function writePreview(kind: WriteKind, payload: Record<string, unknown>, sessionId: string) {
  return post<WritePreview>('/api/writes/preview', { kind, payload, sessionId });
}

export async function writeCommit(previewId: string, sessionId: string) {
  const token = getWriteToken();
  if (!token) throw missingToken();
  return post<{ ok: boolean; auditIds: string[]; summary: string }>('/api/writes/commit', { previewId, sessionId }, token);
}

export async function writeUndo(auditId: string, sessionId: string) {
  const token = getWriteToken();
  if (!token) throw missingToken();
  return post<{ ok: boolean }>('/api/writes/undo', { auditId, sessionId }, token);
}
