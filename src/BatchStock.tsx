import type { DailyPlan, PricingRow, Snapshot } from './lib/types';

const money = (value: number) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const saleLabel = (row: PricingRow) => row.daysLeft === 0 ? '今天最后可售' : row.ageDays === 0 ? '今日新到' : `还可售 ${row.daysLeft + 1} 天`;

type StripProps = {
  snapshot: Snapshot;
  plan: DailyPlan;
  productId: string;
  selectedBatch: string | null;
  onSelect: (product: string, batch: string) => void;
};

/** 价格曲线上方的库存清单：每种水果每个批次现在还剩多少，点一下切到该批次的价格。 */
export function BatchStockStrip({ snapshot, plan, productId, selectedBatch, onSelect }: StripProps) {
  return <div className="stock-strip" role="group" aria-label="每个批次现在还剩多少">
    <span className="stock-strip-label">现在库里还剩</span>
    {snapshot.products.map(product => {
      const rows = plan.pricing.filter(row => row.productId === product.id);
      const total = rows.reduce((sum, row) => sum + row.quantity, 0);
      return <div className="stock-strip-group" key={product.id}>
        <span className="stock-strip-fruit">{product.name}<small>{total} {product.unit}</small></span>
        {rows.map(row => {
          const chosen = productId === product.id && selectedBatch === row.batchId;
          return <button key={row.batchId} className={`stock-chip ${row.daysLeft === 0 ? 'urgent' : ''} ${chosen ? 'chosen' : ''}`} aria-pressed={chosen} onClick={() => onSelect(product.id, row.batchId)}>
            <span>{row.ageDays === 0 ? '新批' : '旧批'} {row.batchId}</span>
            <b>剩 {row.quantity} {product.unit}</b>
            <small>{saleLabel(row)}</small>
          </button>;
        })}
      </div>;
    })}
  </div>;
}

type CardProps = { row: PricingRow; chosen: boolean; blocked: boolean; onClick: () => void };

/** 曲线右侧的批次卡：在库数量和建议价并列，常显今天预计卖多少、收摊剩多少。 */
export function BatchStockCard({ row, chosen, blocked, onClick }: CardProps) {
  return <button onClick={onClick} className={`stock-card ${chosen ? 'chosen' : ''}`} aria-pressed={chosen}>
    <div className="stock-card-top"><span className={`quality-label ${row.daysLeft === 0 ? 'urgent' : ''}`}>{saleLabel(row)}</span><span>{row.batchId} · {row.ageDays} 天货龄</span></div>
    <div className="stock-card-figures">
      <div><span>在库</span><strong>{row.quantity}<small>盒</small></strong></div>
      <div><span>建议价</span><strong>{blocked ? '—' : `¥${money(row.suggestedPrice)}`}</strong><small>/ 盒</small></div>
    </div>
    <div className="stock-card-flow">今天预计卖 <b>{blocked ? '—' : row.estimatedSold}</b> 盒，收摊剩 <b>{blocked ? '—' : row.remaining}</b> 盒</div>
    {chosen && <p>{row.reason}</p>}
  </button>;
}
