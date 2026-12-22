import type { ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { body, contextSchema, sessionSchema, respond, errorResponse, preflight, type ApiRequest } from '../src/server/http.js';
import { database, executionHistory, readChainData, readSnapshot } from '../src/server/db.js';
import { existingColumns } from '../src/server/tables.js';
import { computePlan } from '../src/lib/planner.js';
import { buildActionPlan } from '../src/lib/actions.js';
import { planPromotion, recommendAssortment, staticChainConfig, suggestAcquisition } from '../src/lib/chain.js';
import { loadSelectionContext } from '../src/server/selectionContext.js';

const actualSchema = z.object({
  id: z.string().uuid(), sessionId: sessionSchema,
  // 回填分“执行偏差”和“外部因素”；note 是旧记录的兼容字段。
  actuals: z.object({
    revenue: z.number().min(0).max(1000000),
    waste: z.number().int().min(0).max(10000),
    actions: z.string().min(1).max(1000).optional(),
    external: z.string().max(1000).optional(),
    note: z.string().max(1000).optional(),
  }).refine(value => Boolean(value.actions || value.note), '请填写实际做了什么'),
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
      const snapshot = await readSnapshot(c.scenario);
      // 带 AI 决策时以决策里的杠杆为准，保证存下来的方案和 AI 的选择一致。
      const plan = c.aiDecision
        ? computePlan(snapshot, c.aiDecision.levers.pricing, c.budget, c.aiDecision.levers.demandLevel, { bufferPct: c.aiDecision.levers.bufferPct })
        : c.bufferPct === undefined
          ? computePlan(snapshot, c.strategy, c.budget, c.demandLevel)
          : computePlan(snapshot, c.strategy, c.budget, c.demandLevel, { bufferPct: c.bufferPct });
      const id = randomUUID();
      // 行动单：采用时把当时的试销、投放、获客、补货动作一起存下来，历史记录不随当前配置改写。
      let chain = staticChainConfig();
      try { chain = await readChainData(); } catch { /* 配置表不可用时用静态配置 */ }
      const selectionContext = await loadSelectionContext(snapshot.store.date);
      const actionPlan = buildActionPlan({
        snapshot, plan,
        promotion: planPromotion(snapshot, chain, { budget: c.budget, objective: 'revenue' }),
        acquisition: suggestAcquisition(snapshot, chain),
        selection: recommendAssortment(snapshot, chain, { budget: 300, ...selectionContext }),
      });
      // 表里还没有 actions 列时（迁移未跑）只存方案本身，不因为缺列让采用失败。
      const hasActions = (await existingColumns('action_records')).has('actions');
      await database().query(
        hasActions
          ? 'INSERT INTO action_records(id,session_id,scenario,plan,ai_decision,actions) VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb)'
          : 'INSERT INTO action_records(id,session_id,scenario,plan,ai_decision) VALUES($1,$2,$3,$4::jsonb,$5::jsonb)',
        hasActions
          ? [id, c.sessionId, c.scenario, JSON.stringify(plan), c.aiDecision ? JSON.stringify(c.aiDecision) : null, JSON.stringify(actionPlan)]
          : [id, c.sessionId, c.scenario, JSON.stringify(plan), c.aiDecision ? JSON.stringify(c.aiDecision) : null],
      );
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
