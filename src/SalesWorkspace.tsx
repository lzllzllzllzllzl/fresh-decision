import { useRef, useState } from 'react';
import { ArrowRight, Check, CheckCircle2, FileImage, FileText, LoaderCircle, Plus, ScanLine, Trash2, Upload, X } from 'lucide-react';
import { receiptIssues, summarizeImports, type ReceiptDocument, type SalesImport } from './lib/receipts';

const money=(n:number)=>n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const API_BASE=(import.meta.env.VITE_API_BASE||'').replace(/\/$/,'');
async function request<T>(body:unknown):Promise<T>{
  const res=await fetch(`${API_BASE}/api/sales`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'销售服务暂时不可用');
  return data;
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

export default function SalesWorkspace({sessionId,date,records,onSaved,onReview}:{
  sessionId:string;date:string;records:SalesImport[];onSaved:(records:SalesImport[])=>void;onReview:()=>void;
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
  const [saved,setSaved]=useState('');
  const [dragging,setDragging]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const total=summarizeImports(records,date);
  const issues=document?receiptIssues(document):[];
  function update(patch:Partial<ReceiptDocument>){setDocument(d=>d?{...d,...patch}:d);setSaved('');}
  async function choose(file?:File){
    if(!file||busy)return;
    setError('');setDocument(null);setSaved('');
    try{setImage(await prepareImage(file));setFilename(file.name.slice(0,150));setMode('image');}
    catch(e){setError(e instanceof Error?e.message:'读取图片失败');}
  }
  async function extract(){
    setBusy(true);setError('');setSaved('');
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
    setDocument(blankDocument(date));setSource('text');setFilename('手动销售录入');setError('');setSaved('');
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(crypto.randomUUID()));
    setFingerprint(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join(''));
  }
  async function save(){
    if(!document||issues.length)return;
    setBusy(true);setError('');
    try{
      const result=await request<{duplicate:boolean;records:SalesImport[]}>({action:'save',sessionId,document,fingerprint,filename:filename||'销售记录',source});
      onSaved(result.records);setSaved(result.duplicate?'这张单据已录入，未重复累加。':'销售数据已保存。可以让经营助手读取并复盘。');
      setDocument(null);setImage('');setText('');
    }catch(e){setError(e instanceof Error?e.message:'保存失败');}
    finally{setBusy(false);}
  }
  const number=(value:string)=>value===''?null:Number(value);
  return <div className="sales-workspace">
    <div className="sales-overview">
      <div><span>今日已录入销售额</span><strong>{total.amount===null?'待录入':`¥${money(total.amount)}`}</strong><p>{total.amount===null?'拍一张售货单，或直接录入当天收入':total.note}</p></div>
      <div><span>已录入售货单</span><strong>{total.receiptCount}<small>张</small></strong><p>{date} · 全天汇总不与单据重复相加</p></div>
    </div>
    <section className="upload-workbench">
      <div className="section-heading"><div><span className="section-number">01</span><h2>把销售单变成经营数据</h2></div><span className="vision-label"><ScanLine size={14}/>DeepSeek 图像理解</span></div>
      <div className="upload-steps"><span className={!document?'current':''}><b>1</b>上传或录入</span><i/><span className={document?'current':''}><b>2</b>核对识别结果</span><i/><span><b>3</b>保存销售数据</span></div>
      <div className="upload-layout">
        <div className="upload-input">
          <div className="input-mode"><button className={mode==='image'?'selected':''} disabled={busy} onClick={()=>setMode('image')}><FileImage size={16}/>售货单图片</button><button className={mode==='text'?'selected':''} disabled={busy} onClick={()=>setMode('text')}><FileText size={16}/>文字 / 销售额</button></div>
          {mode==='image'?<>
            <input ref={input} aria-label="选择售货单图片" className="receipt-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{void choose(e.target.files?.[0]);e.target.value='';}}/>
            <div className={`upload-drop ${dragging?'dragging':''} ${image?'has-image':''}`} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);void choose(e.dataTransfer.files[0]);}}>
              {image?<><img src={image} alt="待识别的售货单"/><button aria-label="移除图片" className="remove-upload" disabled={busy} onClick={()=>{setImage('');setDocument(null);}}><X size={16}/></button><span className="upload-filename">{filename}</span></>:<button className="drop-action" disabled={busy} onClick={()=>input.current?.click()}><span className="upload-symbol"><Upload size={29}/></span><strong>点击上传，或把图片拖到这里</strong><span>售货单、收银小票、今日销售汇总截图</span><small>JPG / PNG / WebP · 原图不超过 12 MB</small></button>}
            </div>
            <p className="input-tip">拍清日期、商品明细和实收金额；图片会在浏览器压缩后交给 AI 识别。</p>
          </>:<><label className="sales-text-label" htmlFor="sales-text">粘贴销售明细，或描述今日销售额</label><textarea id="sales-text" className="sales-text" value={text} maxLength={20000} onChange={e=>setText(e.target.value)} placeholder={'例如：2026年12月6日全天实收2100元。\n或粘贴售货单：蓝莓125g盒 10盒 单价19.9元 金额199元……'}/><p className="input-tip">只有总额也可以保存，AI 不会补造单品销量。</p></>}
          <div className="upload-actions"><button className="primary-button" disabled={busy||(mode==='image'?!image:!text.trim())} onClick={()=>void extract()}>{busy?<LoaderCircle size={16} className="spin"/>:<ScanLine size={16}/>} {busy?'正在处理…':'让 AI 识别'}</button><button className="quiet-button" disabled={busy} onClick={()=>void manual()}>直接手动录入<ArrowRight size={14}/></button></div>
        </div>
        {!document?<div className="recognition-guide"><div className="guide-paper"><span>识别后可核对</span><div><span>销售日期</span><span>年 / 月 / 日</span></div><div><span>商品与数量</span><span>保留原单位</span></div><div><span>实收金额</span><span>¥</span></div><div className="paper-lines"><i/><i/><i/></div><CheckCircle2 size={24}/></div><h3>识别 → 核对 → 入库</h3><p>看不清的字段留空，商品规格不明时暂不关联。核对后才保存，不会自动改动批次库存。</p></div>:<div className="recognition-ready"><CheckCircle2 size={30}/><h3>结果已生成</h3><p>请在下方核对日期、金额与明细。所有字段均可修改。</p></div>}
      </div>
      {error&&<p className="sales-error" role="alert">{error}</p>}
      {saved&&<div className="sales-success" role="status"><CheckCircle2 size={20}/><span>{saved}</span><button onClick={onReview}>让助手复盘<ArrowRight size={15}/></button></div>}
    </section>
    {document&&<section className="receipt-review">
      <div className="section-heading"><div><span className="section-number">02</span><h2>核对结构化结果</h2></div><span className="subtle">修改后再保存</span></div>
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
      <details className="recognized-source"><summary>查看识别原文与 JSON</summary><pre>{document.rawText}</pre><pre>{JSON.stringify(document,null,2)}</pre></details>
      <div className="save-sales-row"><p>保存到当前店铺会话。全天汇总优先，同一单据不重复计入。</p><button className="primary-button" disabled={busy||issues.length>0||!fingerprint||document.items.some(i=>!i.name.trim())} onClick={()=>void save()}>{busy?<LoaderCircle size={16} className="spin"/>:<Check size={16}/>}确认并保存销售数据</button></div>
    </section>}
    <section className="sales-history">
      <div className="section-heading"><div><span className="section-number">03</span><h2>销售录入记录</h2></div><span className="subtle">{records.length} 条</span></div>
      {!records.length?<p className="sales-empty">还没有录入记录。上传第一张售货单，开始积累实际销售数据。</p>:records.map(r=><details className="sales-record" key={r.id}><summary><span className="sales-record-icon">{r.source==='image'?<FileImage size={20}/>:<FileText size={20}/>}</span><span><strong>{r.document.scope==='day-summary'?'全天销售汇总':r.document.receiptNumber?`售货单 ${r.document.receiptNumber}`:'售货单'}<small>{r.document.saleDate} · {r.filename}</small></strong></span><b>¥{money(r.document.totalAmount??0)}</b><ArrowRight size={15}/></summary><div><p>{r.document.items.length?`${r.document.items.length} 项商品明细`:'仅销售总额，无单品销量'}</p>{r.document.items.map((i,index)=><p key={index}>{i.name} · {i.quantity??'未知'} {i.unit??''} · ¥{i.amount===null?'待核对':money(i.amount)}</p>)}</div></details>)}
    </section>
  </div>;
}
