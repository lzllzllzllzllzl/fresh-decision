import type { ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { body, contextSchema, sessionSchema, respond, errorResponse, preflight, type ApiRequest } from '../src/server/http.js';
import { database, executionHistory, readSnapshot } from '../src/server/db.js';
import { computePlan } from '../src/lib/planner.js';

const actualSchema = z.object({
  id: z.string().uuid(), sessionId: sessionSchema,
  actuals: z.object({ revenue: z.number().min(0).max(1000000), waste: z.number().int().min(0).max(10000), note: z.string().min(1).max(1000) }),
});
export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  try {
    if (req.method === 'GET') {
      const sessionId = sessionSchema.parse(new URL(req.url ?? '/', 'https://local.test').searchParams.get('sessionId'));
      return respond(res,200,{ records: await executionHistory(sessionId) });
    }
    if (req.method === 'POST') {
      const c = contextSchema.parse(await body(req));
      if(c.scenario==='tool-error')return respond(res,409,{error:'库存工具失败，暂不能采用依赖库存的方案'});
      const plan = computePlan(await readSnapshot(c.scenario), c.strategy, c.budget,c.demandLevel);
      const id = randomUUID();
      await database().query('INSERT INTO action_records(id,session_id,scenario,plan) VALUES($1,$2,$3,$4::jsonb)', [id,c.sessionId,c.scenario,JSON.stringify(plan)]);
      return respond(res,201,{ id, records: await executionHistory(c.sessionId) });
    }
    if (req.method === 'PATCH') {
      const c = actualSchema.parse(await body(req));
      const rows = await database().query('UPDATE action_records SET actuals=$1::jsonb WHERE id=$2 AND session_id=$3 RETURNING id', [JSON.stringify(c.actuals),c.id,c.sessionId]);
      return respond(res, rows.length ? 200 : 404, { records: await executionHistory(c.sessionId) });
    }
    respond(res,405,{error:'方法不支持'});
  } catch (error) { errorResponse(res,error); }
}
