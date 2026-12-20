import { useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, CircleAlert, Database, FileImage, FileText, LoaderCircle, PencilLine, Plus, RefreshCw, ScanLine, Trash2, Undo2, Upload, X } from 'lucide-react';
import { importStatusLabels, importStatusOf, receiptIssues, sameDocument, saveNotice, summarizeImports, writeEffect, type ImportStatus, type ReceiptDocument, type SalesImport } from './lib/receipts';
import { buildSalesRows, formatDiffValue } from './lib/writeLogic';
import { recordsView, type LoadState } from './lib/recordScope';
import type { WriteKind, WritePreview } from './lib/writeTypes';
import { writeCommit, writePreview, writeUndo } from './lib/writeClient';

const money=(n:number)=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const API_BASE=(import.meta.env.VITE_API_BASE||'').replace(/\/$/,'');
const productNames:Record<string,string>={blueberry:'蓝莓',cherry:'车厘子',tomato:'小番茄'};
async function request<T>(body:unknown):Promise<T>{
  const res=await fetch(`${API_BASE}/api/sales`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const text=await res.text();
  let data:{error?:string}|null=null;
  try{ data=text?JSON.parse(text):null; }catch{ /* 平台纯文本错误页 */ }
  if(!res.ok)throw new Error(data?.error||`销售服务暂时不可用（HTTP ${res.status}）`);
  return data as T;
}
async function prepareImage(file:File):Promise<string>{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('请上传 JPG、PNG 或 WebP 图片');
  if(file.size>12*1024*1024)throw new Error('原图超过 12 MB，请先裁剪或压缩');
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  const context=canvas.getContext('2d');
  if(!context){bitmap.close();throw new Error('浏览器无法读取图片');}
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  const data=canvas.toDataURL('image/jpeg',0.87);
  if(data.length>3500000)throw new Error('图片压缩后仍过大，请裁剪单据区域后重试');
  return data;
}
const blankItem=()=>({name:'',productId:null,quantity:null,unit:'盒',unitPrice:null,amount:null});
const blankDocument=(date:string):ReceiptDocument=>({
  scope:'day-summary',saleDate:date,receiptNumber:null,merchant:null,totalAmount:null,items:[],rawText:'手动录入销售记录',warnings:[],
});

export default function SalesWorkspace({sessionId,date,records,loadState,storeCount,onSaved,onReload,onReview,onWrote,onNeedToken}:{
  sessionId:string;date:string;records:SalesImport[];loadState:LoadState;storeCount?:number;onSaved:(records:SalesImport[])=>void;onReload?:()=>void;onReview:()=>void;
  onWrote?:()=>void;onNeedToken?:()=>void;
}){
  const [mode,setMode]=useState<'image'|'text'>('image');
  const [image,setImage]=useState('');
  const [filename,setFilename]=useState('');
  const [text,setText]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [document,setDocument]=useState<ReceiptDocument|null>(null);
  const [fingerprint,setFingerprint]=useState('');
  const [source,setSource]=useState<'image'|'text'>('image');
  const [manualEntry,setManualEntry]=useState(false);
  const [notice,setNotice]=useState('');
  const [noticeTone,setNoticeTone]=useState<'ok'|'warn'>('ok');
  const [dragging,setDragging]=useState(false);
  // 入账状态：草稿只在浏览器里；保存后才能写入；已写入的记录不重复写入。
  const [stage,setStage]=useState<ImportStatus>('draft');
  // 正在编辑的记录此前是否写入过实际流水，决定“修改后重新保存”的提示怎么说。
  const [wasWritten,setWasWritten]=useState(false);
  const [previews,setPreviews]=useState<WritePreview[]>([]);
  const [writeError,setWriteError]=useState('');
  const [writeBusy,setWriteBusy]=useState(false);
  const [auditIds,setAuditIds]=useState<string[]>([]);
  // 最近一次写入：记录列表里也能撤销，不依赖成功提示条。
  const [lastWrite,setLastWrite]=useState<{importId:string;auditIds:string[]}|null>(null);
  const [importId,setImportId]=useState<string|null>(null);
  const input=useRef<HTMLInputElement>(null);
  const total=summarizeImports(records,date);
  // 录入记录没读到时，概览里的金额不代表“没有”；读取失败和还没有记录分开显示。
  const view=recordsView(loadState,records.length,storeCount);
  // 还没读到记录（读取中或读取失败）时，概览里的数字不代表“没有”。
  const unread=view.kind==='loading'||view.kind==='failed';
  const issues=document?receiptIssues(document):[];
  const [year,month,day]=date.split('-');
  // 保存之后把核对过的单据整理成写入计划：全天汇总先写当日总额，关联了店内商品的明细再写流水。
  const plan=useMemo(()=>{
    if(!document)return null;
    const mapped=buildSalesRows(document,date);
    const writes:{kind:WriteKind;payload:Record<string,unknown>}[]=[];
    const origin=manualEntry?'manual':'receipt';
    const note=(filename||'销售记录').slice(0,150);
    if(document.scope==='day-summary'&&document.totalAmount!==null&&document.totalAmount>=0)
      writes.push({kind:'day_total.upsert',payload:{date:mapped.date,totalAmount:document.totalAmount,source:origin,...(importId?{importId}:{}),note}});
    if(mapped.rows.length)
      writes.push({kind:'sales.upsert',payload:{date:mapped.date,rows:mapped.rows,source:origin,...(importId?{importId}:{}),note}});
    return {date:mapped.date,rows:mapped.rows,skipped:mapped.skipped,writes};
  },[document,date,filename,manualEntry,importId]);
  const written=stage==='written';
  const writeReady=stage==='saved'&&!!plan;
  // 写入之前先说明它会不会影响预测，写入成功后的提示用同一句话。
  const effect=plan?writeEffect({saleDate:plan.date,storeDate:date,salesRows:plan.rows.length,dayTotal:plan.writes.some(write=>write.kind==='day_total.upsert')}):'';
  // 四个步骤里保存和写入是两步：已保存但没写入时停在第 3 步，不再直接跳到“写入”。
  const step=!document&&!written?1:document&&stage==='draft'?2:stage==='saved'&&!previews.length?3:4;
  function resetWrite(){setStage('draft');setPreviews([]);setWriteError('');setImportId(null);}
  function closeDocument(){setDocument(null);setImage('');setText('');resetWrite();}
  function startDocument(){setError('');setNotice('');resetWrite();setWasWritten(false);}
  function update(patch:Partial<ReceiptDocument>){setDocument(d=>d?{...d,...patch}:d);setNotice('');setStage('draft');setPreviews([]);setWriteError('');}
  async function choose(file?:File){
    if(!file||busy)return;
    setError('');setDocument(null);startDocument();
    try{setImage(await prepareImage(file));setFilename(file.name.slice(0,150));setMode('image');}
    catch(e){setError(e instanceof Error?e.message:'读取图片失败');}
  }
  async function extract(){
    setBusy(true);startDocument();setManualEntry(false);
    try {
      const result=await request<{document:ReceiptDocument;fingerprint:string;model:string}>({
        action:'extract',sessionId,...(mode==='image'?{image}:{text}),
      });
      setDocument(result.document);setFingerprint(result.fingerprint);setSource(mode==='image'?'image':'text');
      if(mode==='text')setFilename('销售文字记录');
    }catch(e){setError(e instanceof Error?e.message:'识别失败');}
    finally{setBusy(false);}
  }
  async function manual(){
    startDocument();setManualEntry(true);
    setDocument(blankDocument(date));setSource('text');setFilename('手动销售录入');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(crypto.randomUUID()));
    setFingerprint(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''));
  }
  async function save(){
    if(!document||issues.length)return;
    setBusy(true);setError('');setPreviews([]);setWriteError('');
    try{
      const name=filename||'销售记录';
      const result=await request<{duplicate:boolean;revised:boolean;importId:string;records:SalesImport[]}>({action:'save',sessionId,document,fingerprint,filename:name,source});
      onSaved(result.records);
      // 同一张单据再次保存时，服务端按指纹更新原记录，所以认它返回的那一条。
      const record=result.records.find(r=>r.id===result.importId);
      const status=record?importStatusOf(record):'saved';
      setImportId(result.importId);
      setStage(status==='written'?'written':'saved');
      setNotice(saveNotice({manual:manualEntry,outcome:result.revised?'revised':result.duplicate?'duplicate':'saved',written:wasWritten}));
      setNoticeTone('ok');
      setWasWritten(status==='written');
    }catch(e){setError(e instanceof Error?e.message:'保存失败');}
    finally{setBusy(false);}
  }
  async function previewWrites(){
    if(!plan?.writes.length)return;
    setWriteBusy(true);setWriteError('');
    try{
      const next:WritePreview[]=[];
      for(const write of plan.writes)next.push(await writePreview(write.kind,write.payload,sessionId));
      setPreviews(next);
    }catch(e){
      if((e as Error).name==='WriteTokenMissing')onNeedToken?.();
      // 这份记录已经在别的入口写入过：服务端拒绝重复预览，这里按已写入处理。
      else if(e instanceof Error&&e.message.includes('已经写入实际流水')){setStage('written');setNotice(e.message);setNoticeTone('warn');onReload?.();}
      else setWriteError(e instanceof Error?e.message:'预览失败');
    }finally{setWriteBusy(false);}
  }
  async function commitWrites(){
    if(!previews.length||!plan)return;
    setWriteBusy(true);setWriteError('');
    const committed:string[]=[];
    const done:string[]=[];
    try{
      for(const preview of previews){
        committed.push(...(await writeCommit(preview.previewId,sessionId)).auditIds);
        done.push(preview.previewId);
      }
      setAuditIds(committed);
      setLastWrite({importId: importId ?? '', auditIds: committed});
      setNotice(`已写入实际销售流水。${effect}`);
      setNoticeTone('ok');
      setDocument(null);setImage('');setText('');
      setStage('written');setPreviews([]);
      onWrote?.();
    }catch(e){
      setAuditIds(committed);
      // 提交过的预览不能再次提交：只留下没写入的部分，重试时从这里继续；已写入的部分可以撤销。
      setPreviews(previews.filter(preview=>!done.includes(preview.previewId)));
      if((e as Error).name==='WriteTokenMissing')onNeedToken?.();
      else if(committed.length){
        setNotice(`已写入 ${committed.length} 条，其余没有写入：${e instanceof Error?e.message:'写入失败'}`);
        setNoticeTone('warn');
      } else setWriteError(e instanceof Error?e.message:'写入失败');
    }finally{setWriteBusy(false);}
  }
  async function undoWrites(ids: string[] = auditIds){
    setWriteBusy(true);setError('');
    // 后写的先撤；每撤销一条就从列表里去掉，中途失败时重试只处理剩下的。
    const remaining=[...ids];
    try{
      while(remaining.length){
        await writeUndo(remaining[remaining.length-1],sessionId);
        remaining.pop();
        setAuditIds([...remaining]);
      }
      setNotice('已撤销刚才写入的销售流水，恢复到写入前的数据。对应的录入记录回到“已撤销或需修正”，需要时可以重新写入。');
      setNoticeTone('ok');
      setLastWrite(null);
      onWrote?.();
    }catch(e){
      if((e as Error).name==='WriteTokenMissing')onNeedToken?.();
      else setError(e instanceof Error?e.message:'撤销失败');
    }finally{setWriteBusy(false);}
  }
  // 已保存的录入记录可以直接进入写入步骤，不用重新录入一遍；已写入的记录只能修改后重新保存。
  function writeFromRecord(record:SalesImport){
    const status=importStatusOf(record);
    setDocument(record.document);setFilename(record.filename);setSource(record.source);setImportId(record.id);
    setManualEntry(record.filename==='手动销售录入');
    setError('');setNotice('');setWriteError('');setPreviews([]);
    setStage(status==='written'?'written':'saved');setWasWritten(status==='written');
    requestAnimationFrame(()=>window.document.querySelector('.receipt-review')?.scrollIntoView({behavior:'smooth',block:'start'}));
  }
  const number=(value:string)=>value===''?null:Number(value);
  return <div className="sales-workspace">
    <div className="sales-overview">
      <div><span>今日销售录入</span><strong>{unread?(view.kind==='failed'?'读不到':'读取中…'):total.amount===null?'待录入':`¥${money(total.amount)}`}</strong><p>{unread?'录入记录读取完成后显示':total.amount===null?'拍一张售货单，或直接手动填写当天收入':`${total.note} · ${total.ledgerNote}`}</p></div>
      <div><span>已录入售货单</span><strong>{unread?'—':<>{total.receiptCount}<small>张</small></>}</strong><p>{date} · 全天汇总不与单据重复相加</p></div>
    </div>
    <section className="upload-workbench">
      <div className="section-heading"><div><span className="section-number">01</span><h2>把销售单变成经营数据</h2></div><span className="vision-label"><ScanLine size={14}/>DeepSeek 图像理解</span></div>
      <div className="upload-steps"><span className={step===1?'current':''}><b>1</b>上传或录入</span><i/><span className={step===2?'current':''}><b>2</b>{manualEntry?'核对填写结果':'核对识别结果'}</span><i/><span className={step===3?'current':''}><b>3</b>保存销售数据</span><i/><span className={step===4?'current':''}><b>4</b>写入实际流水</span></div>
      <div className="upload-layout">
        <div className="upload-input">
          <div className="input-mode"><button className={mode==='image'?'selected':''} disabled={busy} onClick={()=>setMode('image')}><FileImage size={16}/>售货单图片</button><button className={mode==='text'?'selected':''} disabled={busy} onClick={()=>setMode('text')}><FileText size={16}/>文字 / 销售额</button></div>
          {mode==='image'?<>
            <input ref={input} aria-label="选择售货单图片" className="receipt-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value='';}}/>
            <div className={`upload-drop ${dragging?'dragging':''} ${image?'has-image':''}`} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);void choose(e.dataTransfer.files[0]);}}>
              {image?<><img src={image} alt="待识别的售货单"/><button aria-label="移除图片" className="remove-upload" disabled={busy} onClick={()=>{setImage('');closeDocument();}}><X size={16}/></button><span className="upload-filename">{filename}</span></>:<button className="drop-action" disabled={busy} onClick={()=>input.current?.click()}><span className="upload-symbol"><Upload size={29}/></span><strong>点击上传，或把图片拖到这里</strong><span>售货单、收银小票、今日销售汇总截图</span><small>JPG / PNG / WebP · 原图不超过 12 MB</small></button>}
            </div>
            <p className="input-tip">拍清日期、商品明细和实收金额；图片会在浏览器压缩后交给 AI 识别。</p>
          </>:<><label className="sales-text-label" htmlFor="sales-text">粘贴销售明细，或描述今日销售额</label><textarea id="sales-text" className="sales-text" value={text} maxLength={20000} onChange={e=>setText(e.target.value)} placeholder={`例如：${year}年${Number(month)}月${Number(day)}日全天实收2100元。\n或粘贴售货单：蓝莓125g盒 10盒 单价19.9元 金额199元……`}/><p className="input-tip">只有总额也可以保存，AI 不会补造单品销量。</p></>}
          <div className="upload-actions"><button className="primary-button" disabled={busy||(mode==='image'?!image:!text.trim())} onClick={()=>void extract()}>{busy?<LoaderCircle size={16} className="spin"/>:<ScanLine size={16}/>} {busy?'正在处理…':'让 AI 识别'}</button><button className="quiet-button" disabled={busy} onClick={()=>void manual()}>不用识别，手动填写<ArrowRight size={14}/></button></div>
        </div>
        {!document?<div className="recognition-guide"><div className="guide-paper"><span>识别后可核对</span><div><span>销售日期</span><span>年 / 月 / 日</span></div><div><span>商品与数量</span><span>保留原单位</span></div><div><span>实收金额</span><span>¥</span></div><div className="paper-lines"><i/><i/><i/></div><CheckCircle2 size={24}/></div><h3>识别 → 核对 → 保存 → 写入流水</h3><p>看不清的字段留空，商品规格不明时暂不关联。保存只是录入记录，预测输入不变；核对后保存，再预览并写入实际流水。</p></div>:<div className="recognition-ready"><CheckCircle2 size={30}/><h3>{manualEntry?'已打开填写表单':'结果已生成'}</h3><p>{manualEntry?'请填写日期、金额与明细；只有总额也可以保存，不会生成单品销量。':'请在下方核对日期、金额与明细。所有字段均可修改。'}</p></div>}
      </div>
      {error&&<p className="sales-error" role="alert">{error}</p>}
      {notice&&<div className={`sales-success ${noticeTone==='warn'?'is-warn':''}`} role="status">{noticeTone==='warn'?<CircleAlert size={20}/>:<CheckCircle2 size={20}/>}<span>{notice}</span>{auditIds.length>0&&<button disabled={writeBusy} onClick={()=>void undoWrites()}><Undo2 size={15}/>撤销写入</button>}<button onClick={onReview}>让助手复盘<ArrowRight size={15}/></button></div>}
    </section>
    {document&&<section className="receipt-review">
      <div className="section-heading"><div><span className="section-number">02</span><h2>{manualEntry?'核对填写结果':'核对识别结果'}</h2></div><span className="subtle"><span className={`sales-status is-${stage}`}>{importStatusLabels[stage]}</span></span></div>
      <div className="receipt-fields">
        <label>记录范围<select aria-label="记录范围" value={document.scope} onChange={e=>update({scope:e.target.value as ReceiptDocument['scope']})}><option value="receipt">单张售货单</option><option value="day-summary">全天销售汇总</option></select></label>
        <label>销售日期<input aria-label="销售日期" type="date" value={document.saleDate||''} onChange={e=>update({saleDate:e.target.value||null})} required/></label>
        <label>实际销售额（元）<input aria-label="实际销售总额" type="number" min="0" step="0.01" value={document.totalAmount??''} onChange={e=>update({totalAmount:number(e.target.value)})}/></label>
        <label>售货单号<input aria-label="售货单号" value={document.receiptNumber??''} placeholder="没有可留空" maxLength={100} onChange={e=>update({receiptNumber:e.target.value||null})}/></label>
      </div>
      <div className="table-scroll"><table className="receipt-items"><thead><tr><th>原始商品名</th><th>关联店内商品</th><th>数量</th><th>单位</th><th>单价（元）</th><th>金额（元）</th><th/></tr></thead><tbody>{document.items.map((item,index)=><tr key={index}><td><input aria-label={`商品名称${index+1}`} value={item.name} maxLength={100} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,name:e.target.value}:r)})}/></td><td><select aria-label={`关联商品${index+1}`} value={item.productId||''} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,productId:e.target.value as typeof r.productId||null}:r)})}><option value="">暂不关联</option><option value="blueberry">蓝莓 125g / 盒</option><option value="cherry">车厘子 500g / 盒</option><option value="tomato">小番茄 500g / 盒</option></select></td><td><input aria-label={`数量${index+1}`} type="number" min="0" step="any" value={item.quantity??''} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,quantity:number(e.target.value)}:r)})}/></td><td><input aria-label={`单位${index+1}`} value={item.unit??''} maxLength={20} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,unit:e.target.value||null}:r)})}/></td><td><input aria-label={`单价${index+1}`} type="number" min="0" step="0.01" value={item.unitPrice??''} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,unitPrice:number(e.target.value)}:r)})}/></td><td><input aria-label={`金额${index+1}`} type="number" min="0" step="0.01" value={item.amount??''} onChange={e=>update({items:document.items.map((r,i)=>i===index?{...r,amount:number(e.target.value)}:r)})}/></td><td><button aria-label={`移除明细${index+1}`} onClick={()=>update({items:document.items.filter((_,i)=>i!==index)})}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>
      {!document.items.length&&<p className="no-items">当前只有销售总额，没有商品明细；不会生成单品销量。</p>}
      <button className="quiet-button add-item" onClick={()=>update({items:[...document.items,blankItem()]})}><Plus size={15}/>补充一行明细</button>
      {document.warnings.length>0&&<div className="recognition-warnings"><strong>AI 提醒核对</strong>{document.warnings.map((w,i)=><p key={i}>{w}</p>)}</div>}
      {issues.length>0&&<div className="recognition-warnings validation-issues">{issues.map((issue,i)=><p key={i}>{issue}</p>)}</div>}
      <details className="recognized-source"><summary>{manualEntry?'查看记录 JSON':'查看识别原文与 JSON'}</summary>{!manualEntry&&<pre>{document.rawText}</pre>}<pre>{JSON.stringify(document,null,2)}</pre></details>
      {writeReady&&plan?<div className="sales-write">
        <h3>写入实际销售流水</h3>
        <p>保存的只是录入记录，预测输入不变。写入后，复盘和数据底表会改用这份数据；只写入关联了店内商品、单位为盒、有数量和单价的明细。</p>
        <p className="sales-write-effect">写入后：{effect}</p>
        <div className="sales-write-rows">
          {plan.writes.length===0&&<div className="sales-write-row skipped"><span>没有可写入的流水</span><small>总额为空，或明细都没有关联店内商品</small></div>}
          {plan.writes.filter(write=>write.kind==='day_total.upsert').map(write=><div className="sales-write-row" key="total"><span>{String(write.payload.date)} 当日总额</span><span>¥{money(Number(write.payload.totalAmount))}</span></div>)}
          {plan.rows.map(row=><div className="sales-write-row" key={row.productId}><span>{productNames[row.productId]} · {plan.date}</span><span>{row.quantity} 盒 × ¥{money(row.price)}</span></div>)}
          {plan.skipped.map((reason,index)=><div className="sales-write-row skipped" key={index}><span>跳过</span><small>{reason}</small></div>)}
        </div>
        {previews.map(preview=><div className="write-diff" key={preview.previewId}>
          <div className="write-summary">{preview.summary}</div>
          {preview.rows.map(row=><div className="write-diff-row" key={row.key}><span>{row.label}</span><b>{formatDiffValue(row.before)}</b><i>→</i><b>{formatDiffValue(row.after)}</b></div>)}
          {preview.warnings.map((warning,index)=><p className="write-warning" key={index}>{warning}</p>)}
        </div>)}
        {writeError&&<p className="write-error">{writeError}</p>}
        <div className="sales-write-actions">
          {!previews.length&&<button className="primary" disabled={writeBusy||!plan.writes.length} onClick={()=>void previewWrites()}>{writeBusy?<LoaderCircle size={14} className="spin"/>:<ScanLine size={14}/>}预览写入</button>}
          {previews.length>0&&<button className="primary" disabled={writeBusy} onClick={()=>void commitWrites()}>{writeBusy?<LoaderCircle size={14} className="spin"/>:<Check size={14}/>}确认写入</button>}
          {previews.length>0&&<button className="quiet" disabled={writeBusy} onClick={()=>setPreviews([])}>返回修改</button>}
          <button className="quiet" disabled={writeBusy} onClick={closeDocument}>跳过</button>
        </div>
        <p className="write-note">写入需要门店口令；写入后可以在上方撤销。大模型只能提议，不会自动写入。</p>
      </div>:written?<div className="save-sales-row"><p>这份记录已经写入实际流水，没有重复写入。要修改，请改动字段后重新保存，再重新写入。</p><button className="quiet-button" onClick={closeDocument}>关闭</button></div>:<div className="save-sales-row"><p>{manualEntry?'手动填写的销售记录保存到当前店铺会话。保存后先看下面的写入内容，再决定是否写入实际流水。':'核对后的识别结果保存到当前店铺会话。全天汇总优先，同一单据不重复计入；保存只是录入记录，之后可以继续写入实际流水。'}</p><button className="primary-button" disabled={busy||issues.length>0||!fingerprint||document.items.some(i=>!i.name.trim())} onClick={()=>void save()}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>} {stage==='draft'&&importId?'保存修改':'确认并保存销售数据'}</button></div>}
    </section>}
    <section className="sales-history">
      <div className="section-heading"><div><span className="section-number">03</span><h2>本会话的销售录入记录</h2></div><span className="subtle">{view.kind==='list'||view.kind==='empty'?`${records.length} 条 · 未入账的记录可以继续写入`:view.kind==='failed'?'读取失败':'读取中…'}</span></div>
      <p className="sales-scope-note">录入记录按浏览器会话保存，这里只有当前会话的记录；写入后的实际流水和当日总额全店共用，所有会话的预测都会用到。</p>
      {view.kind==='failed'&&<p className="sales-empty is-error" role="alert">销售录入记录暂时读不到，已保存的记录并没有丢。<button className="sales-retry" onClick={()=>onReload?.()}><RefreshCw size={14}/>重新读取</button></p>}
      {view.kind==='loading'&&<p className="sales-empty" role="status">正在读取录入记录…</p>}
      {view.kind==='list'&&view.stale&&<p className="sales-empty is-error" role="status">最新的录入记录暂时读不到，下面是目前读到的记录。<button className="sales-retry" onClick={()=>onReload?.()}><RefreshCw size={14}/>重新读取</button></p>}
      {view.kind==='empty'?<p className="sales-empty">{view.elsewhere?`当前会话还没有销售录入。本店其他会话已经保存过 ${view.elsewhere} 条录入（可在“数据底表 → 销售录入”查看）；上传一张售货单，这里就会出现这个会话的第一条记录。`:view.elsewhere===0?'还没有任何销售录入。上传第一张售货单，开始积累实际销售数据。':'这个会话还没有录入记录。上传第一张售货单，开始积累实际销售数据。'}</p>:view.kind==='list'&&records.map(r=>{
        const status=importStatusOf(r);
        return <details className="sales-record" key={r.id}><summary><span className="sales-record-icon">{r.source==='image'?<FileImage size={20}/>:<FileText size={20}/>}</span><span><strong>{r.document.scope==='day-summary'?'全天销售汇总':r.document.receiptNumber?`售货单 ${r.document.receiptNumber}`:'售货单'}<small>{r.document.saleDate} · {r.filename}</small></strong></span><b>¥{money(r.document.totalAmount??0)}</b><span className={`sales-status is-${status}`}>{importStatusLabels[status]}</span><ArrowRight size={15}/></summary><div><p>{r.document.items.length?`${r.document.items.length} 项商品明细`:'仅销售总额，无单品销量'}</p>{r.document.items.map((i,index)=><p key={index}>{i.name} · {i.quantity??'未知'} {i.unit??''} · ¥{i.amount===null?'待核对':money(i.amount)}</p>)}
          {status==='written'?<><p className="sales-record-note">已写入实际流水，不会重复写入。要修改，请改动记录后重新保存，再重新写入。</p><button className="sales-record-edit" onClick={()=>writeFromRecord(r)}><PencilLine size={13}/>修改记录</button>{lastWrite?.importId===r.id&&lastWrite.auditIds.length>0&&<button className="sales-record-write" disabled={writeBusy} onClick={()=>void undoWrites(lastWrite.auditIds)}><Undo2 size={13}/>撤销这次写入</button>}</>
          :<><button className="sales-record-write" onClick={()=>writeFromRecord(r)}><Database size={13}/>{status==='stale'?'重新写入实际流水':'写入实际流水'}</button>{status==='stale'&&<p className="sales-record-note">上次的写入已撤销或已失效，重新写入后才会生效。</p>}</>}
        </div></details>;
      })}
    </section>
  </div>;
}
