import { z } from 'zod';

const amount=z.number().finite().min(0).max(10000000).nullable();
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v=>{
  const parsed=new Date(`${v}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10)===v;
},'日期不合法');
export const receiptSchema=z.object({
  scope:z.enum(['receipt','day-summary']),
  saleDate:date.nullable(),
  receiptNumber:z.string().max(100).nullable(),
  merchant:z.string().max(100).nullable(),
  totalAmount:amount,
  items:z.array(z.object({
    name:z.string().min(1).max(100),
    productId:z.enum(['blueberry','cherry','tomato']).nullable(),
    quantity:amount,
    unit:z.string().max(20).nullable(),
    unitPrice:amount,
    amount,
  })).max(100),
  rawText:z.string().max(20000),
  warnings:z.array(z.string().max(300)).max(30),
});
export type ReceiptDocument=z.infer<typeof receiptSchema>;
export interface SalesImport {
  id:string; sessionId:string; filename:string; source:'image'|'text';
  document:ReceiptDocument; createdAt:string;
}
export function receiptIssues(document:ReceiptDocument):string[] {
  const issues:string[]=[];
  if(!document.saleDate)issues.push('请补充销售日期');
  if(document.totalAmount===null)issues.push('请补充实际销售总额');
  const complete=document.items.length>0 && document.items.every(i=>i.amount!==null);
  if(complete && document.totalAmount!==null) {
    const cents=document.items.reduce((sum,i)=>sum+Math.round(i.amount!*100),0);
    if(Math.abs(cents-Math.round(document.totalAmount*100))>1)issues.push('明细金额合计与总额不一致，请核对折扣、退款或遗漏商品');
  }
  for(const item of document.items) {
    if(item.productId && item.unit!=='盒')issues.push(`${item.name}：当前店内规格以盒计，请核对单位或暂不关联商品`);
    if(item.quantity!==null && item.unitPrice!==null && item.amount!==null &&
      Math.abs(Math.round(item.quantity*item.unitPrice*100)-Math.round(item.amount*100))>1)
      issues.push(`${item.name}：数量 × 单价与金额不一致，请核对折扣`);
  }
  return issues;
}
export function summarizeImports(records:SalesImport[],saleDate:string) {
  const today=records.filter(r=>r.document.saleDate===saleDate);
  const summary=today.find(r=>r.document.scope==='day-summary');
  const receipts=today.filter(r=>r.document.scope==='receipt');
  const cents=receipts.reduce((s,r)=>s+Math.round((r.document.totalAmount??0)*100),0);
  return {
    saleDate,amount:summary?.document.totalAmount ?? (receipts.length?cents/100:null),
    source:summary?'day-summary':receipts.length?'receipts':'none',
    receiptCount:receipts.length,
    note:summary?'采用最新的全天汇总；售货单金额不再重复累加':'已录入售货单合计，可能未覆盖全天销售',
  };
}
