import type { ServerResponse } from 'node:http';
import { z } from 'zod';
import { body, demandSchema, preflight, scenarioSchema, respond, errorResponse, type ApiRequest } from '../src/server/http.js';
import { snapshotWithFallback } from '../src/server/db.js';
import { decideDailyPlan } from '../src/server/decision.js';

const schema = z.object({
  scenario: scenarioSchema.default('base'),
  budget: z.number().min(0).max(100000).default(2000),
  demandLevel: demandSchema.default('base'),
  goal: z.string().max(200).optional(),
});
/** AI 经营决策：在引擎算出的候选里选杠杆。数字不在这里产生，前端按返回的杠杆用同一个 computePlan 重算。 */
export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'POST') return respond(res,405,{error:'仅支持 POST'});
  try {
    const c = schema.parse(await body(req));
    if(c.scenario==='tool-error')return respond(res,409,{error:'库存工具失败，暂不能做依赖库存的决策'});
    const { snapshot } = await snapshotWithFallback(c.scenario);
    respond(res,200,await decideDailyPlan({ snapshot, budget: c.budget, demandLevel: c.demandLevel, goal: c.goal }));
  } catch (error) { errorResponse(res,error); }
}
