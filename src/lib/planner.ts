import { offsetDate } from './demo.js';
import type { DailyPlan, DemandLevel, Product, Snapshot, Strategy } from './types.js';

const money = (value: number) => Math.round(value * 100) / 100;
/** 快照指纹：批次、流水和订单变了，数据版本就变。用 FNV-1a，前端和测试都能复算。 */
function dataVersionOf(snapshot: Snapshot): string {
  const batches = snapshot.batches.map(batch => `${batch.id}:${batch.quantity}:${batch.quality}:${batch.sellBy}`).join(',');
  const orders = snapshot.orders.map(order => `${order.productId}:${order.date}:${order.quantity}`).join(',');
  const incoming = snapshot.incoming.map(item => `${item.id}:${item.productId}:${item.date}:${item.quantity}`).join(',');
  const source = `${snapshot.store.date}|${batches}|${snapshot.sales.length}|${orders}|${incoming}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index++) { hash ^= source.charCodeAt(index); hash = Math.imul(hash, 16777619); }
  return `${snapshot.store.date}-b${snapshot.batches.length}-s${snapshot.sales.length}-o${snapshot.orders.length}-${(hash >>> 0).toString(36)}`;
}
const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0);
const difference = (date: string, from: string) =>
  Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);

export function forecastDemand(snapshot: Snapshot, productId: string, date: string) {
  const history = snapshot.sales.filter(sale => sale.productId === productId && !sale.stockout && sale.date < snapshot.store.date);
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const matched = history.filter(sale => new Date(`${sale.date}T00:00:00Z`).getUTCDay() === weekday);
  const selected = matched.length >= 2 ? matched : history.slice(-14);
  const mean = selected.length ? total(selected.map(sale => sale.quantity)) / selected.length : 0;
  const orders = snapshot.orders.filter(order => order.productId === productId && order.date === date);
  const confirmed = total(orders.map(order => order.quantity));
  return {
    low: Math.round(mean * 0.8) + confirmed,
    base: Math.round(mean) + confirmed,
    high: Math.round(mean * 1.2) + confirmed,
    walkinBase: Math.round(mean),
    confirmed,
    freshOrders: total(orders.filter(order => order.minimumQuality === 'fresh').map(order => order.quantity)),
    sampleDays: history.length,
    comparableDays: selected.length,
    insufficient: history.length < 7,
  };
}

function batchPrice(product: Product, quality: string, strategy: Strategy) {
  const factors: Record<string, Record<Strategy, number>> = {
    fresh: { steady: 1, balanced: 1, clearance: 0.95 },
    good: { steady: 1, balanced: 0.95, clearance: 0.88 },
    aging: { steady: 0.94, balanced: 0.82, clearance: 0.72 },
    'last-day': { steady: 0.8, balanced: 0.65, clearance: 0.58 },
  };
  const percent = Math.round((factors[quality]?.[strategy] ?? 1) * 100);
  return Math.round(Math.round(product.referencePrice * 100) * percent / 100) / 100;
}

export function computePlan(snapshot: Snapshot, strategy: Strategy = 'balanced', requestedBudget = snapshot.store.budget, demandLevel: DemandLevel = 'base', options: { bufferPct?: number } = {}): DailyPlan {
  const budget = Number.isFinite(requestedBudget) ? Math.max(0, requestedBudget) : snapshot.store.budget;
  const date = snapshot.store.date;
  const nextDate = offsetDate(date, 1);
  // 明日缓冲是一个可单独设定的杠杆：不传时沿用旧规则（优先去库存 0%，其余 8%），传了就夹在 0–20%。
  const bufferRate = options.bufferPct === undefined
    ? (strategy === 'clearance' ? 0 : 0.08)
    : Math.max(0, Math.min(0.2, Math.round(options.bufferPct * 100) / 100));
  const warnings = new Set<string>(['需求区间与折价弹性来自估算规则，不代表真实预测准确率。']);
  const pricing: DailyPlan['pricing'] = [];
  const restock: DailyPlan['restock'] = [];

  for (const product of snapshot.products) {
    const batches = snapshot.batches.filter(batch => batch.productId === product.id)
      .sort((a, b) => a.sellBy.localeCompare(b.sellBy) || a.arrivedOn.localeCompare(b.arrivedOn));
    const today = forecastDemand(snapshot, product.id, date);
    const tomorrow = forecastDemand(snapshot, product.id, nextDate);
    if (today.insufficient) warnings.add(`${product.name}只有 ${today.sampleDays} 个非缺货历史日，需求依据不足；补货量仅供保守参考。`);
    const sellable = batches.filter(batch => batch.sellBy >= date && batch.arrivedOn <= date);
    const inventory = total(sellable.map(batch => Math.max(0, batch.quantity)));
    const weightedPrice = inventory ? total(sellable.map(batch => batchPrice(product, batch.quality, strategy) * Math.max(0, batch.quantity))) / inventory : product.referencePrice;
    const uplift = Math.max(0.65, Math.min(1.5, Math.pow(product.referencePrice / Math.max(0.01, weightedPrice), product.elasticity)));
    let demandRemaining = Math.round(today.walkinBase * uplift) + today.confirmed;

    for (const batch of batches) {
      const daysLeft = difference(batch.sellBy, date);
      const usable = daysLeft >= 0 && batch.arrivedOn <= date;
      const price = usable ? batchPrice(product, batch.quality, strategy) : 0;
      let accepted = Math.max(0, batch.quantity);
      if (batch.quality === 'last-day' || batch.quality === 'aging') {
        const preference = batch.quality === 'last-day' ? 0.38 : 0.55;
        accepted = Math.round(today.walkinBase * preference * Math.pow(product.referencePrice / Math.max(price, 0.01), product.elasticity));
      }
      const sold = usable ? Math.max(0, Math.min(batch.quantity, demandRemaining, accepted)) : 0;
      demandRemaining -= sold;
      pricing.push({
        batchId: batch.id, productId: product.id, name: product.name, spec: product.spec,
        ageDays: Math.max(0, difference(date, batch.arrivedOn)), daysLeft,
        quantity: Math.max(0, batch.quantity), quality: batch.quality,
        currentPrice: money(product.referencePrice), suggestedPrice: price,
        estimatedSold: sold, remaining: Math.max(0, batch.quantity - sold),
        reason: daysLeft < 0 ? '已超出可售截止日，停止销售。'
          : daysLeft === 0 ? '今天是最后可售日，优先处理；余货不能抵扣明日需求。'
          : batch.quality === 'aging' ? '货龄较长，适度让价；优先于新批销售。'
          : '结合品质与市场行情报价，保留合理收益。',
      });
    }

    const carryoverRows = pricing.filter(row => row.productId === product.id && row.daysLeft >= 1);
    const usableCarryover = total(carryoverRows.map(row => row.remaining));
    const freshCarryover = total(carryoverRows.filter(row => row.quality === 'fresh').map(row => row.remaining));
    const incoming = total(snapshot.incoming.filter(item => item.productId === product.id && item.date === nextDate).map(item => item.quantity));
    const buffer = today.insufficient ? 0 : Math.round(tomorrow.walkinBase * bufferRate);
    const genericShortage = tomorrow[demandLevel] + buffer - usableCarryover - incoming;
    const freshShortage = tomorrow.freshOrders - freshCarryover - incoming;
    const desired = Math.max(0, Math.ceil(genericShortage), Math.ceil(freshShortage));
    restock.push({
      productId: product.id, name: product.name,
      demandLow: tomorrow.low, demandBase: tomorrow.base, demandHigh: tomorrow.high,
      selectedDemand: tomorrow[demandLevel], safetyBuffer: buffer,
      usableCarryover, incoming, confirmedOrders: tomorrow.confirmed,
      suggestedQuantity: desired, desiredQuantity: desired,
      unitCost: product.purchasePrice, amount: money(desired * product.purchasePrice),
      sampleDays: tomorrow.sampleDays,
      reason: desired === 0 ? '适销余货和已确定到货足以覆盖所选需求情景，暂不新增采购。'
        : tomorrow.freshOrders > 0 ? '先满足新鲜批次订单，再结合散客需求、余货和在途货补货。'
        : '扣除明日适销余货和已确定到货后补足需求。',
    });
  }

  let budgetCents = Math.floor(budget * 100);
  const tomorrowInventory = total(restock.map(row => row.usableCarryover + row.incoming));
  let capacity = Math.max(0, snapshot.store.capacity - tomorrowInventory);
  const allocation = [...restock].sort((a, b) => b.confirmedOrders - a.confirmedOrders || b.desiredQuantity - a.desiredQuantity);
  for (const row of allocation) {
    const costCents = Math.round(row.unitCost * 100);
    const affordable = costCents > 0 ? Math.floor(budgetCents / costCents) : row.desiredQuantity;
    row.suggestedQuantity = Math.min(row.desiredQuantity, affordable, capacity);
    row.amount = money(row.suggestedQuantity * row.unitCost);
    budgetCents -= row.suggestedQuantity * costCents;
    capacity -= row.suggestedQuantity;
    if (row.suggestedQuantity < row.desiredQuantity) {
      warnings.add(`${row.name}受预算或仓储限制，少进 ${row.desiredQuantity - row.suggestedQuantity} 盒，存在缺货风险。`);
      row.reason += ' 当前预算或仓储不足，建议数量已下调。';
    }
  }
  const costByBatch = new Map(snapshot.batches.map(batch => [batch.id, batch.cost]));
  return {
    id: `${date}-${snapshot.scenario}-${strategy}-${demandLevel}-${Math.round(budget * 100)}-b${Math.round(bufferRate * 100)}`,
    scenario: snapshot.scenario, strategy, demandLevel, bufferPct: bufferRate, dataVersion: dataVersionOf(snapshot), date, nextDate, pricing, restock, budget,
    purchaseAmount: money(total(restock.map(row => row.amount))),
    estimatedTodayRevenue: money(total(pricing.map(row => row.suggestedPrice * row.estimatedSold))),
    estimatedTodayGrossProfit: money(total(pricing.map(row => (row.suggestedPrice - (costByBatch.get(row.batchId) ?? 0)) * row.estimatedSold))),
    expiryRemaining: total(pricing.filter(row => row.daysLeft <= 0).map(row => row.remaining)),
    warnings: [...warnings],
    recommendation: snapshot.scenario === 'new-order'
      ? '新增团购要求新鲜蓝莓，补货同时检查数量与品质；今日旧批继续优先处理。'
      : snapshot.scenario === 'market-drop'
        ? '蓝莓参考行情下调，今日报价跟随调整；次日补货重新按销售后余货计算。'
        : '优先处理今天到期的蓝莓，按批次报价；补货先扣除明日适销余货与在途货。',
  };
}
