import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
export type ApiRequest = IncomingMessage & { body?: unknown; query?: Record<string,string|string[]> };
export const scenarioSchema = z.enum(['base','market-drop','new-order','data-short','tool-error']);
export const strategySchema = z.enum(['steady','balanced','clearance']);
export const demandSchema = z.enum(['low','base','high']);
export const sessionSchema = z.string().uuid();
/** 采用方案时附带的 AI 决策；字段和 AiDecision 一致，长度都有限制。 */
export const aiDecisionSchema = z.object({
  levers: z.object({ pricing: strategySchema, bufferPct: z.number().min(0).max(0.2), demandLevel: demandSchema }),
  choiceId: z.string().max(60).nullish(),
  confidence: z.enum(['high', 'medium', 'low']),
  headline: z.string().max(60),
  reason: z.string().max(400),
  watch: z.string().max(200).default(''),
  actions: z.array(z.string().max(120)).max(3).default([]),
  rejected: z.array(z.object({ choiceId: z.string().max(60), why: z.string().max(160) })).max(3).default([]),
  warnings: z.array(z.string().max(200)).max(6).default([]),
});
export const contextSchema = z.object({
  scenario: scenarioSchema.default('base'),
  strategy: strategySchema.default('balanced'),
  demandLevel: demandSchema.default('base'),
  budget: z.number().min(0).max(100000).default(2000),
  /** 明日缓冲杠杆；不传时沿用旧规则（优先去库存 0%，其余 8%）。 */
  bufferPct: z.number().min(0).max(0.2).optional(),
  aiDecision: aiDecisionSchema.nullish(),
  sessionId: sessionSchema,
});
export function cors(res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}
export function preflight(req: ApiRequest, res: ServerResponse) {
  if (req.method !== 'OPTIONS') return false;
  cors(res);
  res.statusCode = 204;
  res.end();
  return true;
}
export function respond(res: ServerResponse, status: number, data: unknown) {
  cors(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.end(JSON.stringify(data));
}
export async function body(req: ApiRequest, maxLength=50000) {
  if (req.body !== undefined) {
    const serialized=typeof req.body === 'string'?req.body:JSON.stringify(req.body);
    if(Buffer.byteLength(serialized)>maxLength)throw new Error('请求过长');
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  }
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > maxLength) throw new Error('请求过长');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
export function errorResponse(res: ServerResponse, error: unknown) {
  respond(res, error instanceof z.ZodError ? 400 : 503, {
    error: error instanceof z.ZodError ? '请求参数不完整或不合法' : '服务暂时不可用，请稍后重试。',
  });
}
