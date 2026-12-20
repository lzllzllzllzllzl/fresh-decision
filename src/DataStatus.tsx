import { Database, RefreshCw, Sparkles } from 'lucide-react';
import type { DecisionResult, Snapshot } from './lib/types';

/**
 * 数据、规则、AI 三种状态分开说：数据不可用不等于规则算不出来，AI 解释失败也不隐藏规则结果。
 * 库存查询失败时显示的是上次快照，带上读取时间，页面其余部分明确标“待核对”。
 */
export default function DataStatus({ snapshot, loadedAt, loading, decision, decisionLoading, blocked }: {
  snapshot: Snapshot;
  loadedAt: string | null;
  loading: boolean;
  decision: DecisionResult | null;
  decisionLoading: boolean;
  blocked: boolean;
}) {
  const data = snapshot.source === 'neon'
    ? `数据：Neon 实时${loadedAt ? `（${loadedAt} 读取）` : ''}${blocked ? '，库存工具失败' : ''}`
    : `数据：${blocked ? '库存查询失败，显示上次快照' : '演示快照（数据库未连接）'}，待核对`;
  const rules = blocked ? '规则计算：价格与补货已暂停' : '规则计算：可用';
  const ai = decision?.source === 'deepseek'
    ? 'AI 解释：可用'
    : decisionLoading
      ? 'AI 解释：加载中'
      : 'AI 解释：不可用，按规则建议';
  return <div className={`data-status ${snapshot.source === 'neon' && !blocked ? '' : 'is-warn'}`} role="status">
    <span className="data-status-item"><Database size={12}/>{data}</span>
    <span className="data-status-item">{rules}</span>
    <span className="data-status-item"><Sparkles size={12}/>{ai}</span>
    {loading && <span className="data-status-item is-loading"><RefreshCw size={12} className="spin"/>正在更新…</span>}
  </div>;
}
