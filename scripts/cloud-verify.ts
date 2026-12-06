import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import type { ChatResult, DailyPlan } from '../src/lib/types.js';
const target=process.env.VERIFY_DEPLOYMENT_URL;
function compact(data:unknown){
  if(typeof data!=='object'||!data||!('traces' in data)||!Array.isArray(data.traces))return data;
  const chat=data as ChatResult & {plan?:DailyPlan};
  return {...chat,traces:chat.traces.map(t=>({name:t.name,arguments:t.arguments,ok:t.ok})),plan:chat.plan?{
    strategy:chat.plan.strategy,demandLevel:chat.plan.demandLevel,purchaseAmount:chat.plan.purchaseAmount,
    estimatedTodayRevenue:chat.plan.estimatedTodayRevenue,estimatedTodayGrossProfit:chat.plan.estimatedTodayGrossProfit,
    pricing:chat.plan.pricing.map(p=>({batchId:p.batchId,price:p.suggestedPrice,estimatedSold:p.estimatedSold,remaining:p.remaining})),
    restock:chat.plan.restock.map(p=>({productId:p.productId,quantity:p.suggestedQuantity,confirmedOrders:p.confirmedOrders})),
  }:undefined};
}
if(target){
  execFileSync(process.execPath,['--import','tsx','scripts/verify-live.ts',target],{stdio:'inherit'});
  const data=JSON.parse(await readFile('docs/verification/live-results.json','utf8'));
  console.log(`FRESH_VERIFY_META:${JSON.stringify({url:data.url,checkedAt:data.checkedAt})}`);
  for(const result of data.results)console.log(`FRESH_VERIFY_ROW:${JSON.stringify({...result,data:compact(result.data)})}`);
  execFileSync(process.execPath,['--import','tsx','scripts/verify-revision.ts',target],{stdio:'inherit'});
  const revision=JSON.parse(await readFile('docs/verification/revision-results.json','utf8'));
  console.log(`FRESH_REVISION_REVIEW:${JSON.stringify(compact(revision.review))}`);
  console.log(`FRESH_REVISION_LOW:${JSON.stringify(compact(revision.low))}`);
}
if(process.env.VERIFY_SALES_URL) {
  execFileSync(process.execPath,['--import','tsx','scripts/verify-sales.ts',process.env.VERIFY_SALES_URL],{stdio:'inherit'});
}
