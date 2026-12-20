import type { ServerResponse } from 'node:http';
import { z } from 'zod';
import { body, respond, preflight, type ApiRequest } from '../src/server/http.js';
import { commitWrite, previewWrite, undoWrite, writeCommitSchema, writePreviewSchema, writeUndoSchema } from '../src/server/writes.js';

function tokenFrom(req: ApiRequest) {
  const value = req.headers['x-store-token'];
  return Array.isArray(value) ? value[0] : value;
}

function fail(res: ServerResponse, error: unknown) {
  if (error instanceof z.ZodError) return respond(res, 400, { error: '写入参数不合法' });
  const message = error instanceof Error ? error.message : '写入失败';
  const forbidden = message.includes('口令') || message.includes('未开放');
  respond(res, forbidden ? 403 : 409, { error: message });
}

export default async function handler(req: ApiRequest, res: ServerResponse) {
  if (preflight(req,res)) return;
  if (req.method !== 'POST') return respond(res,405,{error:'仅支持 POST'});
  try {
    const data = await body(req);
    if (req.url?.includes('/preview')) {
      return respond(res,200,await previewWrite(writePreviewSchema.parse(data)));
    }
    if (req.url?.includes('/undo')) {
      const parsed = writeUndoSchema.parse(data);
      await undoWrite({ ...parsed, token: tokenFrom(req) });
      return respond(res,200,{ok:true});
    }
    const parsed = writeCommitSchema.parse(data);
    return respond(res,200,await commitWrite({ ...parsed, token: tokenFrom(req) }));
  } catch (error) { fail(res,error); }
}
