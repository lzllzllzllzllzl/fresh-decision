import type { CSSProperties } from 'react';
import PaperFruit from './PaperFruit';
import { calendarDay, freshnessLabel, saleableDays } from './lib/freshness';
import type { DailyPlan, Snapshot } from './lib/types';

type Props = {
  snapshot: Snapshot;
  plan: DailyPlan;
  productId: string;
  selectedBatch: string | null;
  blocked: boolean;
  onSelect: (product: string, batch: string) => void;
  onOpen: () => void;
};

export default function FreshnessBoard({ snapshot, plan, productId, selectedBatch, blocked, onSelect, onOpen }: Props) {
  return <section className="freshness-board" aria-labelledby="freshness-title">
    <div className="freshness-heading">
      <div><span className="paper-kicker">鲜度日历</span><h2 id="freshness-title">每一批，还能卖多久？</h2></div>
      <p><span className="fold-legend" aria-hidden="true"><i/><i/><i/></span>一折 = 一个可售日<span>含今天 · 按批次截止日</span></p>
    </div>
    {blocked && <p className="freshness-warning" role="status">库存查询失败，以下批次信息待核对，暂停价格建议。</p>}
    <div className="paper-counter">{snapshot.products.map((product, index) => {
      const rows = plan.pricing.filter(row => row.productId === product.id);
      const quantity = rows.reduce((sum, row) => sum + row.quantity, 0);
      return <article key={product.id} className={`paper-produce ${productId === product.id ? 'is-current' : ''}`} style={{ '--produce-index': index } as CSSProperties}>
        <div className="produce-heading"><div><h3>{product.name}</h3><p>{product.spec}</p></div><span><b>{quantity}</b> {product.unit}在库</span></div>
        <div className="produce-stage"><PaperFruit productId={product.id}/><span className="stage-annotation">{rows.some(r => saleableDays(r.daysLeft) === 1) ? '今天，先卖这一批' : '新旧批次，分开安排'}</span></div>
        <div className="paper-batches">{rows.map(row => {
          const days = saleableDays(row.daysLeft);
          const batch = snapshot.batches.find(b => b.id === row.batchId);
          const selected = selectedBatch === row.batchId;
          const urgent = days <= 1;
          const panels = Math.min(days, 7);
          return <button key={row.batchId} className={`paper-batch ${urgent ? 'is-urgent' : ''} ${days === 0 ? 'is-expired' : ''} ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(product.id, row.batchId)} aria-pressed={selected} aria-label={`${product.name} ${row.batchId}，${row.quantity}${product.unit}，${freshnessLabel(row.daysLeft)}，${blocked ? '价格待确认' : `建议价${row.suggestedPrice.toFixed(2)}元每${product.unit}`}，查看依据`}>
            <div className="paper-batch-top"><span><b>{row.ageDays === 0 ? '新批' : '旧批'}</b> {row.batchId}</span><strong>{row.quantity} {product.unit}</strong></div>
            <div className="batch-calendar" aria-hidden="true">
              {days === 0 ? <span className="expired-sheet">可售期已结束 · 请核对品质</span> : <div className="accordion-days">{Array.from({ length: panels }, (_, day) => <span className={`day-fold ${day === 0 ? 'is-today' : ''}`} key={day} style={{ '--fold-index': day } as CSSProperties}><small>{day === 0 ? '今天' : calendarDay(snapshot.store.date, day)}</small><b>{day + 1}</b></span>)}{days > panels && <span className="fold-overflow">+{days - panels} 天</span>}</div>}
            </div>
            <div className="paper-batch-bottom"><span className="freshness-state">{freshnessLabel(row.daysLeft)}</span><span className="paper-price">{blocked || days === 0 ? '待核对' : `¥${row.suggestedPrice.toFixed(2)}`}<small>{blocked || days === 0 ? '' : `/${product.unit}`}</small></span></div>
            <div className="batch-deadline">截止 {batch?.sellBy.slice(5).replace('-', '/')}<span>{selected ? '收起依据 −' : '查看依据 +'}</span></div>
            {selected && <p className="fold-evidence">{blocked ? '先确认实际库存与品质，再恢复定价和补货。' : days === 0 ? '已过可售截止日，请现场核对品质，不能计入适销库存。' : <>{row.reason}<br/>预计售出 {row.estimatedSold} {product.unit}，剩余 {row.remaining} {product.unit}。</>}</p>}
          </button>;
        })}</div>
      </article>;
    })}</div>
    <div className="freshness-footer"><span>纸折越少，留给这批水果的时间越短。售前仍需确认品质。</span><button onClick={onOpen}>查看批次价格时间线 <span aria-hidden="true">↗</span></button></div>
  </section>;
}
