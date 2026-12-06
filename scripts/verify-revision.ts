import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import type { ChatResult, DailyPlan } from '../src/lib/types';
const url=process.argv[2]||'http://127.0.0.1:4173';
const previous=JSON.parse(await readFile(url.startsWith('https://')?'docs/verification/live-results.json':'docs/verification/local-service-results.json','utf8'));
const sessionId=previous.results.find((r:{name:string})=>r.name==='持久化采用与实际动作回填').data.sessionId;
const context={sessionId,scenario:'new-order',strategy:'balanced',budget:2000,demandLevel:'base'};
async function ask(text:string):Promise<ChatResult & {plan?:DailyPlan}> {
  const res=await fetch(`${url}/api/chat`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...context,messages:[{role:'user',content:text}]}),signal:AbortSignal.timeout(110000)});
  assert.ok(res.ok);return res.json();
}
const review=await ask('我已经回填了实际经营结果，请读取本会话记录，比较预期与实际，解释下一轮判断应该怎样修正。');
assert.ok(review.traces.some(t=>t.name==='get_execution_history'&&t.ok));
assert.ok(!/主因是|证明.*天气|天气.*证明/.test(review.content));
assert.match(review.content,/单品|品类/);
assert.ok(!review.plan || review.plan.demandLevel==='base','仅回填当日雨情不能自动切换明日需求');
const low=await ask('明天也担心散客变少，请按需求偏低的情景重算，同时给今天定价和明天补货。');
assert.equal(low.plan?.demandLevel,'low');
assert.ok(!/蓝莓.{0,70}预计清0/.test(low.content),'不能把预计剩余误写成预计售出');
assert.equal(low.plan?.restock.find(r=>r.productId==='blueberry')?.confirmedOrders,35);
assert.ok(low.plan!.restock.find(r=>r.productId==='blueberry')!.suggestedQuantity<45);
await writeFile('docs/verification/revision-results.json',JSON.stringify({url,checkedAt:new Date().toISOString(),review,low},null,2));
console.log('复盘归因边界、真实工具低需求重算与确认订单约束验证通过。');
