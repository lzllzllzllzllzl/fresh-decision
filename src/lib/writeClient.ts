import type { WriteKind, WritePreview } from './writeTypes.js';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');

async function post<T>(path: string, data: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const text = await res.text();
  let result: { error?: string } | null = null;
  try { result = text ? JSON.parse(text) : null; } catch { /* 平台纯文本错误页 */ }
  if (!res.ok) throw new Error(result?.error || `写入服务暂时不可用（HTTP ${res.status}）`);
  return result as T;
}

export async function writePreview(kind: WriteKind, payload: Record<string, unknown>, sessionId: string) {
  return post<WritePreview>('/api/writes/preview', { kind, payload, sessionId });
}

export async function writeCommit(previewId: string, sessionId: string) {
  return post<{ ok: boolean; auditIds: string[]; summary: string }>('/api/writes/commit', { previewId, sessionId });
}

export async function writeUndo(auditId: string, sessionId: string) {
  return post<{ ok: boolean }>('/api/writes/undo', { auditId, sessionId });
}
