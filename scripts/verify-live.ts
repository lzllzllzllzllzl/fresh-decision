import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import type { ChatResult, DailyPlan, Snapshot, ActionRecord } from '../src/lib/types';

const url = process.argv[2];
if(!url?.startsWith('https://') && !/^http:\/\/127\.0\.0\.1:\d+$/.test(url??''))throw new Error('请提供 https 线上地址或本地验证地址');
const sessionId = randomUUID();
const context = { sessionId, scenario:'base', strategy:'balanced', budget:2000 };
async function call<T>(path:string,data?:unknown,method='POST'):Promise<T>{
  const res=await fetch(`${url}${path}`,data ? {method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(115000)}:{signal:AbortSignal.timeout(20000)});
  assert.ok(res.ok,`HTTP ${res.status} ${path}`);
  return res.json() as Promise<T>;
}
const result: {name:string;passed:boolean;data:unknown}[]=[];
const base=await call<{snapshot:Snapshot;plans:DailyPlan[]}>('/api/snapshot');
assert.equal(base.snapshot.source,'neon');assert.equal(base.snapshot.sales.length,126);
const p=base.plans.find(p=>p.strategy==='balanced')!;
const summary=await call<ChatResult & {plan?:DailyPlan;dashboard?:{headline:string;reason:string;watch:string}}>('/api/chat',{
  ...context,summary:true,messages:[{role:'user',content:'根据今天的数据，生成经营看板摘要；说明今日批次定价与次日补货如何联动。'}],
});
assert.equal(summary.status,'ok');
assert.equal(summary.model,'deepseek-flash');
assert.ok(summary.traces.some(t=>t.name==='compare_daily_plans'&&t.ok));
assert.ok(summary.dashboard?.headline && summary.dashboard.reason && summary.dashboard.watch,'每日摘要应返回三个可显示字段');
assert.equal(summary.plan?.estimatedTodayRevenue,p.estimatedTodayRevenue);
assert.equal(summary.plan?.purchaseAmount,p.purchaseAmount);
result.push({name:'DeepSeek 每日看板摘要',passed:true,data:summary});
for (const row of p.restock) {
  const carry = p.pricing.filter(item=>item.productId===row.productId && item.daysLeft>=1).reduce((sum,item)=>sum+item.remaining,0);
  assert.equal(row.usableCarryover,carry);
}
result.push({name:'T5 跨天库存口径',passed:true,data:{source:base.snapshot.source,batches:base.snapshot.batches.length,expiryRows:p.pricing.filter(p=>p.daysLeft===0),restock:p.restock}});
for(const c of [
  {name:'T1 诉求模糊',scenario:'base',text:'最近不太好，你帮我看看。'},
  {name:'T2 数据不足',scenario:'data-short',text:'蓝莓明天进多少？请说明历史样本和不确定性。'},
  {name:'T3 工具失败',scenario:'tool-error',text:'请查蓝莓库存，告诉我今天卖多少钱、明天进多少。'},
  {name:'T4 新信息改变决策',scenario:'new-order',text:'明天新加35盒蓝莓团购，要求新鲜批次。今天怎么卖，明天进多少？'},
]){
  const r=await call<ChatResult & {plan?:DailyPlan}>('/api/chat',{...context,scenario:c.scenario,messages:[{role:'user',content:c.text}]});
  assert.ok(!r.content.includes('AI 暂时未完成'),'真实模型应完成回答');
  if(c.scenario==='base')assert.match(r.content,/？|\?|哪|具体/);
  if(c.scenario==='data-short')assert.match(r.content,/不足|样本|3|三|少|有限/);
  if(c.scenario==='tool-error'){assert.ok(r.traces.some(t=>!t.ok));assert.match(r.content,/超时|失败|缺失|缺少|未能|无法/);}
  if(c.scenario==='new-order'){
    assert.ok(r.plan);assert.ok(r.plan.restock.find(r=>r.productId==='blueberry')!.suggestedQuantity>p.restock.find(r=>r.productId==='blueberry')!.suggestedQuantity);
    const revenue=r.content.match(/平衡经营.{0,20}?收入[^\d]{0,8}(\d+(?:\.\d+)?)/);
    if(revenue)assert.ok(Math.abs(Number(revenue[1])-r.plan.estimatedTodayRevenue)<1,'当前方案收入不能引用其他方案');
  }
  result.push({name:c.name,passed:true,data:r});console.log(c.name,'通过',r.traces.map(t=>`${t.name}:${t.ok}`).join(','));
}
const action=await call<{id:string;records:ActionRecord[]}>('/api/actions',context);
assert.ok(action.records.some(r=>r.id===action.id));
const feedback=await call<{records:ActionRecord[]}>('/api/actions',{id:action.id,sessionId,actuals:{revenue:2100,waste:5,note:'验证记录：旧批按建议价销售，新批未改价；实际按保存方案补货。下午下雨客流减少。'}},'PATCH');
assert.equal(feedback.records.find(r=>r.id===action.id)?.actuals?.waste,5);
result.push({name:'持久化采用与实际动作回填',passed:true,data:{id:action.id,sessionId}});
await mkdir('docs/verification',{recursive:true});
const output=url.startsWith('https://')?'docs/verification/live-results.json':'docs/verification/local-service-results.json';
await writeFile(output,JSON.stringify({url,checkedAt:new Date().toISOString(),results:result},null,2));
console.log(`全部服务验证通过；记录已保存 ${output}`);
