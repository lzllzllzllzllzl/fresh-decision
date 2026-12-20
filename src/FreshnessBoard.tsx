import type { CSSProperties } from 'react';
import PaperFruit from './PaperFruit';
import PaperStock from './PaperStock';
import { fruitCatalog } from './lib/fruitCatalog';
import { calendarDay, freshnessLabel, saleableDays } from './lib/freshness';
import type { DailyPlan, Snapshot } from './lib/types';

type Props = {
  snapshot: Snapshot;
  plan: DailyPlan;
  productId: string;
  selectedBatch: string | null;
  blocked: boolean;
  /** 上次成功读取快照的时间；库存查询失败时用它说明展示的是哪一次快照。 */
  loadedAt?: string | null;
  onSelect: (product: string, batch: string) => void;
  onOpen: () => void;
};

export default function FreshnessBoard({ snapshot, plan, productId, selectedBatch, blocked, loadedAt, onSelect, onOpen }: Props) {
  return <section className="freshness-board" aria-labelledby="freshness-title">
    <div className="freshness-heading">
      <div><span className="paper-kicker">鲜度日历</span><h2 id="freshness-title">每一批，还能卖多久、剩多少？</h2></div>
      <p><span className="fold-legend" aria-hidden="true"><i/><i/><i/></span>一折 = 一个可售日<span>一格纸 = 5 个销售单位 · 含今天</span></p>
    </div>
    {blocked && <p className="freshness-warning" role="status">库存查询失败：以下是上次快照{loadedAt ? `（${loadedAt} 读取）` : ''}，数量与品质待核对；价格与补货建议已暂停。</p>}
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
          return <button key={row.batchId} className={`paper-batch ${urgent ? 'is-urgent' : ''} ${days === 0 ? 'is-expired' : ''} ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(product.id, row.batchId)} aria-pressed={selected} aria-label={`${product.name} ${row.batchId}，${row.quantity}${product.unit}，${freshnessLabel(row.daysLeft)}，${blocked ? '库存与价格待确认' : `预计今日售出${row.estimatedSold}${product.unit}，今日后预计剩${row.remaining}${product.unit}，建议价${row.suggestedPrice.toFixed(2)}元每${product.unit}`}，查看依据`}>
            <div className="paper-batch-top"><span><b>{row.ageDays === 0 ? '新批' : '旧批'}</b> {row.batchId}</span><strong><small>剩</small> {row.quantity} {product.unit}</strong></div>
            <div className="batch-calendar" aria-hidden="true">
              {days === 0 ? <span className="expired-sheet">可售期已结束 · 请核对品质</span> : <div className="accordion-days">{Array.from({ length: panels }, (_, day) => <span className={`day-fold ${day === 0 ? 'is-today' : ''}`} key={day} style={{ '--fold-index': day } as CSSProperties}><small>{day === 0 ? '今天' : calendarDay(snapshot.store.date, day)}</small><b>{day + 1}</b></span>)}{days > panels && <span className="fold-overflow">+{days - panels} 天</span>}</div>}
            </div>
            <PaperStock productId={product.id} quantity={row.quantity} sold={row.estimatedSold} remaining={row.remaining} unit={product.unit} blocked={blocked} expired={days === 0} lastDay={days === 1}/>
            <div className="paper-batch-bottom"><span className="freshness-state">{freshnessLabel(row.daysLeft)}</span><span className="paper-price">{blocked || days === 0 ? '待核对' : `¥${row.suggestedPrice.toFixed(2)}`}<small>{blocked || days === 0 ? '' : `/${product.unit}`}</small></span></div>
            <div className="batch-deadline">截止 {batch?.sellBy.slice(5).replace('-', '/')}<span>{selected ? '收起依据 −' : '查看依据 +'}</span></div>
            {selected && <p className="fold-evidence">{blocked ? '先确认实际库存与品质，再恢复定价和补货。' : days === 0 ? '已过可售截止日，请现场核对品质，不能计入适销库存。' : <>{row.reason}<br/>预计售出 {row.estimatedSold} {product.unit}，剩余 {row.remaining} {product.unit}。</>}</p>}
          </button>;
        })}</div>
      </article>;
    })}</div>
    <details className="paper-vault">
      <summary>
        <span className="vault-title"><span className="paper-kicker">折纸品类库</span><strong>纸柜收录 {fruitCatalog.length} 种水果</strong></span>
        <span className="vault-note">{snapshot.products.length} 种今日在售 · {fruitCatalog.length - snapshot.products.length} 种待接入</span>
        <span className="vault-toggle"><span className="when-closed">展开纸柜 +</span><span className="when-open">收起纸柜 −</span></span>
      </summary>
      <div className="vault-drawer">
        <div className="vault-grid">{fruitCatalog.map((fruit, index) => <article className={`vault-fruit ${fruit.active ? 'is-active' : ''}`} key={fruit.id} style={{ '--vault-index': index } as CSSProperties}>
          <div className="vault-stage"><PaperFruit productId={fruit.id} compact/></div>
          <div className="vault-info"><strong>{fruit.name}<em>{fruit.active ? '今日在售' : fruit.category}</em></strong><small>{fruit.spec} · 参考 ¥{fruit.referencePrice.toFixed(2)}</small><span>{fruit.note}</span></div>
        </article>)}</div>
        <p className="vault-foot">共 {fruitCatalog.length} 种水果档案，其中 {snapshot.products.length} 种已进入今日批次；其余只保存在品类库和折纸库存里，不参与今天的定价与补货计算。</p>
      </div>
    </details>
    <div className="freshness-footer"><span>纸折越少，留给这批水果的时间越短；纸格折下，代表今天预计卖掉的存量。售前仍需确认品质。</span><button onClick={onOpen}>查看批次价格时间线 <span aria-hidden="true">↗</span></button></div>
  </section>;
}
