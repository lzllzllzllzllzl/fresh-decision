import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, CornerDownLeft, Leaf, Package, Plus, RefreshCw, ScanLine, Send, Settings2, ShoppingBag, Sparkles, Sun, Upload, X } from 'lucide-react';
import { applyScenario, createDemoSnapshot } from './lib/demo';
import { computePlan } from './lib/planner';
import type { ActionRecord, ChatMessage, ChatResult, DailyPlan, DemandLevel, Scenario, Snapshot, Strategy, ToolTrace } from './lib/types';
import { fruitImages } from './lib/imagery';
import { summarizeImports, type SalesImport } from './lib/receipts';
import SalesWorkspace from './SalesWorkspace';

type AIResult = ChatResult & { plan?: DailyPlan; dashboard?: { headline:string; reason:string; watch:string } };
const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const apiUrl = (path: string) => `${API_BASE}${path}`;
const PriceChart = lazy(()=>import('./Chart'));
const money = (n: number) => n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const strategyNames: Record<Strategy,string> = {steady:'少让价',balanced:'平衡经营',clearance:'优先去库存'};
const scenarios: { id:Scenario; label:string; detail:string }[] = [
  {id:'base',label:'日常经营',detail:'12 月 6 日，上午库存快照'},
  {id:'market-drop',label:'蓝莓行情下调',detail:'蓝莓参考价由 ¥19.90 下调到 ¥15.90'},
  {id:'new-order',label:'新增团购订单',detail:'明日增加 35 盒蓝莓订单，要求新鲜批次'},
  {id:'data-short',label:'销售数据不足',detail:'蓝莓仅保留 3 天历史销量，预测依据减少'},
  {id:'tool-error',label:'库存工具失败',detail:'模拟库存查询超时，暂停依赖库存的建议'},
];
async function api<T>(url:string, data?:unknown, method='POST'):Promise<T> {
  const res = await fetch(url, data === undefined ? {} : { method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data) });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || '服务暂时不可用');
  return result;
}
function TraceList({ traces }: { traces:ToolTrace[] }) {
  return <div className="traces">{traces.map(t => <details key={t.id}><summary><span className={`trace-dot ${t.ok?'':'failed'}`} />{t.name}<span>{t.ok?'完成':'失败'} · {t.durationMs}ms</span><ChevronDown size={12}/></summary><div className="trace-data"><strong>参数</strong><pre>{JSON.stringify(t.arguments,null,2)}</pre><strong>结果</strong><pre>{JSON.stringify(t.result,null,2)}</pre></div></details>)}</div>;
}
function MessageText({content}:{content:string}) {
  return <div className="message-text">{content.split(/(\*\*[^*]+\*\*)/g).map((part,i)=>part.startsWith('**')?<strong key={i}>{part.slice(2,-2)}</strong>:part)}</div>;
}

