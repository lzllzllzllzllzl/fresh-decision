import { useId, type CSSProperties } from 'react';
import PaperFruit from './PaperFruit';
import PaperStock, { STOCK_UNITS_PER_PAPER } from './PaperStock';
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
  const boardId = useId();
  const byId = new Map(snapshot.batches.map(batch => [batch.id, batch]));
  const due = plan.pricing.filter(row => row.quantity > 0 && row.daysLeft <= 0 && (byId.get(row.batchId)?.arrivedOn ?? '') <= snapshot.store.date)
    .sort((a, b) => a.daysLeft - b.daysLeft || b.remaining - a.remaining);
  const first = due[0];
  return <section className="freshness-board" aria-labelledby={`${boardId}-title`}>
    <div className="freshness-heading">
      <div><span className="paper-kicker">鲜度日历</span><h2 id={`${boardId}-title`}>每一批，还能卖多久、剩多少？</h2></div>
      <p><span className="fold-legend" aria-hidden="true"><i/><i/><i/></span>上排：一折 = 1 个可售日（含今天）<span>下排：一整格 = {STOCK_UNITS_PER_PAPER} 个销售单位</span></p>
    </div>
    {blocked && <p className="freshness-warning" role="status">库存查询失败：以下是上次快照{loadedAt ? `（${loadedAt} 读取）` : ''}，数量与品质待核对；价格与补货建议已暂停。</p>}
    {!blocked && first && <div className="freshness-priority">
      <div><span className="paper-kicker">{due.length} 批到期要处理</span><strong>{first.daysLeft < 0 ? '先下架' : '先处理'}：{first.name} · {first.batchId}</strong></div>
      <button type="button" onClick={() => {
        if (selectedBatch !== first.batchId) onSelect(first.productId, first.batchId);
        document.getElementById(`${boardId}-${first.batchId}`)?.focus();
      }}>看这批怎么处理 <span aria-hidden="true">↓</span></button>
    </div>}
    <div className="paper-counter">{snapshot.products.map((product, index) => {
      const rows = plan.pricing.filter(row => row.productId === product.id);
      const quantity = rows.reduce((sum, row) => sum + row.quantity, 0);
      return <article key={product.id} className={`paper-produce ${productId === product.id ? 'is-current' : ''}`} style={{ '--produce-index': index } as CSSProperties}>
        <div className="produce-heading"><div><h3>{product.name}</h3><p>{product.spec}</p></div><span><b>{quantity}</b> {product.unit}在库</span></div>
        <div className="produce-stage"><PaperFruit productId={product.id}/><span className="stage-annotation">{!blocked && due.some(row => row.productId === product.id) ? '有到期批次，先看下方' : '按可售截止日从近到远'}</span></div>
        <div className="paper-batches">{rows.map(row => {
          const days = saleableDays(row.daysLeft);
          const batch = byId.get(row.batchId);
          const selected = selectedBatch === row.batchId;
          const urgent = days <= 1;
          const panels = Math.min(days, 7);
          const notArrived = !!batch && batch.arrivedOn > snapshot.store.date;
          const showPrice = !blocked && days > 0 && !notArrived && row.quantity > 0;
          const action = blocked ? '先核对实际库存与品质' : days === 0 ? '下架 · 不计入明日可售库存' : notArrived ? '未到货 · 到店后再核对品质' : row.quantity === 0 ? '当前无在库商品' : days === 1 ? '今天优先卖 · 收摊核对余货' : '按建议价卖 · 先出更早到期的批次';
          return <button id={`${boardId}-${row.batchId}`} key={row.batchId} className={`paper-batch ${urgent ? 'is-urgent' : ''} ${days === 0 ? 'is-expired' : ''} ${selected ? 'is-selected' : ''}`} onClick={() => onSelect(product.id, row.batchId)} aria-expanded={selected} aria-label={`${product.name} ${row.batchId}，${row.quantity}${product.unit}在库，${freshnessLabel(row.daysLeft)}，${action}${showPrice ? `，建议价${row.suggestedPrice.toFixed(2)}元每${product.unit}，收摊预计剩${row.remaining}${product.unit}` : ''}，${selected ? '收起' : '查看'}依据`}>
            <div className="paper-batch-top"><span><b>{notArrived ? '未到货' : row.ageDays === 0 ? '新批' : '旧批'}</b> {row.batchId}</span>{days === 1 && <b className="batch-today-label">今天最后可售</b>}</div>
            <div className="batch-key-figures">
              <span><small>剩余可售天数</small><strong>{days}<small> 天</small></strong></span>
              <span><small>{blocked ? '上次在库' : '当前在库'}</small><strong>{row.quantity}<small> {product.unit}</small></strong></span>
            </div>
            <div className="batch-calendar" aria-hidden="true">
              {days === 0 ? <span className="expired-sheet">可售期已结束 · 请核对品质</span> : <div className="accordion-days">{Array.from({ length: panels }, (_, day) => <span className={`day-fold ${day === 0 ? 'is-today' : ''}`} key={day} style={{ '--fold-index': day } as CSSProperties}><small>{day === 0 ? '今天' : calendarDay(snapshot.store.date, day)}</small><b>{day + 1}</b></span>)}{days > panels && <span className="fold-overflow">+{days - panels} 天</span>}</div>}
            </div>
            {!notArrived && <PaperStock productId={product.id} quantity={row.quantity} unit={product.unit} muted={blocked || days === 0}/>}
            <div className="paper-batch-bottom"><span className="freshness-state">{action}</span>{showPrice && <span className="paper-price">¥{row.suggestedPrice.toFixed(2)}<small>/{product.unit}</small></span>}</div>
            {showPrice && <span className="batch-outlook">收摊预计剩 <b>{row.remaining} {product.unit}</b>{days === 1 && row.remaining > 0 && ' · 不能留到明天卖'}</span>}
            <div className="batch-deadline">可售截止 {batch?.sellBy.slice(5).replace('-', '/') ?? '待确认'}<span>{selected ? '收起依据 −' : '查看依据 +'}</span></div>
            {selected && <p className="fold-evidence">{blocked ? '先确认实际库存与品质，再恢复定价和补货。' : days === 0 ? '已过可售截止日，请现场核对品质，不能计入适销库存。' : notArrived ? '这批货尚未到店，不参与今日销售。' : <>{row.reason}<br/>预计今天卖出 {row.estimatedSold} {product.unit}。</>}</p>}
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
    <div className="freshness-footer"><span>可售天数按批次截止日倒数，含今天。纸格表示库存快照里的在库数量，尾格按实际数量缩窄。售前仍需确认品质。</span><button onClick={onOpen}>查看批次价格时间线 <span aria-hidden="true">↗</span></button></div>
  </section>;
}
