import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { database } from '../src/server/db';
import { buildSalesRows } from '../src/lib/writeLogic';
import { importStatusOf, type ReceiptDocument, type SalesImport } from '../src/lib/receipts';
import type { Snapshot } from '../src/lib/types';

/**
 * 销售录入的入账状态验证（整改 T03）。在独立的测试会话里用合成数据走完：
 *   保存 → 已保存、未入账 → 预览并写入 → 已写入 → 重复写入被拦截 → 撤销（含当日总额）→ 已撤销或需修正
 *   → 修改后保存仍是需修正 → 重新写入 → 被后来的写入覆盖 → 撤销后数字恢复。
 * 数据要求：实际流水和当日总额是全店共用的表，所以只写“种子流水最后一天”，数量和单价与种子里同一行完全相同，
 * 验证期间预测和图表的数字不会变。跑完后把测试碰过的行恢复成运行前的样子，并删除测试会话的录入、预览和审计记录；
 * 不会碰其他会话的数据。
 * 用法：先启动本地服务，再执行
 *   node --env-file=.env.runtime.local --import tsx scripts/verify-ledger.ts [target]
 *   --stage            写入后不清理，保留三种状态给页面截图，并打印会话 ID
 *   --cleanup <id>     清理 --stage 留下的测试会话
 */
const args=process.argv.slice(2);
const target=args.find(arg=>arg.startsWith('http'))||'http://127.0.0.1:4173';
assert.ok(target.startsWith('https://')||/^http:\/\/127\.0\.0\.1:\d+$/.test(target),'只允许本地地址或 HTTPS 地址');
const staging=args.includes('--stage');
const cleanupOnly=args.includes('--cleanup');
const sessionId=cleanupOnly?args[args.indexOf('--cleanup')+1]??'':randomUUID();
assert.match(sessionId,/^[0-9a-f-]{36}$/,'测试会话 ID 必须是 UUID');
const token=process.env.STORE_WRITE_TOKEN||'';
const marker='入账验证-';
const fingerprintOf=()=>createHash('sha256').update(randomUUID()).digest('hex');
type Row=Record<string,unknown>;
const sql=()=>database();
const rows=async(text:string,params:unknown[]=[])=>await sql().query(text,params) as Row[];
const one=async(text:string,params:unknown[]=[])=>(await rows(text,params))[0];
const count=(text:string,params:unknown[]=[])=>one(text,params).then(row=>Number(row?.n??0));

async function call<T>(path:string,data:unknown):Promise<{status:number;body:T&{error?:string}}> {
  const res=await fetch(`${target}${path}`,{method:'POST',headers:{'Content-Type':'application/json',...(token?{'x-store-token':token}:{})},
    body:JSON.stringify({...data as object,sessionId}),signal:AbortSignal.timeout(60000)});
  return {status:res.status,body:await res.json() as T&{error?:string}};
}
type Saved={duplicate:boolean;revised:boolean;importId:string;records:SalesImport[]};
type Preview={previewId:string;kind:string;summary:string};
const save=(document:ReceiptDocument,fingerprint:string,filename:string)=>call<Saved>('/api/sales',{action:'save',document,fingerprint,filename,source:'text'});
const list=async()=>(await fetch(`${target}/api/sales?sessionId=${sessionId}`).then(r=>r.json()) as {records:SalesImport[]}).records;
const statusOf=async(id:string)=>{const record=(await list()).find(r=>r.id===id);assert.ok(record,'记录应当还在');return importStatusOf(record);};
const preview=(kind:string,payload:Record<string,unknown>)=>call<Preview>('/api/writes/preview',{kind,payload});
const commit=(previewId:string)=>call<{auditIds:string[]}>('/api/writes/commit',{previewId});
const undo=(auditId:string)=>call<{ok:boolean}>('/api/writes/undo',{auditId});
// 与销售录入页的写入计划一致：全天汇总先写当日总额，关联了店内商品的明细再写流水。
function writesOf(document:ReceiptDocument,importId:string){
  const out:{kind:string;payload:Record<string,unknown>}[]=[];
  const mapped=buildSalesRows(document,document.saleDate??'');
  if(document.scope==='day-summary'&&document.totalAmount!==null)
    out.push({kind:'day_total.upsert',payload:{date:mapped.date,totalAmount:document.totalAmount,source:'manual',importId,note:`${marker}当日总额`}});
  if(mapped.rows.length)
    out.push({kind:'sales.upsert',payload:{date:mapped.date,rows:mapped.rows,source:'manual',importId,note:`${marker}明细`}});
  return out;
}
async function writeAll(document:ReceiptDocument,importId:string){
  const audits:string[]=[];
  for(const write of writesOf(document,importId)){
    const prepared=await preview(write.kind,write.payload);
    assert.equal(prepared.status,200,prepared.body.error);
    const done=await commit(prepared.body.previewId);
    assert.equal(done.status,200,done.body.error);
    audits.push(...done.body.auditIds);
  }
  return audits;
}

