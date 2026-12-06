import type { ServerResponse } from 'node:http';
import { z } from 'zod';
import { body, contextSchema, respond, errorResponse, preflight, type ApiRequest } from '../src/server/http.js';
import { snapshotWithFallback } from '../src/server/db.js';
import { runAssistant } from '../src/server/assistant.js';

const schema = contextSchema.extend({
  messages: z.array(z.object({ role: z.enum(['user','assistant']), content: z.string().min(1).max(3000) })).min(1).max(12),
  summary: z.boolean().optional(),
});
export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'POST') return respond(res,405,{error:'仅支持 POST'});
  try {
    const c = schema.parse(await body(req));
    const { snapshot } = await snapshotWithFallback(c.scenario);
    respond(res,200,await runAssistant({ ...c, snapshot }));
  } catch (error) { errorResponse(res,error); }
}
