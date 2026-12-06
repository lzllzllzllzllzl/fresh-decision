import type { ServerResponse } from 'node:http';
import { scenarioSchema, respond, errorResponse, preflight, type ApiRequest } from '../src/server/http.js';
import { snapshotWithFallback } from '../src/server/db.js';
import { computePlan } from '../src/lib/planner.js';

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'GET') return respond(res,405,{error:'仅支持 GET'});
  try {
    const url = new URL(req.url ?? '/', 'https://local.test');
    const scenario = scenarioSchema.parse(url.searchParams.get('scenario') ?? 'base');
    const data = await snapshotWithFallback(scenario);
    respond(res,200,{ ...data, plans: ['steady','balanced','clearance'].map(s => computePlan(data.snapshot, s as 'steady'|'balanced'|'clearance')) });
  } catch (error) { errorResponse(res,error); }
}