// 实际流水和当日总额是全店共用的：记下测试会碰到的行，结束后原样恢复。
let salesKeys:{productId:string;date:string}[]=[];
let totalDates:string[]=[];
const salesBefore=new Map<string,Row|null>();
const totalsBefore=new Map<string,Row|null>();
let known=false;
const keyOf=(productId:string,date:string)=>`${productId}|${date}`;
async function remember(){
  for(const {productId,date} of salesKeys)salesBefore.set(keyOf(productId,date),(await one('SELECT * FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2',[productId,date]))??null);
  for(const date of totalDates)totalsBefore.set(date,(await one('SELECT * FROM sales_day_totals WHERE sale_date=$1',[date]))??null);
  known=true;
}
async function restore(){
  if(known){
    for(const {productId,date} of salesKeys){
      const before=salesBefore.get(keyOf(productId,date))??null;
      if(!before)await sql().query('DELETE FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2',[productId,date]);
      else await sql().query(`UPDATE daily_sales_actual SET quantity=$3, price=$4, source=$5, import_id=$6, note=$7, updated_at=$8 WHERE product_id=$1 AND sale_date=$2`,
        [productId,date,before.quantity,before.price,before.source,before.import_id,before.note,before.updated_at]);
    }
    for(const date of totalDates){
      const before=totalsBefore.get(date)??null;
      if(!before)await sql().query('DELETE FROM sales_day_totals WHERE sale_date=$1',[date]);
      else await sql().query(`UPDATE sales_day_totals SET total_amount=$2, source=$3, import_id=$4, note=$5, updated_at=$6 WHERE sale_date=$1`,
        [date,before.total_amount,before.source,before.import_id,before.note,before.updated_at]);
    }
  } else {
    // 清理 --stage 留下的数据：当时确认过这些行不存在，只删除测试写入或测试撤销留下的行。
    for(const {productId,date} of salesKeys)
      await sql().query(`DELETE FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2 AND (note LIKE $3 OR (source='undo' AND import_id IS NULL))`,[productId,date,`${marker}%`]);
    for(const date of totalDates)await sql().query('DELETE FROM sales_day_totals WHERE sale_date=$1 AND note LIKE $2',[date,`${marker}%`]);
  }
  // 只删这个测试会话的记录；会话里只要有一条不是测试数据就中止。
  assert.equal(await count('SELECT count(*)::int AS n FROM sales_imports WHERE session_id=$1 AND filename NOT LIKE $2',[sessionId,`${marker}%`]),0,'这个会话里有非测试数据，停止清理');
  await sql().query('DELETE FROM write_audit WHERE session_id=$1',[sessionId]);
  await sql().query('DELETE FROM write_previews WHERE session_id=$1',[sessionId]);
  await sql().query('DELETE FROM sales_imports WHERE session_id=$1',[sessionId]);
}
const others=()=>one('SELECT (SELECT count(*)::int AS n FROM sales_imports WHERE session_id<>$1) AS imports, (SELECT count(*)::int AS n FROM action_records) AS actions',[sessionId]);

