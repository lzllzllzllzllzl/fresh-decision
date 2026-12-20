import type { ServerResponse } from 'node:http';
import { respond, preflight, type ApiRequest } from '../src/server/http.js';
import { listTables, readTable } from '../src/server/tables.js';

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'GET') return respond(res,405,{error:'仅支持 GET'});
  try {
    const url = new URL(req.url ?? '/', 'https://local.test');
    const table = url.searchParams.get('table');
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
    const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0) || 0);
    // 带上会话 ID 只是为了在会话表里标出“本会话”的行，不改变列出的范围。
    const requested = url.searchParams.get('sessionId') ?? '';
    const sessionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requested) ? requested : undefined;
    if (!table) {
      const tables = await listTables();
      return respond(res,200,{ tables, source:'neon', asOf:new Date().toISOString() });
    }
    const mineOnly = url.searchParams.get('mine') === '1';
    const data = await readTable(table, limit, offset, sessionId, mineOnly);
    respond(res,200,{ ...data, source:'neon', asOf:new Date().toISOString() });
  } catch (error) {
    const notAllowed = error instanceof Error && error.message === '表不在允许列表中';
    respond(res, notAllowed ? 400 : 503, { error: notAllowed ? '表不在允许列表中' : '数据库未连接' });
  }
}
