import assert from 'node:assert/strict';
import test from 'node:test';
import { receiptIssues, receiptSchema, summarizeImports, type ReceiptDocument, type SalesImport } from '../src/lib/receipts';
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