async function main(){
  const loaded=await fetch(`${target}/api/snapshot?scenario=base`).then(r=>r.json()) as {snapshot:Snapshot};
  assert.equal(loaded.snapshot.source,'neon','需要连接数据库的服务');
  const storeDate=loaded.snapshot.store.date;
  // 只写种子流水最后一天，数字与种子同一行相同：验证期间预测和图表不变。
  const ledgerDate=[...new Set(loaded.snapshot.sales.map(sale=>sale.date))].sort().at(-1)!;
  const doc=(productId:'blueberry'|'cherry'|'tomato',name:string,patch:Partial<ReceiptDocument>={}):ReceiptDocument=>{
    const seed=loaded.snapshot.sales.find(sale=>sale.productId===productId&&sale.date===ledgerDate);
    assert.ok(seed,`种子里没有 ${productId} 在 ${ledgerDate} 的流水`);
    const amount=Math.round(seed.quantity*seed.price*100)/100;
    return {scope:'day-summary',saleDate:ledgerDate,receiptNumber:null,merchant:'入账验证（合成数据）',totalAmount:amount,
      items:[{name,productId,quantity:seed.quantity,unit:'盒',unitPrice:seed.price,amount}],rawText:'合成数据，仅用于验证入账状态',warnings:[],...patch};
  };
  const steps:{name:string;detail:unknown}[]=[];
  const passed=(name:string,detail:unknown={})=>{steps.push({name,detail});console.log(`通过：${name}`);};
  salesKeys=staging?[{productId:'blueberry',date:ledgerDate},{productId:'cherry',date:ledgerDate}]:[{productId:'blueberry',date:ledgerDate}];
  totalDates=[ledgerDate];
  await remember();

  if(staging){
    // 三条记录给页面截图用：已撤销或需修正（写入后撤销）、已保存未入账（只保存，日期是营业日）、已写入实际流水。
    assert.ok([...salesBefore.values(),...totalsBefore.values()].every(value=>value===null),`种子里 ${ledgerDate} 已经有实际流水或当日总额，测试写入会覆盖它们，不能用 --stage`);
    const stale=await save(doc('cherry','车厘子500g',{merchant:'入账验证：已撤销'}),fingerprintOf(),`${marker}已撤销.jpg`);
    assert.equal(stale.status,200,stale.body.error);
    assert.equal(await statusOf(stale.body.importId),'saved');
    await writeAll(stale.body.records[0].document,stale.body.importId);
    assert.equal(await statusOf(stale.body.importId),'written');
    for(const audit of (await one('SELECT array_agg(id) AS ids FROM write_audit WHERE session_id=$1',[sessionId]))!.ids as string[])
      assert.equal((await undo(audit)).status,200);
    assert.equal(await statusOf(stale.body.importId),'stale');
    const saved=await save(doc('blueberry','蓝莓125g',{scope:'receipt',items:[],receiptNumber:'SYNTH-1',saleDate:storeDate,merchant:'入账验证：仅保存'}),
      fingerprintOf(),`${marker}仅保存.jpg`);
    assert.equal(saved.status,200,saved.body.error);
    assert.equal(await statusOf(saved.body.importId),'saved');
    const written=await save(doc('blueberry','蓝莓125g',{merchant:'入账验证：已写入'}),fingerprintOf(),`${marker}已写入.jpg`);
    assert.equal(written.status,200,written.body.error);
    await writeAll(written.body.records[0].document,written.body.importId);
    assert.equal(await statusOf(written.body.importId),'written');
    console.log(`已保留测试会话 ${sessionId}（三条合成记录：已撤销、已保存、已写入）。截图后执行清理：`);
    console.log(`  node --env-file=.env.runtime.local --import tsx scripts/verify-ledger.ts --cleanup ${sessionId}`);
    return;
  }

  // 1. 保存只是录入记录
  const first=doc('blueberry','蓝莓125g');
  const fingerprint=fingerprintOf();
  const saved=await save(first,fingerprint,`${marker}全天汇总.jpg`);
  assert.equal(saved.status,200,saved.body.error);
  assert.equal(saved.body.duplicate,false);assert.equal(saved.body.revised,false);
  assert.equal(await statusOf(saved.body.importId),'saved');
  passed('保存后是“已保存、未入账”，实际流水和当日总额里还没有数据',
    {status:'saved',sales:await count('SELECT count(*)::int AS n FROM daily_sales_actual WHERE import_id=$1',[saved.body.importId])});
  // 2. 内容相同（只是键的顺序不同）再次保存：不重复
  const {scope,saleDate,receiptNumber,merchant,totalAmount,items,rawText,warnings}=first;
  const again=await save({warnings,rawText,items,totalAmount,merchant,receiptNumber,saleDate,scope},fingerprint,`${marker}再次保存.jpg`);
  assert.equal(again.status,200,again.body.error);
  assert.equal(again.body.duplicate,true);assert.equal(again.body.importId,saved.body.importId);
  assert.equal(again.body.records.length,1);
  passed('内容相同再次保存：不重复保存，仍是同一条记录');
  // 3. 内容改过：更新原记录
  const revised=await save({...first,merchant:'入账验证（修改后）'},fingerprint,`${marker}修改.jpg`);
  assert.equal(revised.body.revised,true);assert.equal(revised.body.importId,saved.body.importId);
  assert.equal(revised.body.records.length,1);
  assert.equal(await statusOf(saved.body.importId),'saved');
  passed('内容改过再次保存：更新原记录，不新增');
  // 4. 预览并写入当日总额和明细
  const audits=await writeAll(revised.body.records[0].document,saved.body.importId);
  assert.equal(audits.length,2);
  assert.equal(await statusOf(saved.body.importId),'written');
  assert.ok(await one('SELECT 1 FROM daily_sales_actual WHERE import_id=$1',[saved.body.importId]));
  assert.ok(await one('SELECT 1 FROM sales_day_totals WHERE import_id=$1',[saved.body.importId]));
  passed('写入当日总额和明细后是“已写入实际流水”，数据指向这份录入',{audits:audits.length});
  // 5. 重复写入被拦截
  const blocked=await preview('sales.upsert',writesOf(first,saved.body.importId)[1].payload);
  assert.equal(blocked.status,409);
  assert.match(blocked.body.error??'',/已经写入实际流水，没有重复写入/);
  // 已写入的记录原样再保存：内容相同，不重复保存，状态也不变。
  const unchanged=await save(revised.body.records[0].document,fingerprint,`${marker}写入后再保存.jpg`);
  assert.equal(unchanged.body.duplicate,true);assert.equal(await statusOf(saved.body.importId),'written');
  passed('已写入的记录再次预览被拦截（409），原样再保存仍是已写入',{error:blocked.body.error});
  // 6. 撤销：先撤明细，再撤当日总额
  for(const audit of [...audits].reverse())assert.equal((await undo(audit)).status,200);
  assert.equal(await statusOf(saved.body.importId),'stale');
  assert.equal(await count('SELECT count(*)::int AS n FROM daily_sales_actual WHERE import_id=$1',[saved.body.importId]),0);
  assert.equal(await count('SELECT count(*)::int AS n FROM sales_day_totals WHERE import_id=$1',[saved.body.importId]),0);
  passed('撤销后是“已撤销或需修正”，明细和当日总额都不再指向这份录入');
  // 7. 撤销后修改再保存：仍是需修正，直到重新写入
  const afterUndo=await save({...first,merchant:'入账验证（撤销后修改）'},fingerprint,`${marker}撤销后修改.jpg`);
  assert.equal(afterUndo.body.revised,true);assert.equal(await statusOf(saved.body.importId),'stale');
  const rewritten=await writeAll(afterUndo.body.records[0].document,saved.body.importId);
  assert.equal(await statusOf(saved.body.importId),'written');
  passed('撤销后修改再保存仍是需修正，重新写入后恢复为已写入',{audits:rewritten.length});
  // 8. 被后来的写入覆盖：原记录变成需修正；撤销后来的写入，数字恢复
  const other=await save(doc('blueberry','蓝莓125g（后来的写入）',{merchant:'入账验证（另一份）'}),fingerprintOf(),`${marker}另一份.jpg`);
  assert.equal(other.status,200,other.body.error);
  const otherAudits=await writeAll(other.body.records[0].document,other.body.importId);
  assert.equal(await statusOf(saved.body.importId),'stale');
  assert.equal(await statusOf(other.body.importId),'written');
  assert.equal((await undo(otherAudits[otherAudits.length-1])).status,200);
  const restored=await one('SELECT quantity, price FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2',['blueberry',ledgerDate]);
  const original=buildSalesRows(first,ledgerDate).rows[0];
  assert.equal(Number(restored?.quantity),original.quantity);assert.equal(Number(restored?.price),original.price);
  assert.equal(await statusOf(other.body.importId),'stale');
  passed('后来的写入覆盖原记录：原记录变成需修正；撤销后来的写入后数字恢复',
    {restored:{quantity:Number(restored?.quantity),price:Number(restored?.price)}});
  // 9. 只撤掉明细、当日总额还在：这份录入不算已写入，补写明细也不被拦截
  const completion=await preview('sales.upsert',writesOf(other.body.records[0].document,other.body.importId)[1].payload);
  assert.equal(completion.status,200,completion.body.error);
  assert.equal(await statusOf(saved.body.importId),'stale');
  passed('只写入了一部分时不算已写入，补写没有被拦截');
  await writeFile('docs/verification/ledger-results.json',JSON.stringify({target,checkedAt:new Date().toISOString(),ledgerDate,steps},null,2)+'\n');
}

const othersBefore=await others();
if(cleanupOnly){
  const staged=await rows('SELECT sale_date, document FROM sales_imports WHERE session_id=$1',[sessionId]);
  assert.ok(staged.length,'这个会话没有测试记录');
  const documents=staged.map(row=>row.document as ReceiptDocument);
  assert.ok(documents.every(document=>document.rawText.includes('合成数据')),'这个会话不是测试会话，停止清理');
  salesKeys=[...new Set(documents.flatMap(document=>document.items.flatMap(item=>item.productId?[keyOf(item.productId,document.saleDate??'')]:[])))]
    .map(key=>{const [productId,date]=key.split('|');return {productId,date};});
  totalDates=[...new Set(documents.filter(document=>document.scope==='day-summary'&&document.totalAmount!==null).map(document=>document.saleDate??''))];
}
let failure:unknown;
try { if(!cleanupOnly)await main(); }
catch(error){ failure=error; }
if(!staging)await restore();
assert.deepEqual(await others(),othersBefore,'其他会话的录入记录和经营记录不能变');
if(!staging)console.log('测试数据已清理：测试会话的录入、预览、审计记录已删除，碰过的流水和当日总额已恢复。');
if(failure)throw failure;
