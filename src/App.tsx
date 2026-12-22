import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, Check, ChevronDown, ChevronRight, CircleHelp, ClipboardList, CornerDownLeft, Database, Leaf, Package, RefreshCw, ScanLine, Send, Settings2, ShoppingBag, Sparkles, Sun, Upload, Workflow, X } from 'lucide-react';
import { applyScenario, createDemoSnapshot } from './lib/demo';
import { computePlan } from './lib/planner';
import type { ActionRecord, ChatMessage, ChatResult, DailyPlan, DecisionResult, DemandLevel, PlanLevers, Scenario, Snapshot, Strategy, ToolTrace } from './lib/types';
import { salesBannerNote, summarizeImports, type SalesImport } from './lib/receipts';
import type { LoadState } from './lib/recordScope';
import SalesWorkspace from './SalesWorkspace';
import FreshnessBoard from './FreshnessBoard';
import HistoryWorkspace from './HistoryWorkspace';
import ChainWorkspace from './ChainWorkspace';
import DataWorkspace from './DataWorkspace';
import { BatchStockCard, BatchStockStrip } from './BatchStock';
import WriteProposalCard from './WriteProposalCard';
import RestockEntry from './RestockEntry';
import AiDecisionCard from './AiDecisionCard';
import DataStatus from './DataStatus';
import { actualFields, nextRound } from './lib/review';
import { bufferOptions, bufferLabel as leverBufferLabel, generateCandidates, leverSummary } from './lib/decision';