export default function App() {
  const [sessionId] = useState(() => { let id = localStorage.getItem('fresh-session'); if(!id){id=crypto.randomUUID();localStorage.setItem('fresh-session',id);}return id; });
  const [snapshot,setSnapshot] = useState<Snapshot>(createDemoSnapshot);
  const [loaded,setLoaded] = useState(false);
  const [loading,setLoading] = useState(true);
  const [scenario,setScenario] = useState<Scenario>('base');
  const [strategy,setStrategy] = useState<Strategy>('balanced');
  const [budget,setBudget] = useState(2000);
  const [demandLevel,setDemandLevel] = useState<DemandLevel>('base');
  const [productId,setProductId] = useState('blueberry');
  const [tab,setTab] = useState('today');
  const [summary,setSummary] = useState<AIResult|null>(null);
  const [summaryLoading,setSummaryLoading] = useState(false);
  const [messages,setMessages] = useState<(ChatMessage & {result?:AIResult})[]>([]);
  const [input,setInput] = useState('');
  const [chatBusy,setChatBusy] = useState(false);
  const [records,setRecords] = useState<ActionRecord[]>([]);
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState('');
  const [feedback,setFeedback] = useState<ActionRecord|null>(null);
  const [feedbackRevenue,setFeedbackRevenue] = useState('');
  const [feedbackWaste,setFeedbackWaste] = useState('');
  const [feedbackNote,setFeedbackNote] = useState('');
  const [selectedBatch,setSelectedBatch] = useState<string|null>(null);
  const [showSettings,setShowSettings] = useState(false);
  const [salesRecords,setSalesRecords] = useState<SalesImport[]>([]);
  const [dataVersion,setDataVersion] = useState(0);
  const summaryVersion = useRef(0);
  const chatEnd = useRef<HTMLDivElement>(null);
  const plan = computePlan(snapshot,strategy,budget,demandLevel);
  const allPlans = (['steady','balanced','clearance'] as const).map(s => computePlan(snapshot,s,budget,demandLevel));
  const blocked = scenario === 'tool-error';
  const context = {scenario,strategy,budget,demandLevel,sessionId};
  const totalStock = snapshot.batches.reduce((s,b)=>s+b.quantity,0);
  const priority = plan.pricing.filter(p=>p.daysLeft===0);
  const currentScenario = scenarios.find(s=>s.id===scenario)!;
  const currentProduct = snapshot.products.find(p=>p.id===productId)!;
  const todayRows = plan.pricing.filter(p=>p.productId===productId);
  const baseline = computePlan(createDemoSnapshot(),strategy,budget,demandLevel);
  const beforeRestock = baseline.restock.reduce((s,r)=>s+r.suggestedQuantity,0);
  const nowRestock = plan.restock.reduce((s,r)=>s+r.suggestedQuantity,0);
  const actualSales=summarizeImports(salesRecords,snapshot.store.date);
  const tabTitle=({today:'今日经营',inventory:'批次库存',sales:'销售录入',history:'经营记录'} as Record<string,string>)[tab];
  const recentDates=[...new Set(snapshot.sales.map(s=>s.date))].sort().slice(-7);
  const recentRevenue=recentDates.map(date=>({date,value:snapshot.sales.filter(s=>s.date===date).reduce((sum,s)=>sum+s.quantity*s.price,0)}));
  const recentMax=Math.max(1,...recentRevenue.map(r=>r.value));

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setSummary(null); setLoaded(false); setMessages([]);
    fetch(apiUrl(`/api/snapshot?scenario=${scenario}`),{signal:controller.signal}).then(r=>r.json()).then(d=>{
      if(!d.snapshot)throw new Error('数据不可用');
      setSnapshot(d.snapshot);setLoaded(true);
    }).catch(e=>{if(e.name!=='AbortError'){setNotice('数据服务暂时不可用，正在显示本地演示数据。');setLoaded(true);setSnapshot(applyScenario(createDemoSnapshot(),scenario));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[scenario,dataVersion]);
  useEffect(()=>{ api<{records:ActionRecord[]}>(apiUrl(`/api/actions?sessionId=${sessionId}`)).then(r=>setRecords(r.records)).catch(()=>{}); },[sessionId]);
  useEffect(()=>{api<{records:SalesImport[]}>(apiUrl(`/api/sales?sessionId=${sessionId}`)).then(r=>setSalesRecords(r.records)).catch(()=>{});},[sessionId]);
  useEffect(()=>{
    if(!loaded || loading)return;
    const version = ++summaryVersion.current;
    const controller = new AbortController();
    setSummaryLoading(true);setSummary(null);
    fetch(apiUrl('/api/chat'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...context,summary:true,messages:[{role:'user',content:'根据今天的数据，生成经营看板摘要；说明今日批次定价与次日补货如何联动。'}]}),signal:controller.signal}).then(r=>r.json()).then(result=>{if(version===summaryVersion.current)setSummary(result);}).catch(e=>{if(e.name!=='AbortError')setSummary({content:'每日摘要暂时不可用，可先查看规则计算的两张决策卡。',traces:[],model:'deepseek-flash',status:'degraded'});}).finally(()=>{if(version===summaryVersion.current)setSummaryLoading(false);});
    return ()=>controller.abort();
  },[loaded,loading,scenario,strategy,budget,demandLevel]);
  useEffect(()=>{chatEnd.current?.scrollIntoView({behavior:'smooth',block:'nearest'});},[messages,chatBusy]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),7000);return()=>clearTimeout(t);},[notice]);

  async function send(text = input) {
    if(!text.trim()||chatBusy||loading)return;
    const next = [...messages,{role:'user' as const,content:text.trim()}];
    setMessages(next);setInput('');setChatBusy(true);
    try {
      const result = await api<AIResult>(apiUrl('/api/chat'),{...context,messages:next.slice(-10).map(({role,content})=>({role,content}))});
      if(result.plan && result.plan.budget!==budget)setBudget(result.plan.budget);
      if(result.plan && result.plan.demandLevel!==demandLevel)setDemandLevel(result.plan.demandLevel);
      setMessages([...next,{role:'assistant',content:result.content,result}]);
    }catch(e){setMessages([...next,{role:'assistant',content:e instanceof Error?e.message:'AI 服务暂时不可用，请重试。'}]);}
    finally{setChatBusy(false);}
  }
  async function adopt() {
    setSaving(true);
    try{const result=await api<{records:ActionRecord[]}>(apiUrl('/api/actions'),context);setRecords(result.records);setNotice('方案已保存。记录了本次采用的批次价格与采购量。');}
    catch(e){setNotice(e instanceof Error?e.message:'保存失败');}finally{setSaving(false);}
  }
  async function saveFeedback() {
    if(!feedback || !feedbackRevenue || !feedbackWaste || !feedbackNote.trim())return;
    setSaving(true);
    try{
      const result=await api<{records:ActionRecord[]}>(apiUrl('/api/actions'),{id:feedback.id,sessionId,actuals:{revenue:Number(feedbackRevenue),waste:Number(feedbackWaste),note:feedbackNote}},'PATCH');
      setRecords(result.records);setFeedback(null);setTab('today');
      void send('我刚回填了实际经营结果，请读取执行记录，比较预期与实际，结合我实际做的动作与外部因素，说明下一轮判断应怎样修正。');
      setNotice('结果已回填，助手正在结合执行记录复盘。');
    }catch(e){setNotice(e instanceof Error?e.message:'回填失败');}finally{setSaving(false);}
  }

  return <div className="app">
    <aside className="sidebar">
      <a href={import.meta.env.BASE_URL} className="brand"><span className="brand-mark"><Leaf size={25}/></span><span>鲜算<small>FRESH DECISION</small></span></a>
      <div className="store-label"><span className="store-avatar">青</span><div>青禾水果店<small>单店 · 水果零售</small></div><ChevronDown size={14}/></div>
      <nav aria-label="主导航">
        <button className={tab==='today'?'active':''} onClick={()=>setTab('today')}><Sun size={19}/>今日经营<span className="nav-dot"/></button>
        <button className={tab==='inventory'?'active':''} onClick={()=>setTab('inventory')}><Package size={19}/>批次库存<span className="nav-count">6</span></button>
        <button className={tab==='sales'?'active':''} onClick={()=>setTab('sales')}><ScanLine size={19}/>销售录入<span className="nav-new">AI</span></button>
        <button className={tab==='history'?'active':''} onClick={()=>setTab('history')}><ClipboardList size={19}/>经营记录</button>
      </nav>
      <div className="side-note"><span className="tiny-label">销售数据</span><p>拍下售货单，<br/>让今天的生意有记录。</p><button className="side-upload" onClick={()=>setTab('sales')}><Upload size={15}/>上传销售单<ArrowRight size={13}/></button></div>
      <div className="sidebar-bottom"><button onClick={()=>setShowSettings(true)}><Settings2 size={17}/>经营约束</button><a href={`${import.meta.env.BASE_URL}framework/framework.html`} target="_blank" rel="noreferrer"><CircleHelp size={17}/>产品说明<ArrowRight size={14}/></a><div className="demo-label"><span/>模拟店铺 · 演示数据</div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><span className="breadcrumb">青禾水果店</span><ChevronRight size={13}/><span>{tabTitle}</span></div><div className="date-status"><span className={`status-dot ${snapshot.source==='neon'?'':'offline'}`}/>{loading?'读取数据…':snapshot.source==='neon'?'数据已连接':'本地演示数据'}<span className="top-date">2026 年 12 月 6 日 · 周日</span></div></header>
      <main className="main-grid">
        <div className="main-column">
          <div className="page-title"><div><div className="eyebrow">QINGHE FRUIT MARKET <span>营业日模拟</span></div><h1>{tabTitle}<span className="title-period">.</span></h1><p>{tab==='today'?'看清每一批水果，安排今天的售价和明天的进货。':tab==='inventory'?'按批次看数量、品质与剩余可售时间。':tab==='sales'?'上传售货单或销售汇总，核对后保存成可用数据。':'记录采用的方案，用实际经营结果复盘。'}</p></div><button className="quiet-button" onClick={()=>setShowSettings(true)}><Settings2 size={15}/>预算 ¥{budget.toLocaleString()}</button></div>
          {tab!=='sales'&&<div className="scenario-strip"><div><span className="scenario-icon"><RefreshCw size={15} className={loading?'spin':''}/></span><span>演示情景</span></div><select aria-label="演示情景" value={scenario} disabled={chatBusy} onChange={e=>setScenario(e.target.value as Scenario)}>{scenarios.map(s=><option value={s.id} key={s.id}>{s.label}</option>)}</select><span className="scenario-description">{currentScenario.detail}</span></div>}
          {tab==='today' && <>
            <section className="fruit-overview" aria-label="在售水果概览">{snapshot.products.map(p=>{
              const rows=plan.pricing.filter(r=>r.productId===p.id);
              const inventory=rows.reduce((s,r)=>s+r.quantity,0);
              const recent=snapshot.sales.filter(s=>s.productId===p.id&&recentDates.includes(s.date));
              const avg=recent.length?Math.round(recent.reduce((s,r)=>s+r.quantity,0)/recent.length):0;
              const restock=plan.restock.find(r=>r.productId===p.id)!;
              return <button className={`fruit-product ${productId===p.id?'selected':''}`} key={p.id} onClick={()=>{setProductId(p.id);setSelectedBatch(null);document.querySelector('.batch-section')?.scrollIntoView({behavior:'smooth',block:'start'});}}>
                <div className="fruit-photo"><img src={fruitImages[p.id]} alt={`新鲜${p.name}`} fetchPriority="high"/><span className="fruit-category">{p.id==='blueberry'?'BERRIES':p.id==='cherry'?'CHERRIES':'TOMATOES'}</span>{rows.some(r=>r.daysLeft===0)&&<span className="fruit-alert">今天优先卖</span>}</div>
                <div className="fruit-product-body"><div className="fruit-name"><h3>{p.name}<small>{p.spec}</small></h3><ArrowRight size={18}/></div><div className="fruit-stock"><strong>{inventory}<small>盒在库</small></strong><span>参考价 <b>¥{money(p.referencePrice)}</b></span></div><div className="fruit-facts"><span>近7日均售 <b>{avg} 盒</b></span><span>明日补货 <b>{blocked?'—':restock.suggestedQuantity} 盒</b></span></div></div>
              </button>;
            })}</section>
            <section className={`brief ${blocked?'blocked':''}`}>
              <div className="brief-heading"><span className="ai-label"><Sparkles size={15}/>今日经营提示</span><span className="brief-source">{summaryLoading?'DeepSeek 正在分析…':summary?.status==='ok'?'DeepSeek · 已完成分析':'规则估算 · AI 摘要待更新'}</span></div>
              <h2>{blocked?'库存查询失败，请先确认库存':summary?.dashboard?.headline || '今天先处理 26 盒临期蓝莓'}</h2>
              <p>{blocked?'库存事实尚未确认，今日定价与次日采购建议已暂停。可在右侧提问查看失败工具的证据。':summary?.dashboard?.reason || plan.recommendation}</p>
              <div className="brief-bottom"><span><span className="status-dot"/>{blocked?'待核对库存':summary?.dashboard?.watch || '采购前请现场确认批次品质，需求区间为模拟估算。'}</span><button onClick={()=>void send('为什么今天先处理这批蓝莓？请查数据解释定价与补货的关系。')}>看看依据<ArrowRight size={14}/></button></div>
              {summary?.traces.length ? <details className="summary-evidence"><summary>本次摘要的工具依据 · {summary.traces.length} 次调用</summary><TraceList traces={summary.traces}/></details> : null}
            </section>
            {scenario!=='base' && !blocked && <div className="change-line"><RefreshCw size={14}/><span>{currentScenario.detail}。{scenario==='new-order'?`明日新增采购从 ${beforeRestock} 盒调整为 ${nowRestock} 盒。`:scenario==='market-drop'?`旧批蓝莓建议价从 ¥${money(baseline.pricing.find(p=>p.batchId==='BL-1203')!.suggestedPrice)} 调整为 ¥${money(plan.pricing.find(p=>p.batchId==='BL-1203')!.suggestedPrice)}。`:'蓝莓样本不足，补货已取消额外缓冲。'}</span></div>}
            <div className="metrics">
              <div><span>当前在库</span><strong>{totalStock}<small>盒</small></strong><p>3 个品类 · 6 个批次</p></div>
              <div><span>今天到期</span><strong className="urgent-number">{priority.reduce((s,p)=>s+p.quantity,0)}<small>盒</small></strong><p>蓝莓旧批 · 优先销售</p></div>
              <div><span>预计今日销售额<small className="estimate-tag">估算</small></span><strong>{blocked?'—':`¥${money(plan.estimatedTodayRevenue)}`}</strong><p>价格与模拟销量联动计算</p></div>
              <div><span>明日新增采购</span><strong>{blocked?'—':`¥${money(plan.purchaseAmount)}`}</strong><p>{blocked?'暂停建议':`${nowRestock} 盒 · 已扣除在途货`}</p></div>
            </div>
            <section className="sales-entry-banner"><span className="sales-banner-icon"><ScanLine size={25}/></span><div><span>今日实际销售</span><strong>{actualSales.amount===null?'还没录入今天的销售数据':`¥${money(actualSales.amount)}`}</strong><p>{actualSales.amount===null?'上传售货单，AI 识别后核对入库；也可直接填写销售额。':actualSales.note}</p></div><button onClick={()=>setTab('sales')}><Upload size={16}/>{actualSales.amount===null?'上传售货单':'管理销售记录'}<ArrowRight size={16}/></button></section>
            <section className="batch-section">
              <div className="section-heading"><div><span className="section-number">01</span><h2>同一种水果，不同批次不同价</h2></div><span className="subtle">按新鲜度与剩余可售时间</span></div>
              <div className="product-tabs">{snapshot.products.map(p=><button onClick={()=>{setProductId(p.id);setSelectedBatch(null);}} className={productId===p.id?'selected':''} key={p.id}>{p.name}<small>{snapshot.batches.filter(b=>b.productId===p.id).reduce((s,b)=>s+b.quantity,0)} 盒</small></button>)}<span>{currentProduct.spec}</span></div>
              <div className="chart-layout"><div>{blocked?<div className="chart-unavailable">库存工具失败，暂停价格曲线与建议</div>:<Suspense fallback={<div className="chart-unavailable">加载批次价格曲线…</div>}><PriceChart snapshot={snapshot} plan={plan} productId={productId}/></Suspense>}<p className="chart-caption">今天为建议价格；其余日期仅为模拟货龄折价示意，无真实历史报价。</p></div><div className="batch-inspector">{todayRows.map(r=><button onClick={()=>setSelectedBatch(selectedBatch===r.batchId?null:r.batchId)} key={r.batchId} className={selectedBatch===r.batchId?'chosen':''}><div><span className={`quality-label ${r.daysLeft===0?'urgent':''}`}>{r.daysLeft===0?'今天最后可售':r.ageDays===0?'今日新到':`还可售 ${r.daysLeft+1} 天`}</span><span>{r.quantity} 盒</span></div><div className="batch-price"><span>{r.batchId}<small>{r.ageDays} 天货龄</small></span><strong>{blocked?'—':`¥${money(r.suggestedPrice)}`}<small>/ 盒</small></strong></div>{selectedBatch===r.batchId && <p>{r.reason}{!blocked&&<><br/>预计售出 {r.estimatedSold} 盒，剩余 {r.remaining} 盒。</>}</p>}</button>)}<div className="inspector-note"><ArrowDownRight size={14}/>先卖旧批，新批保留合理售价</div></div></div>
            </section>
            <div className="section-heading decision-title"><div><span className="section-number">02</span><h2>今天怎么卖，明天怎么进</h2></div><div className="strategy-picker">{(['steady','balanced','clearance'] as const).map(s=><button className={strategy===s?'selected':''} onClick={()=>setStrategy(s)} key={s}>{strategyNames[s]}</button>)}</div></div>
            <div className="demand-control"><span>明日散客需求情景</span><select aria-label="明日需求情景" value={demandLevel} disabled={chatBusy} onChange={e=>setDemandLevel(e.target.value as DemandLevel)}><option value="low">需求偏低</option><option value="base">基准需求</option><option value="high">需求偏高</option></select><small>已确认订单不随情景减少</small></div>
            <div className={`decision-grid ${blocked?'suspended':''}`}>
              <section className="decision-card"><div className="card-title"><span className="card-icon"><ShoppingBag size={18}/></span><div><h3>今日定价卡</h3><p>12 / 06 · 先卖临期批次</p></div><span className="unit-label">元 / 盒</span></div><div className="pricing-list">{plan.pricing.map(r=><div className="pricing-item" key={r.batchId}><div><strong>{r.name}<span className={r.daysLeft===0?'batch-tag urgent':'batch-tag'}>{r.daysLeft===0?'临期':r.ageDays===0?'新批':'旧批'}</span></strong><small>{r.batchId} · {r.quantity} 盒</small></div><div className="price-change">{r.suggestedPrice!==r.currentPrice && <del>¥{money(r.currentPrice)}</del>}<strong>{blocked?'—':`¥${money(r.suggestedPrice)}`}</strong></div></div>)}</div><div className="card-foot">今天到期的余货，不能留作明日销售。</div></section>
              <section className="decision-card restock-card"><div className="card-title"><span className="card-icon"><Package size={18}/></span><div><h3>次日补货卡</h3><p>12 / 07 · 扣除余货与在途</p></div><span className="unit-label">盒</span></div><div className="restock-list">{plan.restock.map(r=><div key={r.productId} className="restock-item"><div className="restock-line"><strong>{r.name}</strong><span>建议新增 <b>{blocked?'—':r.suggestedQuantity}</b> 盒</span></div><div className="demand-bar"><span style={{width:`${Math.min(100,100*r.usableCarryover/Math.max(1,r.demandBase))}%`}}/><i style={{width:`${Math.min(100,100*r.incoming/Math.max(1,r.demandBase))}%`}}/></div><p>预计需求 {r.demandLow}–{r.demandHigh} <span>·</span> 适销余货 {r.usableCarryover} <span>·</span> 在途 {r.incoming}</p><p className="restock-formula">{r.selectedDemand} 需求 + {r.safetyBuffer} 缓冲 − {r.usableCarryover} 余货 − {r.incoming} 在途{r.desiredQuantity!==r.suggestedQuantity?' · 预算或容量限制':''}</p>{r.confirmedOrders>0 && <small className="order-note">含新鲜批次团购 {r.confirmedOrders} 盒，另检查品质缺口</small>}</div>)}</div><div className="purchase-total"><span>新增采购合计<small>预算 ¥{budget.toLocaleString()}</small></span><strong>{blocked?'—':`¥${money(plan.purchaseAmount)}`}</strong></div><div className="card-foot">需求区间为模拟估算；采购量不小于零，另检查品质与预算。</div></section>
            </div>
            <div className="adopt-row"><span><Check size={15}/>两张卡来自同一轮计算</span><button className="primary-button" disabled={saving||loading||blocked||snapshot.source!=='neon'} onClick={()=>void adopt()}>{saving?<RefreshCw size={16} className="spin"/>:<Check size={16}/>}采用本次方案</button></div>
            <section className="sales-trend-section"><div className="section-heading"><div><span className="section-number">03</span><h2>最近七天，生意怎么样</h2></div><span className="subtle">历史模拟销量 × 当日售价</span></div><div className="sales-trend"><div className="trend-total"><span>近7日模拟销售额</span><strong>¥{money(recentRevenue.reduce((s,r)=>s+r.value,0))}</strong><p>录入的实际销售单独保存，可交给 AI 对照复盘。</p><button className="quiet-button" onClick={()=>setTab('sales')}>录入实际销售<ArrowRight size={14}/></button></div><div className="revenue-bars" role="img" aria-label={recentRevenue.map(r=>`${r.date} 模拟销售额${money(r.value)}元`).join('；')}>{recentRevenue.map((r,i)=><div className={i===recentRevenue.length-1?'latest':''} key={r.date}><span className="bar-value">¥{Math.round(r.value).toLocaleString()}</span><i style={{height:`${35+90*r.value/recentMax}px`}}/><small>{r.date.slice(5).replace('-','/')}</small></div>)}</div></div></section>
            <section className="comparison"><div className="section-heading"><div><span className="section-number">03</span><h2>不同做法，有什么取舍</h2></div><span className="subtle">模拟估算，不保证收益</span></div><div className="table-scroll"><table><thead><tr><th>经营做法</th><th>预计销售额</th><th>历史成本毛利</th><th>临期剩余</th><th>次日采购</th></tr></thead><tbody>{allPlans.map(p=><tr className={p.strategy===strategy?'selected':''} key={p.strategy}><td><button onClick={()=>setStrategy(p.strategy)}>{strategyNames[p.strategy]}{p.strategy===strategy&&<span>当前</span>}</button></td><td>{blocked?'—':`¥${money(p.estimatedTodayRevenue)}`}</td><td>{blocked?'—':`¥${money(p.estimatedTodayGrossProfit)}`}</td><td>{blocked?'—':`${p.expiryRemaining} 盒`}</td><td>{blocked?'—':`¥${money(p.purchaseAmount)}`}</td></tr>)}</tbody></table></div><p className="footnote">{plan.warnings.join(' ')} 毛利按已发生的采购成本计算，不能仅因此否决旧货出清。</p></section>
          </>}
          {tab==='inventory' && <section className="inventory-table"><div className="table-scroll"><table><thead><tr><th>商品 / 批次</th><th>到货日</th><th>可售截止日</th><th>数量</th><th>采购成本</th><th>品质</th></tr></thead><tbody>{snapshot.batches.map(b=><tr key={b.id}><td><strong>{snapshot.products.find(p=>p.id===b.productId)?.name}</strong><small>{b.id}</small></td><td>{b.arrivedOn}</td><td>{b.sellBy}</td><td>{b.quantity} 盒</td><td>¥{money(b.cost)}/盒</td><td>{({fresh:'新鲜',good:'良好',aging:'货龄较长','last-day':'最后可售日'})[b.quality]}</td></tr>)}</tbody></table></div><p className="footnote">批次品质与可售时间为演示输入，采购和销售前需现场确认。</p></section>}
          {tab==='sales'&&<SalesWorkspace sessionId={sessionId} date={snapshot.store.date} records={salesRecords} onSaved={records=>{setSalesRecords(records);setDataVersion(v=>v+1);}} onReview={()=>{setTab('today');void send('请读取我上传并确认的售货单和销售汇总，比较今天实际收入与模拟方案，说明哪些结论有依据、哪些信息还需要补充。');}}/>}
          {tab==='history' && <section className="history-section">{records.length===0?<div className="empty-state"><ClipboardList size={35}/><h2>还没有采用的方案</h2><p>在今日经营中确认方案后，可以回填实际成交、报损和执行动作。</p><button className="primary-button" onClick={()=>setTab('today')}>回到今日经营<ArrowRight size={15}/></button></div>:records.map(r=><article className="history-record" key={r.id}><div><strong>{strategyNames[r.plan.strategy]}<span>{scenarios.find(s=>s.id===r.scenario)?.label}</span></strong><small>保存于 {new Date(r.createdAt).toLocaleString('zh-CN')}</small></div><p>采用 {r.plan.pricing.length} 条批次报价 · 新增采购 {r.plan.restock.reduce((s,i)=>s+i.suggestedQuantity,0)} 盒 / ¥{money(r.plan.purchaseAmount)}</p><details><summary>查看实际采用的价格与采购量</summary><p>{r.plan.pricing.map(p=>`${p.name} ${p.batchId} ¥${money(p.suggestedPrice)}`).join('；')}</p><p>{r.plan.restock.map(p=>`${p.name} ${p.suggestedQuantity}盒`).join('；')}</p></details>{r.actuals?<div className="actual-result"><strong>实际销售额 ¥{money(r.actuals.revenue||0)} · 报损 {r.actuals.waste} 盒</strong><p>{r.actuals.note}</p><button onClick={()=>{setTab('today');void send('请读取经营记录，结合实际执行动作与外部因素，复盘预期与实际差异，说明判断需要如何调整。');}}>让助手复盘<ArrowRight size={14}/></button></div>:<button className="quiet-button" onClick={()=>{setFeedback(r);setFeedbackRevenue('');setFeedbackWaste('');setFeedbackNote('');}}><Plus size={14}/>回填经营结果</button>}</article>)}</section>}
          <footer className="main-footer"><span className="brand-word">鲜算</span><span>模拟数据 · 固定营业日 2026-12-06 · 更新于 09:00</span><a href={`${import.meta.env.BASE_URL}framework/framework.html`} target="_blank" rel="noreferrer">查看产品逻辑<ArrowRight size={12}/></a></footer>
        </div>
        <aside className="assistant-panel"><div className="assistant-header"><span className="assistant-avatar"><Sparkles size={21}/></span><div><h2>经营助手</h2><p>DeepSeek Flash · 有依据地回答</p></div><span className="assistant-online"/></div><div className="conversation"><div className="assistant-welcome"><span className="tiny-label">从你的经营问题开始</span><h3>今天，有什么拿不准？</h3><p>可以问定价、补货或库存。<br/>我会先查数据，再和你一起判断。</p><div className="suggestions">{['蓝莓今天怎么卖，明天进多少？','最近生意不太好，帮我看看。','这次判断依据是什么？'].map(t=><button disabled={chatBusy||loading} onClick={()=>void send(t)} key={t}>{t}<ArrowRight size={14}/></button>)}</div></div>{messages.map((m,i)=><div className={`chat-message ${m.role}`} key={i}>{m.role==='assistant'&&<span className="message-label"><Sparkles size={13}/>鲜算{m.result?.status==='degraded'&&<small>数据或服务有缺口</small>}</span>}<MessageText content={m.content}/>{m.result?.traces.length?<TraceList traces={m.result.traces}/>:null}</div>)}{chatBusy&&<div className="chat-progress"><span className="thinking-dots"><i/><i/><i/></span>正在理解问题、查询数据…<small>完成后会显示工具参数与结果</small></div>}<div ref={chatEnd}/></div><form className="chat-form" onSubmit={e=>{e.preventDefault();void send();}}><textarea aria-label="向经营助手提问" placeholder="比如：明天少进一点，会缺货吗？" value={input} disabled={chatBusy||loading} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/><div><span><CornerDownLeft size={11}/>发送 · Shift + Enter 换行</span><button aria-label="发送问题" type="submit" disabled={!input.trim()||chatBusy||loading}><Send size={16}/></button></div></form><div className="assistant-disclaimer"><span/>建议需确认，采用后仅保存演示记录</div></aside>
      </main>
    </div>
    {notice && <div role="status" className="toast">{notice}<button aria-label="关闭提示" onClick={()=>setNotice('')}><X size={15}/></button></div>}
    {showSettings&&<div className="modal-backdrop" onClick={()=>setShowSettings(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={()=>setShowSettings(false)}><X size={20}/></button><h2 id="settings-title">经营约束</h2><p>调整预算后，两张决策卡会同时重算。</p><form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);setBudget(Math.max(0,Math.min(100000,Number(form.get('budget')))));setShowSettings(false);}}><label>次日采购预算（元）<input name="budget" type="number" min="0" max="100000" step="0.01" defaultValue={budget} required/></label><div className="constraint-info"><span>仓储容量</span><strong>240 盒</strong><span>订货周期</span><strong>次日上午到货</strong></div><button className="primary-button">保存并重算<RefreshCw size={15}/></button></form></section></div>}
    {feedback&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="feedback-title"><button className="modal-close" aria-label="关闭" onClick={()=>setFeedback(null)}><X size={20}/></button><h2 id="feedback-title">回填实际经营结果</h2><p>方案已保存原定价格与采购量；请说明实际执行是否有变化。</p><form onSubmit={e=>{e.preventDefault();void saveFeedback();}}><label>实际销售额（元）<input type="number" min="0" max="1000000" step="0.01" value={feedbackRevenue} onChange={e=>setFeedbackRevenue(e.target.value)} required/></label><label>实际报损（盒）<input type="number" min="0" max="10000" step="1" value={feedbackWaste} onChange={e=>setFeedbackWaste(e.target.value)} required/></label><label>实际做了什么 / 外部因素<textarea value={feedbackNote} onChange={e=>setFeedbackNote(e.target.value)} placeholder="例如：旧批按建议价销售，新批未改价；实际进了10盒；下午下雨客流减少。" maxLength={1000} required/></label><button className="primary-button" disabled={saving}>{saving?'保存中…':'保存并让助手复盘'}<ArrowRight size={15}/></button></form></section></div>}
  </div>;
}
