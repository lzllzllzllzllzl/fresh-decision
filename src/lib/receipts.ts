import { z } from 'zod';
import { buildSalesRows } from './writeLogic.js';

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
/**
 * 销售录入的四种状态。草稿只在浏览器里；其余三种由服务端按实际流水、当日总额和写入记录判定。
 * saved：只是录入记录，预测输入不变；written：这份录入的内容全部在实际流水或当日总额里生效；
 * stale：写入过但已被撤销、被后来的写入覆盖，或录入在写入后又改过。
 */
export type ImportStatus='draft'|'saved'|'written'|'stale';
export const importStatusLabels:Record<ImportStatus,string>={
  draft:'待核对草稿',saved:'已保存、未入账',written:'已写入实际流水',stale:'已撤销或需修正',
};
export interface SalesImport {
  id:string; sessionId:string; filename:string; source:'image'|'text';
  document:ReceiptDocument; createdAt:string;
  /** 入账状态；旧服务端不返回时按“已保存、未入账”处理。 */
  status?:ImportStatus;
}
export const importStatusOf=(record:SalesImport):ImportStatus=>record.status??'saved';
/**
 * 这份录入会生成哪些写入：全天汇总写当日总额，关联了店内商品的明细写流水（与销售录入页的写入计划一致）。
 * sales 是会写入的商品数，用来判断这些流水是否都还在实际数据里。
 */
export function expectedWrites(document:ReceiptDocument) {
  return {
    total:document.scope==='day-summary'&&document.totalAmount!==null,
    sales:new Set(buildSalesRows(document,document.saleDate??'').rows.map(row=>row.productId)).size,
  };
}

/** 两份录入内容是否相同：按键排序后比较，数据库读回的 JSON 键序可能不同。 */
export function sameDocument(a:unknown,b:unknown):boolean {
  const canonical=(value:unknown):unknown=>{
    if(Array.isArray(value))return value.map(canonical);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value as Record<string,unknown>).sort(([x],[y])=>x.localeCompare(y)).map(([key,item])=>[key,canonical(item)]));
    return value;
  };
  return JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
}

/**
 * 保存后的提示：说清只是录入记录、是否影响预测，以及下一步。
 * written 表示这份记录此前写入过实际流水：改过之后生效的仍是修改前的数据。
 */
export function saveNotice(options:{manual:boolean;outcome:'saved'|'duplicate'|'revised';written:boolean}):string {
  const origin=options.manual?'手动填写的销售记录':'核对后的识别结果';
  const next=`${origin}已保存，还没有写入实际流水。保存只是录入记录，预测输入不变；下一步是预览并写入实际流水。`;
  if(options.outcome==='revised')return options.written
    ?`${origin}已更新保存。实际流水里现在是修改前的数据，重新写入后才会更新。`
    :next.replace('已保存，','已更新保存，');
  if(options.outcome==='duplicate')return options.written
    ?`${origin}和已写入实际流水的记录相同，没有重复保存，也没有重复写入。`
    :`${origin}和已保存的记录相同，没有重复保存，也没有重复计入。`;
  return next;
}

/**
 * 写入实际流水对预测的影响。单品预测只用营业日之前的数据，所以当天写入的当日流水要到明天才被用到；
 * 当日总额不参与单品预测。写入不会扣减批次库存。
 */
export function writeEffect(options:{saleDate:string;storeDate:string;salesRows:number;dayTotal:boolean}):string {
  const parts:string[]=[];
  if(options.salesRows>0) {
    parts.push(options.saleDate<options.storeDate
      ?`单品预测现在就会改用这 ${options.salesRows} 条营业日之前的实际流水。`
      :options.saleDate===options.storeDate
        ?'这是当天的销售：今天的预测不变，明天起单品预测才会用它。'
        :'这是营业日之后的数据，不影响当前预测。');
  }
  if(options.dayTotal)parts.push('当日总额只用于复盘和数据底表，不参与单品预测。');
  parts.push('写入不会自动扣减批次库存。');
  return parts.join(' ');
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
export type LedgerState='none'|'written'|'mixed'|'stale'|'saved';
/**
 * 一组录入记录的入账情况。全部已写入才算 written；其余按份数说明，不用“部分已写入”掩盖还没写入的记录。
 */
export function ledgerOf(records:SalesImport[]):{ledger:LedgerState;ledgerNote:string} {
  if(!records.length)return {ledger:'none',ledgerNote:''};
  const count=(status:ImportStatus)=>records.filter(r=>importStatusOf(r)===status).length;
  const written=count('written');
  if(written===records.length)return {ledger:'written',ledgerNote:'已写入实际流水'};
  const parts:string[]=[];
  if(written)parts.push(`${written} 份已写入实际流水`);
  const stale=count('stale');
  if(stale)parts.push(`${stale} 份已撤销或需修正`);
  const saved=count('saved');
  if(saved)parts.push(`${saved} 份已保存、尚未入账`);
  return {ledger:written?'mixed':stale?'stale':'saved',ledgerNote:parts.join('，')};
}
export function summarizeImports(records:SalesImport[],saleDate:string) {
  const today=records.filter(r=>r.document.saleDate===saleDate);
  const summary=today.find(r=>r.document.scope==='day-summary');
  const receipts=today.filter(r=>r.document.scope==='receipt');
  const cents=receipts.reduce((s,r)=>s+Math.round((r.document.totalAmount??0)*100),0);
  // 金额采用的那几份记录各自处于什么入账状态
  const {ledger,ledgerNote}=ledgerOf(summary?[summary]:receipts);
  return {
    saleDate,amount:summary?.document.totalAmount ?? (receipts.length?cents/100:null),
    source:summary?'day-summary':receipts.length?'receipts':'none',
    receiptCount:receipts.length,ledger,ledgerNote,
    note:summary?'采用最新的全天汇总；售货单金额不再重复累加':'已录入售货单合计，可能未覆盖全天销售',
  };
}
export type SalesSummary=ReturnType<typeof summarizeImports>;
/** 首页销售录入卡的说明：金额来自录入记录，是否已进入实际数据以入账状态为准。 */
export function salesBannerNote(summary:SalesSummary):string {
  if(summary.source==='none')return '上传售货单，AI 识别后核对保存，再预览并写入实际流水；也可以直接手动填写销售额。';
  if(summary.ledger==='written')
    return summary.source==='day-summary'
      ?'全天汇总已写入数据底表；当日总额用于复盘，不参与单品预测。'
      :'售货单明细已写入实际流水；当天的流水明天起才参与单品预测。';
  return `${summary.ledgerNote}，只是录入记录：预测和数据底表还没有用它，写入实际流水后才生效。`;
}
