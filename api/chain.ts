import type { ServerResponse } from 'node:http';
import { scenarioSchema, respond, errorResponse, preflight, type ApiRequest } from '../src/server/http.js';
import { snapshotWithFallback, readChainData } from '../src/server/db.js';
import { loadSelectionContext } from '../src/server/selectionContext.js';
import { answerService, planPromotion, recommendAssortment, staticChainConfig, suggestAcquisition } from '../src/lib/chain.js';

const numberParam = (value: string | null, fallback: number) => {
  if (value === null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'GET') return respond(res,405,{error:'仅支持 GET'});
  try {
    const url = new URL(req.url ?? '/', 'https://local.test');
    const scenario = scenarioSchema.parse(url.searchParams.get('scenario') ?? 'base');
    const { snapshot } = await snapshotWithFallback(scenario);
    let chain = staticChainConfig();
    let backend: 'neon' | 'static' = 'static';
    try { chain = await readChainData(); backend = 'neon'; } catch { chain = staticChainConfig(); }
    const objectiveParam = url.searchParams.get('objective') ?? 'revenue';
    const objective = objectiveParam === 'traffic' || objectiveParam === 'clearance' ? objectiveParam : 'revenue';
    const selectionContext = await loadSelectionContext(snapshot.store.date);
    respond(res,200,{
      selection: recommendAssortment(snapshot, chain, { budget: numberParam(url.searchParams.get('selectionBudget'), 300), ...selectionContext }),
      promotion: planPromotion(snapshot, chain, {
        budget: numberParam(url.searchParams.get('promotionBudget'), 300),
        objective,
      }),
      acquisition: suggestAcquisition(snapshot, chain),
      service: {
        policies: chain.servicePolicies,
        sample: answerService('顾客说蓝莓坏了怎么赔？', chain),
      },
      source: snapshot.source,
      backend,
      asOf: snapshot.asOf,
    });
  } catch (error) { errorResponse(res,error); }
}
