import type { ServerResponse } from 'node:http';
import { z } from 'zod';
import { body, respond, sessionSchema, preflight, type ApiRequest } from '../src/server/http.js';
import { receiptSchema } from '../src/lib/receipts.js';
import { extractReceipt, salesHistory, saveReceipt } from '../src/server/receipts.js';

const image=z.string().max(3500000).regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);
const extract=z.object({action:z.literal('extract'),sessionId:sessionSchema,image:image.optional(),text:z.string().max(20000).optional()})
  .refine(v=>Boolean(v.image)||Boolean(v.text?.trim()),'请上传图片或填写销售记录');
const save=z.object({action:z.literal('save'),sessionId:sessionSchema,document:receiptSchema,
  fingerprint:z.string().regex(/^[a-f0-9]{64}$/),filename:z.string().min(1).max(150),source:z.enum(['image','text'])});
export default async function handler(req:ApiRequest,res:ServerResponse) {
  if (preflight(req,res)) return;
  try {
    if(req.method==='GET') {
      const sessionId=sessionSchema.parse(new URL(req.url||'/','http://localhost').searchParams.get('sessionId')||req.query?.sessionId);
      return respond(res,200,{records:await salesHistory(sessionId)});
    }
    if(req.method!=='POST')return respond(res,405,{error:'仅支持 GET / POST'});
    const data=await body(req,3600000);
    const request=z.discriminatedUnion('action',[extract,save]).parse(data);
    if(request.action==='extract')return respond(res,200,await extractReceipt(request));
    return respond(res,200,await saveReceipt(request));
  }catch(error) {
    const message=error instanceof Error?error.message:'';
    const expected=/^(识别|DeepSeek|模型|请补充|明细金额|请求过长)/.test(message)||message.includes('数量 × 单价与金额不一致');
    respond(res,error instanceof z.ZodError?400:503,{error:error instanceof z.ZodError?'图片或销售字段不合法，请检查格式和文件大小':expected?message:'销售数据暂时无法保存，请稍后重试'});
  }
}
