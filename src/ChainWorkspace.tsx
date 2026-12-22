import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Megaphone, MessageCircle, Package, PencilLine, RefreshCw, ShoppingBag, Sparkles, Users, Workflow } from 'lucide-react';
import type { DailyPlan, Scenario, Snapshot } from './lib/types';
import { buildActionPlan } from './lib/actions';
import ChainActionPlan from './ChainActionPlan';
import {
  answerService,
  planPromotion,
  recommendAssortment,
  staticChainConfig,
  suggestAcquisition,
  summarizeSelection,
  type AcquisitionPlan,
  type PromotionObjective,
  type PromotionPlan,
  type SelectionPlan,
  type ServiceAnswer,
  type ServicePolicy,
} from './lib/chain';

const API_BASE = (import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const money = (n: number) => n.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type ChainData = {
  selection: SelectionPlan;
  promotion: PromotionPlan;
  acquisition: AcquisitionPlan;
  service: { policies: ServicePolicy[]; sample: ServiceAnswer };
  source: 'neon' | 'local-demo';
  backend: 'neon' | 'static';
  asOf: string;
};

const stageMeta = [
  { id: 'selection', label: '选品', detail: '下一批进什么', icon: ShoppingBag },
  { id: 'promotion', label: '投放', detail: '推广预算怎么花', icon: Megaphone },
  { id: 'acquisition', label: '获客', detail: '新客与召回', icon: Users },
  { id: 'service', label: '客服', detail: '政策与售后', icon: MessageCircle },
  { id: 'transaction', label: '交易', detail: '今日定价', icon: Sparkles },
  { id: 'inventory', label: '库存', detail: '次日补货', icon: Package },
] as const;

export default function ChainWorkspace({ snapshot, plan, scenario, refreshKey = 0, chatBusy, blocked = false, onAsk, onGoToday, onEditConfig }: {
  snapshot: Snapshot;
  plan: DailyPlan;
  scenario: Scenario;
  refreshKey?: number;
  chatBusy: boolean;
  onAsk: (question: string) => void;
  onGoToday: () => void;
  onEditConfig?: () => void;
  /** 库存工具失败：交易与库存节点暂停，其余节点不受影响。 */
  blocked?: boolean;
}) {
  const [response, setResponse] = useState<{ key: string; data: ChainData | null } | null>(null);
  const [selectionBudget, setSelectionBudget] = useState(300);
  const [promotionBudget, setPromotionBudget] = useState(300);
  const [objective, setObjective] = useState<PromotionObjective>('revenue');
  const [serviceQuestion, setServiceQuestion] = useState('顾客说蓝莓坏了怎么赔？');
  const [serviceAnswer, setServiceAnswer] = useState<ServiceAnswer | null>(null);
  const requestKey = `${scenario}:${selectionBudget}:${promotionBudget}:${objective}:${refreshKey}`;

  const fallback = useMemo<ChainData>(() => ({
    selection: recommendAssortment(snapshot, staticChainConfig(), { budget: selectionBudget }),
    promotion: planPromotion(snapshot, staticChainConfig(), { budget: promotionBudget, objective }),
    acquisition: suggestAcquisition(snapshot, staticChainConfig()),
    service: { policies: staticChainConfig().servicePolicies, sample: answerService('顾客说蓝莓坏了怎么赔？', staticChainConfig()) },
    source: snapshot.source,
    backend: 'static',
    asOf: snapshot.asOf,
  }), [snapshot, selectionBudget, promotionBudget, objective]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE}/api/chain?scenario=${scenario}&selectionBudget=${selectionBudget}&promotionBudget=${promotionBudget}&objective=${objective}`, { signal: controller.signal })
      .then(result => result.json())
      .then((result: ChainData) => { if (!controller.signal.aborted) setResponse({ key: requestKey, data: result?.selection ? result : null }); })
      .catch(() => { if (!controller.signal.aborted) setResponse({ key: requestKey, data: null }); });
    return () => controller.abort();
  }, [scenario, selectionBudget, promotionBudget, objective, requestKey]);

  const loading = response?.key !== requestKey;
  const view = (!loading && response?.data) || fallback;
  // 统一行动单：同一场活动只算一次成本，三笔预算分开列，并给出库存与到期时间的可行性提示。
  const actionPlan = useMemo(() => buildActionPlan({ snapshot, promotion: view.promotion, acquisition: view.acquisition, selection: view.selection, plan }), [snapshot, view.promotion, view.acquisition, view.selection, plan]);
  const serviceConfig = useMemo(() => ({ ...staticChainConfig(), servicePolicies: view.service.policies }), [view.service.policies]);
  const orderableSelection = view.selection.rows.filter(row => row.conversionKnown && row.meetsMinOrder);
  const trialNeedsCheck = view.selection.totalTrialCost > view.selection.budget || orderableSelection.length < view.selection.rows.length;
  const topSelection = view.selection.totalTrialCost > view.selection.budget ? '' : summarizeSelection(orderableSelection);
  const trialSeason = view.selection.season;
  const trialWeather = trialSeason.weather;
  const trialWeatherDays = trialWeather ? [...trialWeather.recent, ...trialWeather.forecast] : [];
  const trialWeatherAvgMax = trialWeatherDays.length ? trialWeatherDays.reduce((sum, day) => sum + day.maxC, 0) / trialWeatherDays.length : null;
  // 投放摘要：上限和已分配是两件事，订单按类型分开写（两类客单价不同，不合成一个收入数）。
  const promotionKpi = [`已分配 ¥${money(view.promotion.allocated)} / 上限 ¥${money(view.promotion.budget)}`, ...view.promotion.byOrderType.map(totals => `${totals.label} ${totals.orders} 单`)].join(' · ');
  const nodeKpi: Record<string, string> = {
    selection: topSelection || (trialNeedsCheck ? '试销条件待核对' : '暂无候选'),
    promotion: promotionKpi,
    acquisition: view.acquisition.peakDays.map(day => day.day).join('、') || '样本不足',
    service: `${view.service.policies.length} 类政策`,
    transaction: blocked ? '—' : `¥${money(plan.estimatedTodayRevenue)}`,
    inventory: blocked ? '—' : `${plan.restock.reduce((sum, row) => sum + row.suggestedQuantity, 0)} 盒`,
  };

  return <div className="chain-workspace">
    <section className="chain-map">
      <div className="chain-map-head">
        <div>
          <span className="eyebrow">FULL-CHAIN COPILOT <span>选品 → 投放 → 获客 → 客服 → 交易 → 库存</span></span>
          <h2>一条链路，六个节点</h2>
          <p>六个节点各管一件经营任务：进什么、推广怎么花、新客和召回、售后、今天怎么定价、明天进多少。数字来自确定性工具，AI 只做取舍和解释；配置参数可以在数据底表里改，写操作都要先预览再确认。</p>
        </div>
        <div className="chain-map-tools">
          {onEditConfig && <button className="chain-edit-config" onClick={onEditConfig}><PencilLine size={12} />修改配置</button>}
          <span className={`chain-backend ${view.backend === 'neon' ? 'online' : ''}`}>{view.backend === 'neon' ? 'Neon 配置表' : '本地静态配置'}</span>
        </div>
      </div>
      <div className="chain-nodes">
        {stageMeta.map(stage => {
          const Icon = stage.icon;
          const isNew = stage.id === 'selection' || stage.id === 'promotion' || stage.id === 'acquisition' || stage.id === 'service';
          return <button className={`chain-node ${isNew ? 'new' : 'deep'}`} key={stage.id} onClick={() => isNew ? document.getElementById(`chain-${stage.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : onGoToday()}>
            <span className="chain-node-top"><span className="chain-node-icon"><Icon size={17} /></span></span>
            <span className="chain-node-text"><strong>{stage.label}</strong><small>{stage.detail}</small></span>
            <span className="chain-node-kpi">{nodeKpi[stage.id]}</span>
          </button>;
        })}
      </div>
      <div className="chain-map-foot"><Workflow size={14} /><span>六个节点共用同一份 Neon 快照与工具证据；下面四张卡都可以直接问助手。</span>{blocked && <span className="chain-loading is-blocked">库存工具失败：交易与库存节点暂停，选品/投放/获客/客服不受影响</span>}{loading && <span className="chain-loading"><RefreshCw size={12} className="spin" />更新中</span>}</div>
    </section>

    <ChainActionPlan plan={actionPlan} onAsk={text => { void onAsk(text); }} />

    <div className="chain-grid">
      <section className="chain-card" id="chain-selection">
        <header className="chain-card-head">
          <span className="chain-card-icon"><ShoppingBag size={18} /></span>
          <div><h3>选品 · 下一批进什么</h3><p>先看推荐依据，再决定要不要小批试卖</p></div>
          <span className="chain-badge">试销估算</span>
        </header>
        <p className="chain-recommendation" aria-live="polite">{loading ? '正在按当前预算计算…' : view.selection.recommendation}</p>
        <div className="chain-control"><span>试销预算</span><select aria-label="选品试销预算" value={selectionBudget} onChange={event => setSelectionBudget(Number(event.target.value))}>{[200, 300, 500, 800].map(value => <option key={value} value={value}>¥{value}</option>)}</select><span className="chain-control-note">{trialNeedsCheck ? '候选成本（待核对）' : '试销成本'} ¥{money(view.selection.totalTrialCost)}</span></div>
        <p className="trial-season"><strong>{trialSeason.city} · {trialSeason.seasonLabel}（{trialSeason.date}）</strong><span>季节供给 {Math.round(trialSeason.seasonWeight * 100)}% + 本店经营 {Math.round(trialSeason.storeWeight * 100)}% + 天气最多 ±{trialSeason.weatherMaxPoints}</span><small>{trialWeather ? `近 6 天平均最高 ${trialWeatherAvgMax?.toFixed(1)}°C` : '实时天气未取到，本次未做天气调整'} · {trialSeason.seasonSource === 'neon' ? '季节分读取 Neon fruit_season_scores' : '季节分使用本地回退'}</small></p>
        <div className="chain-table-wrap"><table className="chain-table"><thead><tr><th>优先级</th><th>候选</th><th>毛利</th><th>货架期</th><th>试销</th></tr></thead><tbody>{view.selection.rows.map(row => <tr key={row.id}><td><b>#{row.rank}</b><small>{row.priorityScore} 分</small></td><td><strong>{row.name}</strong><small>{row.spec} · {row.category}</small><small>季节 {row.seasonScore} / 经营 {row.storeScore}{row.weatherPoints ? ` / 天气 ${row.weatherPoints > 0 ? '+' : ''}${row.weatherPoints}` : ''}</small></td><td>{Math.round(row.marginRatio * 100)}%<small>¥{money(row.margin)}/{row.unit}</small></td><td>{row.shelfLifeDays} 天<small>损耗 {row.lossRisk === 'low' ? '低' : row.lossRisk === 'medium' ? '中' : '高'}</small></td><td><b>{row.suggestedTrial}</b> {row.unit}<small>¥{money(row.trialCost)}{row.categoryTrend === null ? ' · 无同品类数据' : ` · 同品类 ${row.categoryTrend}×`}</small><small className={row.meetsMinOrder ? '' : 'is-alert'}>{row.conversionKnown ? `起订 ${row.minOrder} ${row.purchaseUnit}` : '缺少换算依据，未校验起订量'}{row.conversionKnown && row.purchaseUnit !== row.unit ? `（1 ${row.purchaseUnit} = ${row.unitsPerPurchaseUnit} ${row.unit}）` : ''}{row.conversionKnown && !row.meetsMinOrder ? '，低于起订量' : ''}</small></td></tr>)}</tbody></table></div>
        <details className="chain-basis trial-basis"><summary>展开看：优先级排名、季节与天气依据</summary>
          <p><strong>怎么排：</strong>优先级 = 深圳当季供给分 × 75% + 本店经营分 × 25% + 深圳天气调整（最多 ±8）。季节分每次从{trialSeason.seasonSource === 'neon' ? 'Neon 的 fruit_season_scores 表' : '本地静态映射'}读取，四季分值不同；本店经营分看参考毛利、同品类近 7 日趋势（排除缺货日）、货架期和损耗；天气取深圳近 3 天与未来 3 天（Open-Meteo），偏凉时下调西瓜、柠檬、凤梨等对温度敏感的品类，未来三天至少两天高温或明显降雨时下调短保品。预算和起订量只决定本轮试销量，不改变优先级名次。</p>
          <p>商品参数：{view.backend === 'neon' ? 'Neon 选品配置表' : '本地配置'}；在售商品销量：{view.source === 'neon' ? 'Neon 销售底表（含系统初始流水）' : '本地备用快照'}。没有深圳分品类销量和客群偏好；季节分是公开产地上市窗口的人工映射，天气调整是经营假设，均不是销量预测。</p>
          <p className="trial-weather-line">{trialWeather ? `深圳 ${trialWeather.date}：近 3 天 ${trialWeather.recent.map(day => `${day.date.slice(5)} ${day.maxC}°C/${day.minC}°C`).join('、')}；未来 3 天 ${trialWeather.forecast.map(day => `${day.date.slice(5)} ${day.maxC}°C/${day.minC}°C${day.precipitationMm > 0 ? ` 雨 ${day.precipitationMm}mm` : ''}`).join('、')}。天气来源：${trialSeason.weatherSource.title}（${trialWeather.fetchedAt.slice(0, 16).replace('T', ' ')} UTC 抓取）。` : '深圳实时天气未取到，本次未做天气调整；季节供给分和本店经营分仍生效。'}</p>
          <div className="chain-table-wrap"><table className="chain-table trial-ranking"><thead><tr><th>排名</th><th>水果</th><th>季节分</th><th>本店经营分</th><th>天气</th><th>优先级</th><th>本轮</th></tr></thead><tbody>{view.selection.ranking.map(item => <tr key={item.id} className={item.selected ? 'is-selected' : ''}><td>{item.rank === null ? '—' : `#${item.rank}`}</td><td><strong>{item.name}</strong><small>{item.category} · {item.mapped ? item.source : '未收录在季节分表'}</small></td><td>{item.seasonScore === null ? '—' : item.seasonScore}</td><td>{item.storeScore}</td><td>{item.mapped ? (trialWeather ? `${item.weatherPoints > 0 ? '+' : ''}${item.weatherPoints}` : '未调整') : '—'}</td><td><b>{item.priorityScore === null ? '—' : item.priorityScore}</b></td><td>{item.selected ? '试销' : item.mapped ? '未选' : '待补映射'}</td></tr>)}</tbody></table></div>
          {view.selection.rows.map(row => <p key={row.id}><strong>#{row.rank} {row.name}：</strong>{row.reason}</p>)}
          <p>深圳本地价格背景：{trialSeason.retailReference.title}（{trialSeason.retailReference.period}）监测均价：{Object.values(trialSeason.retailReference.fruit).map(item => `${item.category} ¥${item.pricePer500g}/500g`).join('、')}。这是监测品类月均价，只作本地参考，不直接参与评分，也不等于门店销量。</p>
        </details>
        <p className="chain-warn chain-warn-units">{view.selection.warnings.map(text => <span key={text}>{text}</span>)}</p>
        <p className="trial-review"><strong>试卖完看什么</strong> 到可售截止日记下进货数、卖出数、实收和报损。实收还没覆盖这批采购款，先不补；覆盖了，再看报损和动销决定要不要扩大。</p>
        <button className="chain-ask" disabled={chatBusy} onClick={() => onAsk(`试销预算 ${selectionBudget} 元，下一批进什么新品类？给我试销建议和理由。`)}>问助手：下一批进什么<ArrowRight size={14} /></button>
      </section>

      <section className="chain-card" id="chain-promotion">
        <header className="chain-card-head">
          <span className="chain-card-icon"><Megaphone size={18} /></span>
          <div><h3>投放 · 预算怎么花</h3><p>社区团购 / 朋友圈 / 店内试吃 / 会员召回</p></div>
          <span className="chain-badge">估算口径</span>
        </header>
        <p className="chain-recommendation">{view.promotion.recommendation}</p>
        <div className="chain-control"><span>投放预算</span><select aria-label="投放预算" value={promotionBudget} onChange={event => setPromotionBudget(Number(event.target.value))}>{[100, 300, 500, 1000].map(value => <option key={value} value={value}>¥{value}</option>)}</select><span>目标</span><select aria-label="投放目标" value={objective} onChange={event => setObjective(event.target.value as PromotionObjective)}><option value="traffic">拉客流</option><option value="revenue">做收入</option><option value="clearance">清临期</option></select></div>
        <div className="chain-budget"><span>预算上限 <b>¥{money(view.promotion.budget)}</b></span><span>已分配 <b>¥{money(view.promotion.allocated)}</b></span><span>未使用 <b>¥{money(view.promotion.unspent)}</b></span><small>{view.promotion.unspentReason}</small></div>
        {view.promotion.rows.length===0&&<p className="chain-empty">预算内没有渠道排进来。</p>}<div className="chain-table-wrap"><table className="chain-table"><thead><tr><th>渠道</th><th>花费</th><th>订单</th><th>收入</th><th>毛利</th><th>收入÷花费</th><th>毛利÷花费</th><th>净收益÷花费</th></tr></thead><tbody>{view.promotion.rows.map(row => <tr key={row.channelId}><td><strong>{row.name}</strong><small>{row.orderTypeLabel} · 客单价 ¥{money(row.avgTicket)}（{row.ticketSource}）</small><small>{row.units} × {row.unit} · 触达 {row.reach.toLocaleString('zh-CN')} · {row.reason}</small></td><td>¥{money(row.spend)}</td><td>{row.orders}<small>{row.orderTypeLabel}</small></td><td>¥{money(row.revenue)}</td><td>¥{money(row.grossProfit)}<small>净收益 ¥{money(row.netReturn)}</small></td><td>{row.revenuePerSpend}×</td><td>{row.grossPerSpend}×</td><td className={row.netPerSpend >= 0 ? 'positive' : 'negative'}>{row.netPerSpend}×</td></tr>)}</tbody></table></div>
        {view.promotion.byOrderType.length > 0 && <div className="chain-total">{view.promotion.byOrderType.map(totals => <span key={totals.orderType}><b>{totals.label}</b> {totals.orders} 单 · 花费 ¥{money(totals.spend)} · 收入 ¥{money(totals.revenue)} · 毛利 ¥{money(totals.grossProfit)} · 净收益 ¥{money(totals.netReturn)} · 净收益÷花费 {totals.netPerSpend}×</span>)}<small>两类订单客单价和履约方式不同，分开汇总，不合并成一个收入数。</small></div>}
        <details className="chain-basis"><summary>指标口径与主要假设</summary><p>三个口径：收入÷投放费 = 预计收入 ÷ 花费；毛利÷投放费 = 预计毛利 ÷ 花费；净收益÷投放费 =（预计毛利 − 花费）÷ 花费。前两个不扣投放费，只有第三个是净回报。</p>{view.promotion.assumptions.map(text => <p key={text}>{text}</p>)}<p>估算周期：{view.promotion.period}；排序依据：{view.promotion.rankingMetric}。</p></details>
        <p className="chain-warn">{view.promotion.warnings[0]}</p>
        <button className="chain-ask" disabled={chatBusy} onClick={() => onAsk(`预算 ${promotionBudget} 元，目标${view.promotion.objectiveLabel}，怎么投放到社区团购和朋友圈？给我分配和预估效果。`)}>问助手：{promotionBudget} 元怎么投<ArrowRight size={14} /></button>
      </section>

      <section className="chain-card" id="chain-acquisition">
        <header className="chain-card-head">
          <span className="chain-card-icon"><Users size={18} /></span>
          <div><h3>获客 · 客流与客群</h3><p>按 42 天日销量找销量较高的日子，再给动作</p></div>
          <span className="chain-badge">客群估算</span>
        </header>
        <div className="chain-peaks"><div><span className="tiny-label">历史销量较高日</span><strong>{view.acquisition.peakDays.map(day => day.day).join('、') || '样本不足'}</strong><small>{view.acquisition.peakDays.map(day => `${day.day}均 ${day.average} ${view.acquisition.quantityUnit}`).join(' · ')}</small><small>{view.acquisition.peakDaysBasis}</small></div><div><span className="tiny-label">经验时段</span><strong>{view.acquisition.experienceHours[0]}</strong><small>{view.acquisition.experienceHours.slice(1).join(' · ')}</small><small>{view.acquisition.hoursBasis}</small></div></div>
        <p className="chain-recommendation">{view.acquisition.recommendation}</p>
        <div className="chain-table-wrap"><table className="chain-table"><thead><tr><th>客群</th><th>动作</th><th>成本</th><th>预计成交</th><th>客单价</th><th>预计收入</th></tr></thead><tbody>{view.acquisition.actions.map(action => <tr key={action.segmentId}><td><strong>{action.segmentName}</strong><small>{action.relationShort}</small></td><td>{action.action}<small>{action.channel} · {action.reason}</small></td><td>¥{money(action.cost)}</td><td>{action.estimatedConversions} 单<small>{action.orderTypeLabel}</small></td><td>¥{money(action.avgTicket)}</td><td>¥{money(action.estimatedRevenue)}</td></tr>)}</tbody></table></div>
        <p className="chain-relations">{view.acquisition.actions.map(action => <span key={action.segmentId}><b>{action.segmentName}</b>：{action.relation}</span>)}</p>
        <p className="chain-warn">获客动作各自估算（{view.acquisition.period}），没有计入投放卡的预算和收入；各动作收入按各自客群客单价估算，订单类型不同，不相加。{view.acquisition.warnings[0]}</p>
        <button className="chain-ask" disabled={chatBusy} onClick={() => onAsk('怎么拉新客、召回老客？历史销量较高的日子在什么时候？')}>问助手：怎么拉新和召回<ArrowRight size={14} /></button>
      </section>

      <section className="chain-card" id="chain-service">
        <header className="chain-card-head">
          <span className="chain-card-icon"><MessageCircle size={18} /></span>
          <div><h3>客服 · 政策问答</h3><p>退换 / 赔付 / 储存 / 配送 / 团购 / 会员</p></div>
          <span className="chain-badge">政策原文</span>
        </header>
        <div className="chain-service-form"><input aria-label="客服问题" value={serviceQuestion} onChange={event => setServiceQuestion(event.target.value)} placeholder="比如：顾客说蓝莓坏了怎么赔？" /><button onClick={() => setServiceAnswer(answerService(serviceQuestion, serviceConfig))}>查政策</button></div>
        <div className="chain-service-answer"><span className="chain-answer-label">{serviceAnswer ? '政策匹配' : '示例'}</span><p>{(serviceAnswer ?? view.service.sample).answer}</p>{(serviceAnswer ?? view.service.sample).escalate && <small className="chain-escalate">需要升级店主处理</small>}{(serviceAnswer ?? view.service.sample).escalationSteps.length > 0 && <ol className="chain-escalation">{(serviceAnswer ?? view.service.sample).escalationSteps.map((step, index) => <li key={index}>{step}</li>)}</ol>}</div>
        <div className="chain-policy-chips">{view.service.policies.map(policy => <button key={policy.id} onClick={() => { setServiceQuestion(policy.question); setServiceAnswer(answerService(policy.question, serviceConfig)); }}>{policy.category}</button>)}</div>
        <p className="chain-warn">{(serviceAnswer ?? view.service.sample).warnings[0]}</p>
        <button className="chain-ask" disabled={chatBusy} onClick={() => { const answer = serviceAnswer ?? view.service.sample; const versions = answer.matched.map(policy => policy.policyVersion).filter(Boolean).join('、'); onAsk(`${answer.question} 请按“${answer.category}”政策回答${versions ? `（政策版本 ${versions}）` : ''}，说明赔付上限${answer.escalate ? '，并给出升级店主的流程' : ''}。`); }}>问助手：{serviceAnswer ? serviceAnswer.category : '坏果怎么赔'}<ArrowRight size={14} /></button>
      </section>
    </div>

    <section className="chain-deep">
      <div><span className="chain-deep-icon"><Sparkles size={18} /></span><div><h3>交易 + 库存：今天定价、明天补货</h3><p>今日定价卡和次日补货卡来自同一轮计算，按批次保留货龄、成本和可售时间；下面回今日经营页看完整依据。</p></div></div>
      <button className="primary-button" onClick={onGoToday}>回今日经营<ArrowRight size={15} /></button>
    </section>
  </div>;
}
