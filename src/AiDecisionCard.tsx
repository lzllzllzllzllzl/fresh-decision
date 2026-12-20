import { useMemo, useState } from 'react';
import { Check, ChevronDown, MessageCircle, RotateCcw, Sparkles, X } from 'lucide-react';
import { bufferLabel, candidateId, demandLabels, leverSummary, pricingLabels } from './lib/decision';
import type { DailyPlan, DecisionResult, PlanCandidate, PlanLevers } from './lib/types';

const money = (value: number) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const confidenceLabels = { high: '把握较高', medium: '把握一般', low: '把握较低' } as const;

type Props = {
  decision: DecisionResult | null;
  loading: boolean;
  blocked: boolean;
  manual: boolean;
  plan: DailyPlan;
  levers: PlanLevers;
  candidates: PlanCandidate[];
  onRestore: () => void;
  onAsk: () => void;
};

/** AI 经营决策卡：AI 在候选里选了什么、为什么、要观察什么；展开能看到引擎算出的全部候选。 */
export default function AiDecisionCard({ decision, loading, blocked, manual, plan, levers, candidates, onRestore, onAsk }: Props) {
  const [showEvidence, setShowEvidence] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const d = decision?.decision ?? null;
  const aiActive = !!d && decision?.source === 'deepseek';
  const currentId = candidateId(levers);
  const expiring = plan.pricing.filter(row => row.daysLeft === 0).reduce((sum, row) => sum + row.quantity, 0);

  const headline = manual ? `已手动调整：${leverSummary(levers)}` : d ? d.headline : expiring ? `今天先处理 ${expiring} 盒今天到期的货` : '今天没有到期批次，按建议价销售';
  const reason = manual ? plan.recommendation : d ? d.reason : plan.recommendation;
  const watch = manual ? '你改了杠杆，下面两张决策卡按你的选择重新计算。' : d ? d.watch || plan.warnings[0] : '采购前请现场确认批次品质，需求区间为预测估算。';
  // 规则建议分两种：没配模型（未连接），或模型这次没完成决策（超时、没正文、选择无效）
  const disconnected = /未连接/.test(d?.warnings[0] ?? '') || !d;
  const source = loading ? `DeepSeek 正在比较 ${candidates.length || 27} 种做法…`
    : !d ? '决策暂时不可用 · 以下为规则计算'
    : decision?.source === 'deepseek' ? `DeepSeek · 比较了 ${candidates.length} 种做法 · ${((decision?.elapsedMs ?? 0) / 1000).toFixed(1)} 秒`
    : disconnected ? '规则建议 · AI 未连接' : '规则建议 · AI 本次未完成决策';

  const rows = useMemo(() => {
    if (!d) return candidates;
    const rejectedIds = new Set(d.rejected.map(item => item.choiceId));
    const rank = (candidate: PlanCandidate) => candidate.id === d.choiceId ? 0 : rejectedIds.has(candidate.id) ? 1 : 2;
    return [...candidates].sort((a, b) => rank(a) - rank(b) || a.expiryRemaining - b.expiryRemaining || b.estimatedTodayGrossProfit - a.estimatedTodayGrossProfit);
  }, [candidates, d]);
  const visibleRows = showAll ? rows : rows.slice(0, 8);
  const changed = d ? { pricing: levers.pricing !== d.levers.pricing, bufferPct: levers.bufferPct !== d.levers.bufferPct, demandLevel: levers.demandLevel !== d.levers.demandLevel } : { pricing: false, bufferPct: false, demandLevel: false };

  return <section className={`brief ai-brief ${blocked ? 'blocked' : ''}`}>
    <div className="brief-heading">
      <span className="ai-label"><Sparkles size={15} />AI 经营决策</span>
      <span className={`brief-source ${loading ? 'is-loading' : ''}`}>{loading && <Sparkles size={11} className="spin" />}{source}</span>
    </div>
    <h2>{blocked ? '库存查询失败，请先确认库存' : headline}</h2>
    <p>{blocked ? '库存事实尚未确认，AI 不会在缺失库存时做决策；今日定价与次日采购建议已暂停。' : reason}</p>
    {!blocked && <div className="ai-levers">
      <span className={`ai-lever ${changed.pricing ? 'changed' : ''}`}><small>让价力度</small>{pricingLabels[levers.pricing]}</span>
      <span className={`ai-lever ${changed.bufferPct ? 'changed' : ''}`}><small>明日缓冲</small>{bufferLabel(levers.bufferPct)}</span>
      <span className={`ai-lever ${changed.demandLevel ? 'changed' : ''}`}><small>需求情景</small>{demandLabels[levers.demandLevel]}</span>
      {aiActive && !manual && <span className={`ai-confidence ${d?.confidence ?? 'medium'}`}>{confidenceLabels[d?.confidence ?? 'medium']}</span>}
      {manual && d && decision?.source === 'deepseek' && <button className="ai-restore" onClick={onRestore}><RotateCcw size={12} />恢复 AI 建议</button>}
    </div>}
    {aiActive && !manual && d && d.actions.length > 0 && <ul className="ai-actions">{d.actions.map((action, index) => <li key={index}><Check size={12} />{action}</li>)}</ul>}
    {d && d.warnings.length > 0 && !manual && <p className="ai-warnings">{d.warnings.join(' ')}</p>}
    <div className="brief-bottom">
      <span><span className="status-dot" />{blocked ? '待核对库存' : watch}</span>
      {!blocked && <div className="ai-brief-actions">
        <button onClick={() => setShowEvidence(value => !value)} aria-expanded={showEvidence}><ChevronDown size={13} className={showEvidence ? 'open' : ''} />看看依据</button>
        <button onClick={onAsk}><MessageCircle size={13} />问助手为什么</button>
      </div>}
    </div>
    {showEvidence && !blocked && <div className="ai-evidence">
      <p className="ai-evidence-intro">{d ? (decision?.source === 'deepseek'
        ? `引擎先算出 ${candidates.length} 种做法，AI 选了「${leverSummary(d.levers)}」${d.choiceId ? '' : '（缓冲不在三档里，按它给的数值计算）'}。`
        : `AI ${disconnected ? '未连接' : '本次未完成决策'}：下面是引擎算出的 ${candidates.length} 种做法，当前按「${leverSummary(d.levers)}」。`) : `引擎算出的 ${candidates.length} 种做法，当前按「${leverSummary(levers)}」。`}</p>
      {d && d.rejected.length > 0 && <ul className="ai-rejected">{d.rejected.map(item => <li key={item.choiceId}><X size={11} />没选「{leverSummary(candidates.find(candidate => candidate.id === item.choiceId)?.levers ?? d.levers)}」：{item.why}</li>)}</ul>}
      <div className="ai-evidence-scroll"><table className="ai-evidence-table">
        <thead><tr><th>让价力度</th><th>明日缓冲</th><th>需求情景</th><th>预计销售额</th><th>毛利</th><th>到期余货</th><th>采购额</th><th>缺货风险</th><th>明日余量</th><th /></tr></thead>
        <tbody>{visibleRows.map(candidate => {
          const chosen = d?.choiceId === candidate.id;
          const current = currentId === candidate.id;
          return <tr key={candidate.id} className={`${chosen ? 'chosen' : ''} ${current ? 'current' : ''}`}>
            <td>{pricingLabels[candidate.levers.pricing]}</td><td>{bufferLabel(candidate.levers.bufferPct)}</td><td>{demandLabels[candidate.levers.demandLevel]}</td>
            <td>¥{money(candidate.estimatedTodayRevenue)}</td><td>¥{money(candidate.estimatedTodayGrossProfit)}</td><td>{candidate.expiryRemaining} 盒</td>
            <td>¥{money(candidate.purchaseAmount)}</td><td>{candidate.shortageRisk} 盒</td><td>{candidate.leftover} 盒</td>
            <td>{chosen ? <span className="ai-tag">{aiActive ? 'AI 选择' : '规则建议'}</span> : current ? <span className="ai-tag current">当前</span> : null}</td>
          </tr>;
        })}</tbody>
      </table></div>
      {rows.length > 8 && <button className="ai-show-all" onClick={() => setShowAll(value => !value)}>{showAll ? '收起' : `展开全部 ${rows.length} 种`}</button>}
      {decision?.trace && <details className="summary-evidence"><summary>AI 决策的调用记录 · {decision.trace.ok ? '完成' : '未完成'} · {decision.trace.durationMs}ms</summary>
        <div className="trace-data"><strong>参数</strong><pre>{JSON.stringify(decision.trace.arguments, null, 2)}</pre><strong>结果</strong><pre>{JSON.stringify(decision.trace.result, null, 2)}</pre></div>
      </details>}
    </div>}
  </section>;
}
