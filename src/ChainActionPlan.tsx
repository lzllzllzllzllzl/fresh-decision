import { AlertTriangle, ArrowRight, CircleDot, Layers, Target } from 'lucide-react';
import type { ActionPlan } from './lib/actions';

const money = (value: number) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 本次经营行动单：选品、投放、获客、补货放在一张表里，同一场活动只算一次，三笔预算分开列。 */
export default function ChainActionPlan({ plan, onAsk }: { plan: ActionPlan; onAsk: (text: string) => void }) {
  return <section className="chain-actions" aria-label="本次经营行动单">
    <div className="chain-actions-head">
      <div>
        <span className="eyebrow">ONE ACTION LIST <span>选品 → 投放 → 获客 → 补货</span></span>
        <h3>本次计划做什么，钱花在哪</h3>
        <p>{plan.summary}</p>
      </div>
      <span className="chain-actions-badge"><Layers size={12}/>统一行动单</span>
    </div>
    <div className="chain-pools">
      {plan.pools.map(pool => <div key={pool.pool} className={`chain-pool ${pool.pool === 'independent' ? 'is-independent' : ''}`}><span>{pool.label}</span><strong>¥{money(pool.cost)}</strong><small>{pool.note}</small></div>)}
    </div>
    <div className="chain-table-wrap"><table className="chain-table chain-action-table">
      <thead><tr><th>动作</th><th>目标</th><th>商品 / 批次</th><th>时间</th><th>成本</th><th>估算结果</th><th>计入哪里</th><th>状态</th><th>执行 / 回填</th></tr></thead>
      <tbody>{plan.actions.map(action => <tr key={action.id}>
        <td><strong>{action.name}</strong><small>{action.node} · {action.id}</small></td>
        <td>{action.goal}</td>
        <td>{action.products}</td>
        <td>{action.when}</td>
        <td>¥{money(action.cost)}</td>
        <td>{action.estimate}</td>
        <td>{action.counted}</td>
        <td>{action.status}</td>
        <td>{action.where}<small>{action.note}</small></td>
      </tr>)}</tbody>
    </table></div>
    {plan.duplicates.length > 0 && <div className="chain-duplicates"><strong>同一场活动只算一次</strong>{plan.duplicates.map(item => <p key={item.id}>{item.text}</p>)}</div>}
    <div className="chain-feasibility"><strong>可行性检查</strong>{plan.feasibility.map((note, index) => <p key={index} className={note.level === 'warn' ? 'is-warn' : ''}>{note.level === 'warn' ? <AlertTriangle size={12}/> : <CircleDot size={12}/>}{note.text}</p>)}</div>
    <p className="chain-actions-note">{plan.notes.join(' ')}</p>
    <button className="chain-ask" onClick={() => onAsk('把这次的试销、投放、获客和补货整理成一张行动单，哪些钱是独立预算，哪些结果已经计入主方案？')}><Target size={14}/>问助手：这次计划做什么<ArrowRight size={14}/></button>
  </section>;
}
