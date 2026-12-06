import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { ReceiptDocument,SalesImport } from '../src/lib/receipts';
import type { ChatResult } from '../src/lib/types';
const target=process.argv[2]||'http://127.0.0.1:4173';
assert.ok(target.startsWith('https://')||/^http:\/\/127\.0\.0\.1:\d+$/.test(target));
const sessionId=randomUUID();
async function call<T>(data:unknown):Promise<T>{
  const res=await fetch(`${target}/api/sales`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data as object,sessionId}),signal:AbortSignal.timeout(110000)});
  const result=await res.json();assert.ok(res.ok,result.error);return result as T;
}
type Extraction={document:ReceiptDocument;model:string;fingerprint:string};
type Saved={duplicate:boolean;records:SalesImport[]};
const image=`data:image/jpeg;base64,${(await readFile('tests/fixtures/sales-receipt.jpg')).toString('base64')}`;
const extracted=await call<Extraction>({action:'extract',image});
assert.equal(extracted.model,'deepseek-flash');
assert.equal(extracted.document.saleDate,'2026-12-06');
assert.equal(extracted.document.scope,'receipt');
assert.equal(extracted.document.totalAmount,363.3);
assert.equal(extracted.document.items.find(i=>i.productId==='blueberry')?.quantity,10);
const saved=await call<Saved>({action:'save',...extracted,filename:'功能验证售货单.jpg',source:'image'});
assert.equal(saved.duplicate,false);assert.equal(saved.records.length,1);
const duplicate=await call<Saved>({action:'save',...extracted,filename:'再次拍摄售货单.jpg',source:'image',fingerprint:'1'.repeat(64)});
assert.equal(duplicate.duplicate,true);assert.equal(duplicate.records.length,1);
const text=await call<Extraction>({action:'extract',text:'2026年12月6日全天销售汇总，实际销售额2100元。没有商品销量明细。'});
assert.equal(text.document.scope,'day-summary');assert.equal(text.document.totalAmount,2100);assert.equal(text.document.items.length,0);
const summary=await call<Saved>({action:'save',...text,filename:'全天销售汇总',source:'text'});
assert.equal(summary.records.length,2);
const reread=await fetch(`${target}/api/sales?sessionId=${sessionId}`).then(r=>r.json()) as {records:SalesImport[]};
assert.equal(reread.records.length,2);
const chatRes=await fetch(`${target}/api/chat`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({sessionId,scenario:'base',strategy:'balanced',budget:2000,messages:[{role:'user',content:'我刚上传了销售单和全天销售汇总，请读取实际销售额，和模拟预计收入对照，提醒信息缺口。'}]}),signal:AbortSignal.timeout(110000)});
assert.ok(chatRes.ok);const chat=await chatRes.json() as ChatResult;
assert.ok(chat.traces.some(t=>t.name==='get_uploaded_sales'&&t.ok));
assert.match(chat.content,/2100|2,100/);
assert.ok(!/2463[.,]3|2,463[.,]3/.test(chat.content));
const result={
  url:target,checkedAt:new Date().toISOString(),sessionId,
  tests:['真实图片识别日期、商品数量与实收','Neon 保存并回读','同单号不同照片防重','文字全天销售汇总无虚构明细','AI 读取销售记录并按汇总优先计算'],
  extracted,text,records:reread.records,chat:{content:chat.content,traces:chat.traces.map(t=>({name:t.name,arguments:t.arguments,ok:t.ok}))},
};
const output=`docs/verification/${target.startsWith('https://')?'cloud-':''}receipt-results.json`;
await writeFile(output,JSON.stringify(result,null,2)+'\n');
console.log('真实售货单图片、文字汇总、Neon 保存防重与 AI 读取验证通过。');
if(target.startsWith('https://')) {
  console.log(`FRESH_SALES_META:${JSON.stringify({url:result.url,checkedAt:result.checkedAt,sessionId,tests:result.tests})}`);
  console.log(`FRESH_SALES_EXTRACT:${JSON.stringify(extracted)}`);
  console.log(`FRESH_SALES_TEXT:${JSON.stringify(text)}`);
  console.log(`FRESH_SALES_RECORDS:${JSON.stringify(reread.records)}`);
  console.log(`FRESH_SALES_CHAT:${JSON.stringify(result.chat)}`);
}
