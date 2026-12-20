import assert from 'node:assert/strict';
import test from 'node:test';
import {
  expectedWrites, importStatusLabels, importStatusOf, ledgerOf, receiptIssues, receiptSchema, sameDocument, salesBannerNote,
  saveNotice, summarizeImports, writeEffect, type ReceiptDocument, type SalesImport,
} from '../src/lib/receipts';
const document:ReceiptDocument={scope:'receipt',saleDate:'2026-12-06',receiptNumber:'TEST-1',merchant:'测试店',totalAmount:39.8,
  items:[{name:'蓝莓125g',productId:'blueberry',quantity:2,unit:'盒',unitPrice:19.9,amount:39.8}],rawText:'测试销售单',warnings:[]};
const row=(d:ReceiptDocument,id:string):SalesImport=>({id,sessionId:'test',filename:'test',source:'image',document:d,createdAt:'2026-12-06T10:00:00Z'});
test('全天汇总覆盖售货单合计，最新汇总优先，不重复累加',()=>{
  const rows=[row({...document,scope:'day-summary',totalAmount:2100,items:[]},'3'),row(document,'2'),row({...document,scope:'day-summary',totalAmount:1800,items:[]},'1')];
  assert.equal(summarizeImports(rows,'2026-12-06').amount,2100);
  assert.equal(summarizeImports(rows,'2026-12-06').receiptCount,1);
});
test('单张售货单只统计同一天，金额以整数分累加',()=>{
  const rows=[row(document,'1'),row({...document,totalAmount:0.1,items:[]},'2'),row({...document,saleDate:'2026-12-05',totalAmount:3000,items:[]},'3')];
  assert.equal(summarizeImports(rows,'2026-12-06').amount,39.9);
  assert.equal(summarizeImports(rows,'2026-12-07').amount,null);
});
test('缺失字段与金额不符需要核对，不补造单品数量',()=>{
  assert.deepEqual(receiptIssues(document),[]);
  assert.equal(receiptIssues({...document,totalAmount:40}).length,1);
  assert.equal(receiptIssues({...document,saleDate:null,totalAmount:null}).length,2);
  assert.ok(receiptSchema.safeParse({...document,items:[]}).success);
  assert.ok(!receiptSchema.safeParse({...document,saleDate:'2026-02-30'}).success);
  assert.ok(!receiptSchema.safeParse({...document,totalAmount:-1}).success);
  assert.equal(receiptIssues({...document,items:[{...document.items[0],unit:'斤'}]}).length,1);
});
test('入账状态：旧记录没有 status 时按“已保存、未入账”处理，四个状态的叫法固定',()=>{
  assert.equal(importStatusOf(row(document,'1')),'saved');
  assert.equal(importStatusOf({...row(document,'1'),status:'written'}),'written');
  assert.deepEqual(importStatusLabels,{draft:'待核对草稿',saved:'已保存、未入账',written:'已写入实际流水',stale:'已撤销或需修正'});
});
test('入账情况按份数说明：全部写入才算已写入，已撤销和未入账的分开计',()=>{
  assert.deepEqual(ledgerOf([]),{ledger:'none',ledgerNote:''});
  const written={...row(document,'1'),status:'written' as const};
  assert.deepEqual(ledgerOf([written]),{ledger:'written',ledgerNote:'已写入实际流水'});
  const stale={...row({...document,scope:'day-summary',totalAmount:2100,items:[]},'2'),status:'stale' as const};
  assert.equal(ledgerOf([stale]).ledger,'stale');
  const mixed=ledgerOf([written,{...row(document,'3'),status:'saved' as const},stale]);
  assert.equal(mixed.ledger,'mixed');
  assert.equal(mixed.ledgerNote,'1 份已写入实际流水，1 份已撤销或需修正，1 份已保存、尚未入账');
});
test('首页提示：没写入的金额只是录入记录，写入了才说明对预测的影响',()=>{
  const summary:ReceiptDocument={...document,scope:'day-summary',totalAmount:2100,items:[]};
  const saved=summarizeImports([{...row(summary,'1'),status:'saved'}],'2026-12-06');
  assert.equal(saved.amount,2100);
  assert.equal(saved.ledger,'saved');
  assert.equal(salesBannerNote(saved),'1 份已保存、尚未入账，只是录入记录：预测和数据底表还没有用它，写入实际流水后才生效。');
  const undone=summarizeImports([{...row(summary,'1'),status:'stale'}],'2026-12-06');
  assert.match(salesBannerNote(undone),/^1 份已撤销或需修正，只是录入记录/);
  const written=summarizeImports([{...row(summary,'1'),status:'written'}],'2026-12-06');
  assert.equal(written.ledger,'written');
  assert.equal(salesBannerNote(written),'全天汇总已写入数据底表；当日总额用于复盘，不参与单品预测。');
  const receipts=summarizeImports([row(document,'1'),{...row({...document,totalAmount:10,items:[]},'2'),status:'written' as const}],'2026-12-06');
  assert.equal(receipts.ledger,'mixed');
  assert.match(salesBannerNote(receipts),/1 份已写入实际流水，1 份已保存、尚未入账/);
  assert.equal(summarizeImports([row(document,'1')],'2026-12-07').ledger,'none');
  assert.equal(summarizeImports([row(document,'1')],'2026-12-07').amount,null);
});
test('保存提示区分首次保存、重复保存和修改后保存，手动填写有自己的说法',()=>{
  const first=saveNotice({manual:false,outcome:'saved',written:false});
  assert.match(first,/^核对后的识别结果已保存，还没有写入实际流水/);
  assert.match(first,/保存只是录入记录，预测输入不变/);
  assert.match(saveNotice({manual:true,outcome:'saved',written:false}),/^手动填写的销售记录已保存/);
  assert.match(saveNotice({manual:false,outcome:'duplicate',written:false}),/和已保存的记录相同，没有重复保存，也没有重复计入/);
  assert.match(saveNotice({manual:false,outcome:'duplicate',written:true}),/和已写入实际流水的记录相同，没有重复保存，也没有重复写入/);
  assert.match(saveNotice({manual:false,outcome:'revised',written:false}),/^核对后的识别结果已更新保存，还没有写入实际流水/);
  assert.match(saveNotice({manual:false,outcome:'revised',written:true}),/实际流水里现在是修改前的数据，重新写入后才会更新/);
});
test('写入后的影响：当天流水明天才参与预测，之前的流水立即生效，总额不参与预测，不扣库存',()=>{
  const today=writeEffect({saleDate:'2026-12-20',storeDate:'2026-12-20',salesRows:2,dayTotal:true});
  assert.equal(today,'这是当天的销售：今天的预测不变，明天起单品预测才会用它。 当日总额只用于复盘和数据底表，不参与单品预测。 写入不会自动扣减批次库存。');
  assert.equal(writeEffect({saleDate:'2026-12-19',storeDate:'2026-12-20',salesRows:2,dayTotal:false}),'单品预测现在就会改用这 2 条营业日之前的实际流水。 写入不会自动扣减批次库存。');
  assert.match(writeEffect({saleDate:'2026-12-21',storeDate:'2026-12-20',salesRows:1,dayTotal:false}),/^这是营业日之后的数据，不影响当前预测。/);
  // 只有总额、没有可写明细时，不谎称预测会变
  assert.equal(writeEffect({saleDate:'2026-12-20',storeDate:'2026-12-20',salesRows:0,dayTotal:false}),'写入不会自动扣减批次库存。');
});
test('写入计划与入账判断用同一份规则：只有总额不生成流水，未关联的明细不算',()=>{
  assert.deepEqual(expectedWrites({...document,scope:'day-summary',items:[]}),{total:true,sales:0});
  assert.deepEqual(expectedWrites(document),{total:false,sales:1});
  assert.deepEqual(expectedWrites({...document,totalAmount:null}),{total:false,sales:1});
  assert.deepEqual(expectedWrites({...document,items:[{...document.items[0],productId:null,unit:'斤'}]}),{total:false,sales:0});
  assert.deepEqual(expectedWrites({...document,items:[document.items[0],{...document.items[0],name:'蓝莓第二盒'}]}),{total:false,sales:1});
});
test('内容比较不看键的顺序，但金额和明细顺序不同就算改过',()=>{
  assert.ok(sameDocument(document,JSON.parse(JSON.stringify(document))));
  assert.ok(sameDocument({a:1,b:[{x:1,y:2}]},{b:[{y:2,x:1}],a:1}));
  assert.ok(!sameDocument({...document,totalAmount:40},document));
  assert.ok(!sameDocument({...document,items:[document.items[0],document.items[0]]},document));
});