type AIResult = ChatResult & { plan?: DailyPlan; dashboard?: { headline:string; reason:string; watch:string } };
const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const apiUrl = (path: string) => `${API_BASE}${path}`;
const PriceChart = lazy(()=>import('./Chart'));
const money = (n: number) => n.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const weekdayNames = ['周日','周一','周二','周三','周四','周五','周六'];
const monthDay = (date: string) => date.slice(5).replace('-', ' / ');
const storeDateLabel = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = weekdayNames[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${year} 年 ${month} 月 ${day} 日 · ${weekday}`;
};
// 右上角挂的是真实日历日：按上海时区取当天，不能用库里可能停在昨天的模拟营业日。
const shanghaiTodayKey = (now: Date = new Date()) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);
const todayLabel = (now: Date = new Date()) => storeDateLabel(shanghaiTodayKey(now));
const lastDayBlueberry = (plan: DailyPlan) => plan.pricing.find(row => row.productId === 'blueberry' && row.daysLeft === 0);
const strategyNames: Record<Strategy,string> = {steady:'少让价',balanced:'平衡经营',clearance:'优先去库存'};
const scenarios: { id:Scenario; label:string; detail:string }[] = [
  {id:'base',label:'日常经营',detail:'今日上午库存快照'},
  {id:'market-drop',label:'蓝莓行情下调',detail:'蓝莓参考价由 ¥19.90 下调到 ¥15.90'},
  {id:'new-order',label:'新增团购订单',detail:'明日增加 35 盒蓝莓订单，要求新鲜批次'},
  {id:'data-short',label:'销售数据不足',detail:'蓝莓仅保留 3 天历史销量，预测依据减少'},
  {id:'tool-error',label:'库存工具失败',detail:'库存查询超时，暂停依赖库存的建议'},
];
async function api<T>(url:string, data?:unknown, method='POST'):Promise<T> {
  const res = await fetch(url, data === undefined ? {} : { method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data) });
  const text = await res.text();
  let result: { error?: string } | null = null;
  try { result = text ? JSON.parse(text) : null; } catch { /* 函数崩溃时平台可能返回纯文本，不能直接 JSON.parse */ }
  if (!res.ok) throw new Error(result?.error || `服务暂时不可用（HTTP ${res.status}），请稍后重试。`);
  return result as T;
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
  // 上次成功读取快照的时间：库存查询失败时，页面要能说清展示的是哪一次快照。
  const [loadedAt,setLoadedAt] = useState<string|null>(null);
  // 右上角真实日期：每分钟校对一次，并在切回标签页时刷新，保证跨午夜后自动翻到新的一天。
  const [todayText,setTodayText] = useState(() => todayLabel());
  useEffect(() => {
    const update = () => setTodayText(todayLabel());
    const timer = window.setInterval(update, 30_000);
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, []);
  const [loading,setLoading] = useState(true);
  const [scenario,setScenario] = useState<Scenario>('base');
  const [strategy,setStrategy] = useState<Strategy>('balanced');
  const [budget,setBudget] = useState(2000);
  const [demandLevel,setDemandLevel] = useState<DemandLevel>('base');
  const [productId,setProductId] = useState('blueberry');
  const [tab,setTab] = useState('today');
  // AI 经营决策：decision 是 AI 在候选里选出的杠杆和理由；manual 表示店主手动改过杠杆。
  const [decision,setDecision] = useState<DecisionResult|null>(null);
  const [decisionLoading,setDecisionLoading] = useState(true);
  const [bufferPct,setBufferPct] = useState(0.08);
  const [manual,setManual] = useState(false);
  const [messages,setMessages] = useState<(ChatMessage & {result?:AIResult})[]>([]);
  const [input,setInput] = useState('');
  const [chatBusy,setChatBusy] = useState(false);
  const [records,setRecords] = useState<ActionRecord[]>([]);
  const [recordsLoad,setRecordsLoad] = useState<LoadState>('loading');
  const [saving,setSaving] = useState(false);
  const [notice,setNotice] = useState('');
  const [feedback,setFeedback] = useState<ActionRecord|null>(null);
  const [feedbackRevenue,setFeedbackRevenue] = useState('');
  const [feedbackWaste,setFeedbackWaste] = useState('');
  const [feedbackActions,setFeedbackActions] = useState('');
  const [feedbackExternal,setFeedbackExternal] = useState('');
  // 下一轮确认：从一条已回填的记录进入下一轮，先确认将采用哪些实际数据和情景。
  const [nextRoundRecord,setNextRoundRecord] = useState<ActionRecord|null>(null);
  const [nextScenario,setNextScenario] = useState<Scenario>('base');
  const [nextDemand,setNextDemand] = useState<DemandLevel>('base');
  const [nextBudget,setNextBudget] = useState('2000');
  const [selectedBatch,setSelectedBatch] = useState<string|null>(null);
  const [showSettings,setShowSettings] = useState(false);
  const [showRestock,setShowRestock] = useState(false);
  // 批次价格曲线默认折叠：展开时才加载图表，折叠不改变当前方案。
  const [batchOpen,setBatchOpen] = useState(false);
  const [salesRecords,setSalesRecords] = useState<SalesImport[]>([]);
  const [salesLoad,setSalesLoad] = useState<LoadState>('loading');
  const [dataVersion,setDataVersion] = useState(0);
  const [configVersion,setConfigVersion] = useState(0);
  const [dataTableRequest,setDataTableRequest] = useState<{name:string;nonce:number}|null>(null);
  const decisionVersion = useRef(0);
  const manualRef = useRef(false);
  const chatEnd = useRef<HTMLDivElement>(null);
  // 三个杠杆决定方案：让价力度（strategy）、明日缓冲、需求情景。数字永远由 computePlan 计算，AI 只选杠杆。
  const levers: PlanLevers = { pricing: strategy, bufferPct, demandLevel };
  const plan = computePlan(snapshot,strategy,budget,demandLevel,{bufferPct});
  const allPlans = (['steady','balanced','clearance'] as const).map(s => computePlan(snapshot,s,budget,demandLevel,{bufferPct}));
  const candidates = useMemo(()=>generateCandidates(snapshot,budget),[snapshot,budget]);
  const blocked = scenario === 'tool-error';
  const context = {scenario,strategy,budget,demandLevel,bufferPct,sessionId,...(decision&&!manual?{aiDecision:decision.decision}:{})};
  const totalStock = snapshot.batches.reduce((s,b)=>s+b.quantity,0);
  const priority = plan.pricing.filter(p=>p.daysLeft===0);
  const currentScenario = scenarios.find(s=>s.id===scenario)!;
  const currentProduct = snapshot.products.find(p=>p.id===productId)!;
  const todayRows = plan.pricing.filter(p=>p.productId===productId);
  // 全局缓冲与品类例外同时展示：样本不足的品类实际按 0% 计算，页面不能只显示全局比例。
  const bufferExceptions = plan.restock.filter(row => row.safetyBuffer === 0 && row.sampleDays < 7).map(row => row.name);
  // 两张决策卡按水果对齐：左侧每个分组对应右侧一行补货，没有在库批次的品类留一行占位。
  const pricingGroups = plan.restock.map(r => ({ productId: r.productId, name: r.name, rows: plan.pricing.filter(p => p.productId === r.productId) }));
  const baseline = computePlan(createDemoSnapshot(),strategy,budget,demandLevel,{bufferPct});
  const beforeRestock = baseline.restock.reduce((s,r)=>s+r.suggestedQuantity,0);
  const nowRestock = plan.restock.reduce((s,r)=>s+r.suggestedQuantity,0);
  const actualSales=summarizeImports(salesRecords,snapshot.store.date);
  const tabTitle=({today:'今日经营',chain:'全链路',data:'数据底表',inventory:'批次库存',sales:'销售录入',history:'经营记录'} as Record<string,string>)[tab];
  const recentDates=[...new Set(snapshot.sales.map(s=>s.date))].sort().slice(-7);
  const recentRevenue=recentDates.map(date=>({date,value:snapshot.sales.filter(s=>s.date===date).reduce((sum,s)=>sum+s.quantity*s.price,0)}));
  const recentMax=Math.max(1,...recentRevenue.map(r=>r.value));

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setDecision(null); setLoaded(false);
    fetch(apiUrl(`/api/snapshot?scenario=${scenario}`),{signal:controller.signal}).then(r=>r.json()).then(d=>{
      if(!d.snapshot)throw new Error('数据不可用');
      setSnapshot(d.snapshot);setLoaded(true);setLoadedAt(new Date().toLocaleTimeString('zh-CN',{hour12:false}));
    }).catch(e=>{if(e.name!=='AbortError'){setNotice('数据库暂时未响应，正在显示本地缓存估算。');setLoaded(true);setSnapshot(applyScenario(createDemoSnapshot(),scenario));}}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[scenario,dataVersion]);
  useEffect(()=>{setMessages([]);},[scenario]);
  useEffect(()=>{loadRecords();},[sessionId]);
  // 经营记录和销售录入都按会话读取。读取失败时保留上次的记录并把状态记成 error，页面据此区分“还没有记录”和“读不到”。
  function loadRecords(){api<{records:ActionRecord[]}>(apiUrl(`/api/actions?sessionId=${sessionId}`)).then(r=>{setRecords(r.records);setRecordsLoad('ready');}).catch(()=>setRecordsLoad('error'));}
  // 销售录入记录带服务端判定的入账状态；写入或撤销之后要重新读取，记录列表和首页提示才会跟着变。
  function loadSales(){api<{records:SalesImport[]}>(apiUrl(`/api/sales?sessionId=${sessionId}`)).then(r=>{setSalesRecords(r.records);setSalesLoad('ready');}).catch(()=>setSalesLoad('error'));}
  useEffect(()=>{loadSales();},[sessionId]);
  // 全店的记录条数（底表接口给的）：本会话没有记录时，用它区分“别的会话有、只是这个会话没有”和“整个店都还没有”。
  const [storeCounts,setStoreCounts] = useState<{actions:number;imports:number}|null>(null);
  useEffect(()=>{api<{tables:{name:string;rows:number}[]}>(apiUrl('/api/tables')).then(r=>{const rows=(name:string)=>r.tables.find(table=>table.name===name)?.rows;setStoreCounts({actions:rows('action_records')??0,imports:rows('sales_imports')??0});}).catch(()=>{});},[sessionId]);
  // 换情景时回到 AI 的建议；手动调整只在当前情景内保留。
  useEffect(()=>{manualRef.current=false;setManual(false);},[scenario]);
  // 请求 AI 经营决策：打开页面、改预算、切情景或数据刷新时各一次。手动调整过就不覆盖店主的杠杆。
  useEffect(()=>{
    if(!loaded || loading || blocked)return;
    const version = ++decisionVersion.current;
    const controller = new AbortController();
    setDecisionLoading(true);
    fetch(apiUrl('/api/plan'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenario,budget,demandLevel}),signal:controller.signal})
      .then(r=>r.json()).then((result:DecisionResult&{error?:string})=>{
        if(version!==decisionVersion.current)return;
        if(!result?.decision)throw new Error(result?.error||'决策暂时不可用');
        setDecision(result);
        if(!manualRef.current){setStrategy(result.decision.levers.pricing);setDemandLevel(result.decision.levers.demandLevel);setBufferPct(result.decision.levers.bufferPct);}
      }).catch(e=>{if(e.name!=='AbortError'&&version===decisionVersion.current)setDecision(null);})
      .finally(()=>{if(version===decisionVersion.current)setDecisionLoading(false);});
    return ()=>controller.abort();
  },[loaded,loading,blocked,scenario,budget,dataVersion]);
  useEffect(()=>{chatEnd.current?.scrollIntoView({behavior:'smooth',block:'nearest'});},[messages,chatBusy]);
  useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),7000);return()=>clearTimeout(t);},[notice]);

  function chooseLevers(patch: Partial<PlanLevers>) {
    manualRef.current=true;setManual(true);
    if(patch.pricing)setStrategy(patch.pricing);
    if(patch.bufferPct!==undefined)setBufferPct(patch.bufferPct);
    if(patch.demandLevel)setDemandLevel(patch.demandLevel);
  }
  function restoreAi() {
    if(!decision)return;
    manualRef.current=false;setManual(false);
    setStrategy(decision.decision.levers.pricing);setDemandLevel(decision.decision.levers.demandLevel);setBufferPct(decision.decision.levers.bufferPct);
  }
  async function send(text = input) {
    if(!text.trim()||chatBusy||loading)return;
    const next = [...messages,{role:'user' as const,content:text.trim()}];
    setMessages(next);setInput('');setChatBusy(true);
    try {
      const result = await api<AIResult>(apiUrl('/api/chat'),{...context,messages:next.slice(-10).map(({role,content})=>({role,content}))});
      if(result.plan && result.plan.budget!==budget)setBudget(result.plan.budget);
      if(result.plan && result.plan.demandLevel!==demandLevel)setDemandLevel(result.plan.demandLevel);
      if(result.decision){
        manualRef.current=false;setManual(false);setDecision(result.decision);
        setStrategy(result.decision.decision.levers.pricing);setDemandLevel(result.decision.decision.levers.demandLevel);setBufferPct(result.decision.decision.levers.bufferPct);
      }
      setMessages([...next,{role:'assistant',content:result.content,result}]);
    }catch(e){setMessages([...next,{role:'assistant',content:e instanceof Error?e.message:'AI 服务暂时不可用，请重试。'}]);}
    finally{setChatBusy(false);}
  }
  async function adopt() {
    setSaving(true);
    try{const result=await api<{records:ActionRecord[]}>(apiUrl('/api/actions'),context);setRecords(result.records);setRecordsLoad('ready');setNotice(decision&&!manual?'方案已保存。记录了 AI 的选择、理由和本次采用的批次价格与采购量。':'方案已保存。记录了本次采用的批次价格与采购量。');}
    catch(e){setNotice(e instanceof Error?e.message:'保存失败');}finally{setSaving(false);}
  }
  // 按已核实结果进入下一轮：确认情景和预算后回到今日经营，并把这条记录交给助手复盘。
  function confirmNextRound() {
    if(!nextRoundRecord)return;
    const record=nextRoundRecord;
    const fields=actualFields(record);
    setScenario(nextScenario);setDemandLevel(nextDemand);setBudget(Math.max(0,Math.min(100000,Number(nextBudget)||0)));
    setTab('today');setNextRoundRecord(null);
    void send(`我刚按已核实结果进入下一轮：实际销售额 ¥${money(fields.revenue ?? 0)}，报损 ${fields.waste ?? 0} 盒，执行偏差：${(fields.actions || fields.legacyNote || '未填写').replace(/[。.]$/, '')}，外部因素：${(fields.external || '未填写').replace(/[。.]$/, '')}。请读取这条记录，说明下一轮判断要怎样修正；不要从总额推断单品销量、库存或因果。`);
  }
  async function saveFeedback() {
    if(!feedback || !feedbackRevenue || !feedbackWaste || !feedbackActions.trim())return;
    setSaving(true);
    try{
      const result=await api<{records:ActionRecord[]}>(apiUrl('/api/actions'),{id:feedback.id,sessionId,actuals:{revenue:Number(feedbackRevenue),waste:Number(feedbackWaste),actions:feedbackActions,external:feedbackExternal}},'PATCH');
      setRecords(result.records);setRecordsLoad('ready');setFeedback(null);setTab('today');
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
        <button className={tab==='chain'?'active':''} onClick={()=>setTab('chain')}><Workflow size={19}/>全链路<span className="nav-new">6</span></button>
        <button className={tab==='data'?'active':''} onClick={()=>setTab('data')}><Database size={19}/>数据底表<span className="nav-new">写入</span></button>
        <button className={tab==='inventory'?'active':''} onClick={()=>setTab('inventory')}><Package size={19}/>批次库存<span className="nav-count">{snapshot.batches.length}</span></button>
        <button className={tab==='sales'?'active':''} onClick={()=>setTab('sales')}><ScanLine size={19}/>销售录入<span className="nav-new">AI</span></button>
        <button className={tab==='history'?'active':''} onClick={()=>setTab('history')}><ClipboardList size={19}/>经营记录</button>
      </nav>
      <div className="side-note"><span className="tiny-label">写入数据</span><p>录销售、录补货、改配置，<br/>先预览再确认。</p><button className="side-upload" onClick={()=>setTab('sales')}><Upload size={15}/>录入销售流水<ArrowRight size={13}/></button><button className="side-upload" onClick={()=>{setTab('inventory');setShowRestock(true);}}><Package size={15}/>录入补货到货<ArrowRight size={13}/></button><button className="side-upload" onClick={()=>{setDataTableRequest({name:'customer_segments',nonce:Date.now()});setTab('data');}}><Database size={15}/>修改经营配置<ArrowRight size={13}/></button></div>
      <div className="sidebar-bottom"><button onClick={()=>setShowSettings(true)}><Settings2 size={17}/>经营约束</button><a href={`${import.meta.env.BASE_URL}framework/framework.html`} target="_blank" rel="noreferrer"><CircleHelp size={17}/>产品说明<ArrowRight size={14}/></a><div className="demo-label"><span/>Neon 数据库 · 实时同步</div></div>
    </aside>
    <div className="workspace">
      <header className="topbar"><div><span className="breadcrumb">青禾水果店</span><ChevronRight size={13}/><span>{tabTitle}</span></div><div className="date-status"><span className={`status-dot ${snapshot.source==='neon'?'':'offline'}`}/>{loading?'读取数据…':snapshot.source==='neon'?'Neon 数据库已连接':'数据库未连接'}<span className="top-date" title="按上海时区显示的当天日期">{todayText}</span></div></header>
      <main className="main-grid">
        <div className="main-column">
          <div className="page-title"><div><div className="eyebrow">QINGHE FRUIT MARKET <span>实时经营数据</span></div><h1>{tabTitle}<span className="title-period">.</span></h1><p>{tab==='today'?'看清每一批水果，安排今天的售价和明天的进货。':tab==='chain'?'选品、投放、获客、客服、交易、库存，一条链路六个节点。':tab==='data'?'实时查看 Neon 底表；选品、投放、客群、客服四张配置表可以在这里改，先预览再确认写入。':tab==='inventory'?'按批次看数量、品质与剩余可售时间；在途订货和到货入批都在这里录入。':tab==='sales'?'上传售货单或销售汇总，核对后保存，再预览并写入实际流水；保存只是录入记录，不影响预测。':'记录当前会话采用的方案，用实际经营结果复盘。'}</p></div>{tab!=='history'&&<button className="quiet-button" onClick={()=>setShowSettings(true)}><Settings2 size={15}/>预算 ¥{budget.toLocaleString()}</button>}</div>
          {(tab==='today'||tab==='inventory')&&<DataStatus snapshot={snapshot} loadedAt={loadedAt} loading={loading} decision={decision} decisionLoading={decisionLoading} blocked={blocked}/>}
          {(tab==='today'||tab==='inventory')&&<div className="scenario-strip"><div><span className="scenario-icon"><RefreshCw size={15} className={loading?'spin':''}/></span><span>经营情景</span></div><select aria-label="经营情景" value={scenario} disabled={chatBusy} onChange={e=>setScenario(e.target.value as Scenario)}>{scenarios.map(s=><option value={s.id} key={s.id}>{s.label}</option>)}</select><span className="scenario-description">{currentScenario.detail}</span></div>}
          {tab==='today' && <div className="chain-strip"><span className="chain-strip-label">全链路</span>{['选品','投放','获客','客服','交易','库存'].map(label => <button key={label} className={label==='交易'||label==='库存'?'deep':''} onClick={()=>setTab('chain')}>{label}</button>)}<button onClick={()=>setTab('chain')}>看六节点<ArrowRight size={12}/></button></div>}
          {tab==='today' && <>
            {/* 01 今日重点：先给结论、摘要和主要动作，鲜度日历和计算证据在后面 */}
            <section className="today-focus">
              <div className="focus-head">
                <div className="focus-title">
                  <span className="section-number">01</span>
                  <div>
                    <h2>今日重点</h2>
                    <p>{blocked ? '库存工具失败：价格和补货暂停，先核对库存。' : decision ? decision.decision.headline : plan.recommendation}</p>
                    <small>{leverSummary(levers)} · 预算 ¥{budget.toLocaleString()} · 情景 {currentScenario.label}</small>
                  </div>
                </div>
                <div className="focus-actions">
                  <button className="primary-button" disabled={saving||loading||blocked||snapshot.source!=='neon'} onClick={()=>void adopt()}>{saving?<RefreshCw size={16} className="spin"/>:<Check size={16}/>}采用{decision&&!manual&&decision.source==='deepseek'?' AI 建议的方案':'本次方案'}</button>
                  <button className="quiet-button" disabled={chatBusy} onClick={()=>void send(`你为什么选这个方案（${currentProduct.name}${selectedBatch ? ` · 批次 ${selectedBatch}` : ''}，${leverSummary(levers)}，预算 ¥${budget}，情景 ${currentScenario.label}）？比较了哪些做法，为什么不选另一种？`)}>问助手：为什么这么定<ArrowRight size={14}/></button>
                </div>
              </div>
              <div className="metrics">
                <div><span>当前在库</span><strong>{totalStock}<small>盒</small></strong><p>{snapshot.products.length} 个品类 · {snapshot.batches.length} 个批次 · {snapshot.products.map(p=>`${p.name} ${snapshot.batches.filter(b=>b.productId===p.id).reduce((sum,b)=>sum+b.quantity,0)}`).join(' / ')}</p></div>
                <div><span>今天到期</span><strong className="urgent-number">{priority.reduce((s,p)=>s+p.quantity,0)}<small>盒</small></strong><p>蓝莓旧批 · 优先销售</p></div>
                <div><span>预计今日销售额<small className="estimate-tag">估算</small></span><strong>{blocked?'—':`¥${money(plan.estimatedTodayRevenue)}`}</strong><p>价格与预计销量联动计算</p></div>
                <div><span>明日新增采购</span><strong>{blocked?'—':`¥${money(plan.purchaseAmount)}`}</strong><p>{blocked?'暂停建议':`${nowRestock} 盒 · 已扣除在途货`}</p></div>
              </div>
            </section>
            <section className="sales-entry-banner"><span className="sales-banner-icon"><ScanLine size={25}/></span><div><span>今日销售录入</span><strong>{actualSales.amount===null?'还没录入今天的销售数据':`¥${money(actualSales.amount)}`}</strong><p>{salesBannerNote(actualSales)}</p></div><button onClick={()=>setTab('sales')}><Upload size={16}/>{actualSales.amount===null?'上传售货单':'管理销售记录'}<ArrowRight size={16}/></button></section>
            <AiDecisionCard decision={decision} loading={decisionLoading&&!blocked} blocked={blocked} manual={manual} plan={plan} levers={levers} candidates={candidates} onRestore={restoreAi} onAsk={()=>void send(`你为什么选这个方案（${currentProduct.name}${selectedBatch ? ` · 批次 ${selectedBatch}` : ''}，${leverSummary(levers)}，预算 ¥${budget}，情景 ${currentScenario.label}）？比较了哪些做法，为什么不选另一种？`)}/>

            {scenario!=='base' && !blocked && <div className="change-line"><RefreshCw size={14}/><span>{currentScenario.detail}。{scenario==='new-order'?`明日新增采购从 ${beforeRestock} 盒调整为 ${nowRestock} 盒。`:scenario==='market-drop'?`旧批蓝莓建议价从 ¥${money(lastDayBlueberry(baseline)?.suggestedPrice ?? 0)} 调整为 ¥${money(lastDayBlueberry(plan)?.suggestedPrice ?? 0)}。`:'蓝莓样本不足，补货已取消额外缓冲。'}</span></div>}
            <div className="section-heading decision-title"><div><span className="section-number">02</span><h2>今天怎么卖，明天怎么进</h2></div><div className="strategy-picker">{(['steady','balanced','clearance'] as const).map(s=><button className={strategy===s?'selected':''} onClick={()=>chooseLevers({pricing:s})} key={s}>{strategyNames[s]}</button>)}</div></div>
            <div className="demand-control"><span>明日散客需求情景</span><select aria-label="明日需求情景" value={demandLevel} disabled={chatBusy} onChange={e=>chooseLevers({demandLevel:e.target.value as DemandLevel})}><option value="low">需求偏低</option><option value="base">基准需求</option><option value="high">需求偏高</option></select><span>明日缓冲</span><select aria-label="明日缓冲" value={bufferPct} disabled={chatBusy} onChange={e=>chooseLevers({bufferPct:Number(e.target.value)})}>{!bufferOptions.includes(bufferPct as 0 | 0.08 | 0.15)&&<option value={bufferPct}>{leverBufferLabel(bufferPct)}</option>}{bufferOptions.map(value=><option key={value} value={value}>{leverBufferLabel(value)}</option>)}</select><small>已确认订单不随情景减少</small></div>
            <div className="lever-note">{manual&&decision?.source==='deepseek'
              ?<span className="lever-manual">已手动调整 AI 建议（AI 原本选的是 {leverSummary(decision.decision.levers)}）<button onClick={restoreAi}>恢复 AI 建议</button></span>
              :decision?.source==='deepseek'
                ?<span className="lever-ai"><Sparkles size={12}/>AI 选择了：{leverSummary(levers)}。三个下拉都可以手动改。</span>
                :decision
                  ?<span className="lever-rules"><Sparkles size={12}/>{decision.decision.warnings[0] ?? 'AI 未连接。'}当前：{leverSummary(levers)}。三个下拉都可以手动改。</span>
                  :null}</div>
            <div className={`decision-grid ${blocked?'suspended':''}`}>
              <section className="decision-card"><div className="card-title"><span className="card-icon"><ShoppingBag size={18}/></span><div><h3>今日定价卡</h3><p>{monthDay(plan.date)} · 先卖临期批次</p></div><span className="unit-label">元 / 盒</span></div><div className="pricing-list">{pricingGroups.map(group=><div className={`pricing-group ${group.rows.length?'':'is-empty'}`} key={group.productId}>{group.rows.length?group.rows.map(r=><div className="pricing-item" key={r.batchId}><div><strong>{r.name}<span className={r.daysLeft===0?'batch-tag urgent':'batch-tag'}>{r.daysLeft===0?'临期':r.ageDays===0?'新批':'旧批'}</span></strong><small>{r.batchId} · 剩 {r.quantity} 盒</small></div><div className="price-change">{r.suggestedPrice!==r.currentPrice && <del>¥{money(r.currentPrice)}</del>}<strong>{blocked?'—':`¥${money(r.suggestedPrice)}`}</strong></div></div>):<p>{group.name}今天没有在库批次</p>}</div>)}</div><div className="purchase-total"><span>预计今日销售额<small>{blocked?'价格和销量待确认':`预计毛利 ¥${money(plan.estimatedTodayGrossProfit)} · 到期余货 ${plan.expiryRemaining} 盒`}</small></span><strong>{blocked?'—':`¥${money(plan.estimatedTodayRevenue)}`}</strong></div><div className="card-foot">今天到期的余货，不能留作明日销售。</div></section>
              <section className="decision-card restock-card"><div className="card-title"><span className="card-icon"><Package size={18}/></span><div><h3>次日补货卡</h3><p>{monthDay(plan.nextDate)} · 扣除余货与在途</p></div><span className="unit-label">盒</span></div><div className="restock-list">{plan.restock.map(r=><div key={r.productId} className="restock-item"><div className="restock-line"><strong>{r.name}</strong><span>建议新增 <b>{blocked?'—':r.suggestedQuantity}</b> 盒</span></div><div className="demand-bar"><span style={{width:`${Math.min(100,100*r.usableCarryover/Math.max(1,r.demandBase))}%`}}/><i style={{width:`${Math.min(100,100*r.incoming/Math.max(1,r.demandBase))}%`}}/></div><p>预计需求 {r.demandLow}–{r.demandHigh} <span>·</span> 适销余货 {r.usableCarryover} <span>·</span> 在途 {r.incoming}</p><p className="restock-formula">{r.selectedDemand} 需求 + {r.safetyBuffer} 缓冲 − {r.usableCarryover} 余货 − {r.incoming} 在途{r.desiredQuantity!==r.suggestedQuantity?' · 预算或容量限制':''}</p>{r.confirmedOrders>0 && <small className="order-note">含新鲜批次团购 {r.confirmedOrders} 盒，另检查品质缺口</small>}</div>)}</div><div className="purchase-total"><span>新增采购合计<small>预算 ¥{budget.toLocaleString()}</small></span><strong>{blocked?'—':`¥${money(plan.purchaseAmount)}`}</strong></div><div className="card-foot"><p className="buffer-note">全局缓冲 {leverBufferLabel(bufferPct)}{bufferExceptions.length ? `；${bufferExceptions.join('、')}因样本不足实际为 0%` : '，各品类按同一比例'}。</p>需求区间为预测估算；采购量不小于零，另检查品质与预算。</div></section>
            </div>
            <p className="adopt-note"><Check size={15}/>{decision&&!manual&&decision.source==='deepseek'?'AI 选择的杠杆，两张卡来自同一轮计算':'两张卡来自同一轮计算'}。方案在顶部“采用”，记录里的参数和计算结果不会随配置变化。</p>
            <FreshnessBoard snapshot={snapshot} plan={plan} productId={productId} selectedBatch={selectedBatch} blocked={blocked} loadedAt={loadedAt} onSelect={(product,batch)=>{setProductId(product);setSelectedBatch(selectedBatch===batch?null:batch);}} onOpen={()=>document.querySelector('.batch-section')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'})}/>
            <section className="batch-section">
              <div className="section-heading"><div><span className="section-number">03</span><h2>批次价格与依据</h2></div><span className="subtle">按新鲜度与剩余可售时间</span></div>
              <div className="product-tabs">{snapshot.products.map(p=><button onClick={()=>{setProductId(p.id);setSelectedBatch(null);}} className={productId===p.id?'selected':''} key={p.id}>{p.name}<small>{snapshot.batches.filter(b=>b.productId===p.id).reduce((s,b)=>s+b.quantity,0)} 盒</small></button>)}<span>{currentProduct.spec}</span></div>
              <BatchStockStrip snapshot={snapshot} plan={plan} productId={productId} selectedBatch={selectedBatch} onSelect={(product,batch)=>{setProductId(product);setSelectedBatch(batch);}}/>
              <details className="batch-details" onToggle={event=>setBatchOpen(event.currentTarget.open)}><summary>展开批次价格曲线与计算依据</summary>{batchOpen&&<div className="chart-layout stock-layout"><div>{blocked?<div className="chart-unavailable">库存工具失败，暂停价格曲线与建议</div>:<Suspense fallback={<div className="chart-unavailable">加载批次价格曲线…</div>}><PriceChart snapshot={snapshot} plan={plan} productId={productId}/></Suspense>}<p className="chart-caption">今天为建议价格；其余日期为按货龄推算的建议价。</p></div><div className="batch-inspector stock-inspector">{todayRows.map(r=><BatchStockCard key={r.batchId} row={r} chosen={selectedBatch===r.batchId} blocked={blocked} onClick={()=>setSelectedBatch(selectedBatch===r.batchId?null:r.batchId)}/>)}<div className="inspector-note"><ArrowDownRight size={14}/>先卖旧批，新批保留合理售价</div></div></div>}</details>
            </section>
            <section className="sales-trend-section"><div className="section-heading"><div><span className="section-number">04</span><h2>最近七天，生意怎么样</h2></div><span className="subtle">近七日销量 × 当日售价</span></div><div className="sales-trend"><div className="trend-total"><span>近7日销售额</span><strong>¥{money(recentRevenue.reduce((s,r)=>s+r.value,0))}</strong><p>录入的实际销售单独保存，可交给 AI 对照复盘。</p><button className="quiet-button" onClick={()=>setTab('sales')}>录入实际销售<ArrowRight size={14}/></button></div><div className="revenue-bars" role="img" aria-label={recentRevenue.map(r=>`${r.date} 销售额${money(r.value)}元`).join('；')}>{recentRevenue.map((r,i)=><div className={i===recentRevenue.length-1?'latest':''} key={r.date}><span className="bar-value">¥{Math.round(r.value).toLocaleString()}</span><i style={{height:`${35+90*r.value/recentMax}px`}}/><small>{r.date.slice(5).replace('-','/')}</small></div>)}</div></div></section>
            <section className="comparison"><div className="section-heading"><div><span className="section-number">05</span><h2>不同做法，有什么取舍</h2></div><span className="subtle">预测估算，不保证收益</span></div><div className="table-scroll"><table><thead><tr><th>经营做法</th><th>预计销售额</th><th>历史成本毛利</th><th>临期剩余</th><th>次日采购</th></tr></thead><tbody>{allPlans.map(p=><tr className={p.strategy===strategy?'selected':''} key={p.strategy}><td><button onClick={()=>chooseLevers({pricing:p.strategy})}>{strategyNames[p.strategy]}{p.strategy===strategy&&<span>{decision&&!manual&&decision.source==='deepseek'?'AI 选择':'当前'}</span>}</button></td><td>{blocked?'—':`¥${money(p.estimatedTodayRevenue)}`}</td><td>{blocked?'—':`¥${money(p.estimatedTodayGrossProfit)}`}</td><td>{blocked?'—':`${p.expiryRemaining} 盒`}</td><td>{blocked?'—':`¥${money(p.purchaseAmount)}`}</td></tr>)}</tbody></table></div><p className="footnote">{plan.warnings.join(' ')} 毛利按已发生的采购成本计算，不能仅因此否决旧货出清。</p></section>
          </>}
          {tab==='chain' && <ChainWorkspace snapshot={snapshot} plan={plan} scenario={scenario} refreshKey={configVersion} chatBusy={chatBusy} onAsk={text=>{void send(text);}} onGoToday={()=>setTab('today')} onEditConfig={()=>{setDataTableRequest({name:'catalog_candidates',nonce:Date.now()});setTab('data');}} blocked={blocked}/>}
          {tab==='data' && <DataWorkspace sessionId={sessionId} tableRequest={dataTableRequest} onConfigChanged={()=>{setConfigVersion(v=>v+1);setDataVersion(v=>v+1);}}  onGoSales={()=>setTab('sales')} onAsk={text=>{void send(text);}}/>}
          {tab==='inventory' && <><section className="restock-banner"><span className="restock-banner-icon"><Package size={24}/></span><div><h2>补货到了吗？在这里记一笔</h2><p>订了货还没到，记「在途订货」，次日补货卡会自动扣掉，不会重复建议进货；货已到店，记「到货入批」，生成新批次进入今日定价。</p></div><button className="primary-button" onClick={()=>setShowRestock(true)}><Package size={15}/>录入补货 / 到货<ArrowRight size={14}/></button></section><FreshnessBoard snapshot={snapshot} plan={plan} productId={productId} selectedBatch={selectedBatch} blocked={blocked} loadedAt={loadedAt} onSelect={(product,batch)=>{setProductId(product);setSelectedBatch(selectedBatch===batch?null:batch);}} onOpen={()=>setTab('today')}/><section className="inventory-table"><div className="section-heading"><div><span className="section-number">01</span><h2>批次明细</h2></div><span className="subtle">数量、品质与可售时间</span></div><div className="table-scroll"><table><thead><tr><th>商品 / 批次</th><th>到货日</th><th>可售截止日</th><th>数量</th><th>采购成本</th><th>品质</th></tr></thead><tbody>{snapshot.batches.map(b=><tr key={b.id}><td><strong>{snapshot.products.find(p=>p.id===b.productId)?.name}</strong><small>{b.id}</small></td><td>{b.arrivedOn}</td><td>{b.sellBy}</td><td>{b.quantity} 盒</td><td>¥{money(b.cost)}/盒</td><td>{({fresh:'新鲜',good:'良好',aging:'货龄较长','last-day':'最后可售日'})[b.quality]}</td></tr>)}</tbody></table></div>{blocked ? <p className="footnote is-warn">库存查询失败：下表是上次快照{loadedAt ? `（${loadedAt} 读取）` : ''}，数量与品质待核对。</p> : <p className="footnote">批次品质与可售时间在采购前现场确认。</p>}</section><section className="batch-section inventory-chart"><div className="section-heading"><div><span className="section-number">02</span><h2>批次价格曲线与计算依据</h2></div><span className="subtle">详细核查用；今日经营页只保留结论</span></div><div className="product-tabs">{snapshot.products.map(p=><button onClick={()=>{setProductId(p.id);setSelectedBatch(null);}} className={productId===p.id?'selected':''} key={p.id}>{p.name}<small>{snapshot.batches.filter(b=>b.productId===p.id).reduce((s,b)=>s+b.quantity,0)} 盒</small></button>)}<span>{currentProduct.spec}</span></div><div className="chart-layout stock-layout"><div>{blocked?<div className="chart-unavailable">库存工具失败，暂停价格曲线与建议</div>:<Suspense fallback={<div className="chart-unavailable">加载批次价格曲线…</div>}><PriceChart snapshot={snapshot} plan={plan} productId={productId}/></Suspense>}<p className="chart-caption">今天为建议价格；其余日期为按货龄推算的建议价。</p></div><div className="batch-inspector stock-inspector">{todayRows.map(r=><BatchStockCard key={r.batchId} row={r} chosen={selectedBatch===r.batchId} blocked={blocked} onClick={()=>setSelectedBatch(selectedBatch===r.batchId?null:r.batchId)}/>)}<div className="inspector-note"><ArrowDownRight size={14}/>先卖旧批，新批保留合理售价</div></div></div></section></>}
          <div hidden={tab!=='sales'}><SalesWorkspace sessionId={sessionId} date={snapshot.store.date} records={salesRecords} loadState={salesLoad} storeCount={storeCounts?.imports} onSaved={records=>{setSalesRecords(records);setSalesLoad('ready');setDataVersion(v=>v+1);}} onReload={loadSales} onWrote={()=>{setDataVersion(v=>v+1);setConfigVersion(v=>v+1);loadSales();}}  onReview={()=>{setTab('today');void send('请读取我保存的售货单和销售汇总（注意区分已写入实际流水和只是录入记录），比较今天实际收入与系统建议，说明哪些结论有依据、哪些信息还需要补充。');}}/></div>
          <div hidden={tab!=='history'}><HistoryWorkspace records={records} loadState={recordsLoad} storeCount={storeCounts?.actions} strategyNames={strategyNames} scenarios={scenarios} money={money} onBackfill={r=>{setFeedback(r);setFeedbackRevenue('');setFeedbackWaste('');setFeedbackActions('');setFeedbackExternal('');}} onRetry={loadRecords} onNextRound={record=>{const next=nextRound(record);setNextRoundRecord(record);setNextScenario(next.scenario);setNextDemand(next.demandLevel);setNextBudget(String(next.budget));}} onReview={()=>{setTab('today');void send('请读取经营记录，结合实际执行动作与外部因素，复盘预期与实际差异，说明判断需要如何调整。');}} onGoToday={()=>setTab('today')} /></div>
          <footer className="main-footer"><span className="brand-word">鲜算</span><span>数据来自 {snapshot.source==='neon'?'Neon 数据库':'演示快照（数据库未连接）'} · {snapshot.store.date} 更新</span><a href={`${import.meta.env.BASE_URL}framework/framework.html`} target="_blank" rel="noreferrer">查看产品逻辑<ArrowRight size={12}/></a></footer>
        </div>
        <aside className="assistant-panel"><div className="assistant-header"><span className="assistant-avatar"><Sparkles size={21}/></span><div><h2>经营助手</h2><p>DeepSeek Flash · 有依据地回答</p></div><span className="assistant-online"/></div><div className="conversation"><div className="assistant-welcome"><span className="tiny-label">从你的经营问题开始</span><h3>今天，有什么拿不准？</h3><p>可以问选品、投放、获客、客服，<br/>也可以问定价、补货或库存；<br/>说出售数，助手会整理成写入提案。</p><div className="suggestions">{['今天蓝莓卖了10盒，帮我记下来','下一批进什么新品类？','300 元投放怎么花？','怎么拉新客和召回老客？','蓝莓今天怎么卖，明天进多少？'].map(t=><button disabled={chatBusy||loading} onClick={()=>void send(t)} key={t}>{t}<ArrowRight size={14}/></button>)}</div></div>{messages.map((m,i)=><div className={`chat-message ${m.role}`} key={i}>{m.role==='assistant'&&<span className="message-label"><Sparkles size={13}/>鲜算{m.result?.status==='degraded'&&<small>数据或服务有缺口</small>}</span>}<MessageText content={m.content}/>{m.result?.decision&&<div className="chat-decision"><Sparkles size={12}/><span>AI 决策：{m.result.decision.decision.headline}<small>{leverSummary(m.result.decision.decision.levers)} · 已应用到决策卡</small></span></div>}{m.result?.proposals?.map(proposal=><WriteProposalCard key={proposal.id} proposal={proposal} sessionId={sessionId} disabled={chatBusy||loading} onCommitted={()=>{setNotice('已写入实际数据，预测会使用新的流水。');setDataVersion(v=>v+1);setConfigVersion(v=>v+1);}} />)}{m.result?.traces.length?<TraceList traces={m.result.traces}/>:null}</div>)}{chatBusy&&<div className="chat-progress"><span className="thinking-dots"><i/><i/><i/></span>正在理解问题、查询数据…<small>完成后会显示工具参数与结果</small></div>}<div ref={chatEnd}/></div><form className="chat-form" onSubmit={e=>{e.preventDefault();void send();}}><textarea aria-label="向经营助手提问" placeholder="比如：明天少进一点，会缺货吗？" value={input} disabled={chatBusy||loading} onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send();}}}/><div><span><CornerDownLeft size={11}/>发送 · Shift + Enter 换行</span><button aria-label="发送问题" type="submit" disabled={!input.trim()||chatBusy||loading}><Send size={16}/></button></div></form><div className="assistant-disclaimer"><span/>建议需确认；写入要店主核对变更并确认后才落库</div></aside>
      </main>
    </div>
    <nav className="mobile-actions" aria-label="移动端快捷操作"><button className="primary-button" disabled={saving||loading||blocked||snapshot.source!=='neon'} onClick={()=>void adopt()}>{saving?<RefreshCw size={15} className="spin"/>:<Check size={15}/>}采用{decision&&!manual&&decision.source==='deepseek'?' AI 建议':''}方案</button><button className="quiet-button" onClick={()=>{document.querySelector('.assistant-panel')?.scrollIntoView({behavior:'smooth',block:'start'});const textarea=document.querySelector<HTMLTextAreaElement>('.chat-form textarea');if(textarea&&!textarea.disabled){textarea.focus();textarea.scrollIntoView({behavior:'smooth',block:'center'});}}}>问助手<ArrowRight size={14}/></button></nav>
    {notice && <div role="status" className="toast">{notice}<button aria-label="关闭提示" onClick={()=>setNotice('')}><X size={15}/></button></div>}
    {showSettings&&<div className="modal-backdrop" onClick={()=>setShowSettings(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={()=>setShowSettings(false)}><X size={20}/></button><h2 id="settings-title">经营约束</h2><p>调整预算后，两张决策卡会同时重算。</p><form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);setBudget(Math.max(0,Math.min(100000,Number(form.get('budget')))));setShowSettings(false);}}><label>次日采购预算（元）<input name="budget" type="number" min="0" max="100000" step="0.01" defaultValue={budget} required/></label><div className="constraint-info"><span>仓储容量</span><strong>240 盒</strong><span>订货周期</span><strong>次日上午到货</strong></div><button className="primary-button">保存并重算<RefreshCw size={15}/></button></form></section></div>}
    {feedback&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="feedback-title"><button className="modal-close" aria-label="关闭" onClick={()=>setFeedback(null)}><X size={20}/></button><h2 id="feedback-title">回填实际经营结果</h2><p>方案已保存原定价格与采购量；请说明实际执行是否有变化。</p><form onSubmit={e=>{e.preventDefault();void saveFeedback();}}><label>实际销售额（元）<input type="number" min="0" max="1000000" step="0.01" value={feedbackRevenue} onChange={e=>setFeedbackRevenue(e.target.value)} required/></label><label>实际报损（盒）<input type="number" min="0" max="10000" step="1" value={feedbackWaste} onChange={e=>setFeedbackWaste(e.target.value)} required/></label><label>实际做了什么 / 和方案哪里不同（执行偏差）<textarea value={feedbackActions} onChange={e=>setFeedbackActions(e.target.value)} placeholder="例如：旧批按建议价销售，新批未改价；实际只进了10盒。" maxLength={1000} required/></label><label>外部因素（天气、活动、施工等，可留空）<textarea value={feedbackExternal} onChange={e=>setFeedbackExternal(e.target.value)} placeholder="例如：下午下雨，门口施工，散客比预期少。" maxLength={1000}/></label><button className="primary-button" disabled={saving}>{saving?'保存中…':'保存并让助手复盘'}<ArrowRight size={15}/></button></form></section></div>}
    {nextRoundRecord&&<div className="modal-backdrop" onClick={()=>setNextRoundRecord(null)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="next-round-title" onClick={e=>e.stopPropagation()}><button className="modal-close" aria-label="关闭" onClick={()=>setNextRoundRecord(null)}><X size={20}/></button><h2 id="next-round-title">按已核实结果进入下一轮</h2><p>这条记录的计划值、实际值和差异如下。确认后用这个情景和预算进入下一轮，不会改动历史记录。</p><div className="next-round-summary"><div>计划值<strong>¥{money(nextRoundRecord.plan.estimatedTodayRevenue)}</strong></div><div>实际值<strong>¥{money(nextRoundRecord.actuals?.revenue ?? 0)}</strong></div><div>差异<strong className={((nextRoundRecord.actuals?.revenue ?? 0)-nextRoundRecord.plan.estimatedTodayRevenue)<0?'negative':'positive'}>{((nextRoundRecord.actuals?.revenue ?? 0)-nextRoundRecord.plan.estimatedTodayRevenue)>=0?'+':'-'}¥{money(Math.abs((nextRoundRecord.actuals?.revenue ?? 0)-nextRoundRecord.plan.estimatedTodayRevenue))}</strong></div></div><ul className="next-round-uses">{nextRound(nextRoundRecord).uses.map(item=><li key={item}>{item}</li>)}</ul><form onSubmit={e=>{e.preventDefault();confirmNextRound();}}><label>下一轮情景<select value={nextScenario} onChange={e=>setNextScenario(e.target.value as Scenario)}>{scenarios.map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</select></label><label>需求情景<select value={nextDemand} onChange={e=>setNextDemand(e.target.value as DemandLevel)}><option value="low">需求偏低</option><option value="base">基准需求</option><option value="high">需求偏高</option></select></label><label>采购预算（元）<input type="number" min="0" max="100000" step="0.01" value={nextBudget} onChange={e=>setNextBudget(e.target.value)} required/></label><button className="primary-button" disabled={saving}>确认并进入下一轮<ArrowRight size={15}/></button></form><p className="next-round-note">{nextRound(nextRoundRecord).note}</p></section></div>}
    {showRestock&&<RestockEntry sessionId={sessionId} snapshot={snapshot} onCommitted={(message)=>{setDataVersion(v=>v+1);setConfigVersion(v=>v+1);setNotice(message ?? '补货已写入，库存与补货建议已更新。');}} onClose={()=>setShowRestock(false)}/>}
  </div>;
}
