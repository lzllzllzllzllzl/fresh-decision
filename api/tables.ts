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
    if (!table) {
      const tables = await listTables();
      return respond(res,200,{ tables, source:'neon', asOf:new Date().toISOString() });
    }
    const data = await readTable(table, limit, offset);
    respond(res,200,{ ...data, source:'neon', asOf:new Date().toISOString() });
  } catch (error) {
    const notAllowed = error instanceof Error && error.message === '表不在允许列表中';
    respond(res, notAllowed ? 400 : 503, { error: notAllowed ? '表不在允许列表中' : '数据库未连接' });
  }
}
