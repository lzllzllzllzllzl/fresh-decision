import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
export type ApiRequest = IncomingMessage & { body?: unknown; query?: Record<string,string|string[]> };
export const scenarioSchema = z.enum(['base','market-drop','new-order','data-short','tool-error']);
export const strategySchema = z.enum(['steady','balanced','clearance']);
export const demandSchema = z.enum(['low','base','high']);
export const sessionSchema = z.string().uuid();
export const contextSchema = z.object({
  scenario: scenarioSchema.default('base'),
  strategy: strategySchema.default('balanced'),
  demandLevel: demandSchema.default('base'),
  budget: z.number().min(0).max(100000).default(2000),
  sessionId: sessionSchema,
});
export function respond(res: ServerResponse, status: number, data: unknown) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = status;
  res.end(JSON.stringify(data));
}
export async function body(req: ApiRequest) {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  const chunks: Buffer[] = []; let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 50000) throw new Error('请求过长');
    chunks.push(Buffer.from(chunk));
  }
  return JSON.parse(Buffer.concat(chunks).toString() || '{}');
}
export function errorResponse(res: ServerResponse, error: unknown) {
  respond(res, error instanceof z.ZodError ? 400 : 503, {
    error: error instanceof z.ZodError ? '请求参数不完整或不合法' : '服务暂时不可用，请稍后重试。',
  });
}
