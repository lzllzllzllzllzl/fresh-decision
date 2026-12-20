import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot, applyScenario, offsetDate } from '../src/lib/demo';
import { computePlan, forecastDemand } from '../src/lib/planner';

test('全品类销售不超过库存；批次余量和销售量守恒', () => {
  for (const strategy of ['steady', 'balanced', 'clearance'] as const) {
    const plan = computePlan(createDemoSnapshot(), strategy);
    for (const row of plan.pricing) {
      assert.ok(row.estimatedSold >= 0 && row.estimatedSold <= row.quantity);
      assert.equal(row.estimatedSold + row.remaining, row.quantity);
    }
  }
});
test('今日到期批次不能抵扣次日需求', () => {
  const snapshot = createDemoSnapshot();
  snapshot.batches = snapshot.batches.map(batch => ({ ...batch, sellBy: snapshot.store.date }));
  const plan = computePlan(snapshot, 'steady');
  assert.ok(plan.restock.every(row => row.usableCarryover === 0));
});
test('预算约束使用分计算；采购数量非负', () => {
  for (const budget of [0, 20, 113.27, 2000]) {
    const plan = computePlan(applyScenario(createDemoSnapshot(), 'new-order'), 'balanced', budget);
    assert.ok(Math.round(plan.purchaseAmount * 100) <= Math.round(budget * 100));
    assert.ok(plan.restock.every(row => Number.isInteger(row.suggestedQuantity) && row.suggestedQuantity >= 0));
  }
});
test('折价使用整数分与整数百分比，半分按四舍五入', () => {
  const plan = computePlan(createDemoSnapshot());
  assert.equal(plan.pricing.find(r=>r.productId==='blueberry'&&r.daysLeft===0)?.suggestedPrice,12.94);
});
test('低需求情景减少散客补货，确认订单与品质约束保持不变', () => {
  const snapshot=applyScenario(createDemoSnapshot(),'new-order');
  const low=computePlan(snapshot,'balanced',2000,'low');
  const base=computePlan(snapshot,'balanced',2000,'base');
  const a=low.restock.find(r=>r.productId==='blueberry')!;
  const b=base.restock.find(r=>r.productId==='blueberry')!;
  assert.equal(a.confirmedOrders,35);
  assert.ok(a.suggestedQuantity<b.suggestedQuantity);
  assert.ok(a.suggestedQuantity+a.incoming+low.pricing.filter(p=>p.productId==='blueberry'&&p.quality==='fresh'&&p.daysLeft>=1).reduce((s,p)=>s+p.remaining,0)>=35);
});
test('新增新鲜批次订单增加蓝莓补货，基础快照不被修改', () => {
  const snapshot = createDemoSnapshot();
  const original = computePlan(snapshot);
  const changed = computePlan(applyScenario(snapshot, 'new-order'));
  const before = original.restock.find(row => row.productId === 'blueberry')!;
  const after = changed.restock.find(row => row.productId === 'blueberry')!;
  assert.ok(after.suggestedQuantity > before.suggestedQuantity);
  assert.equal(snapshot.orders.length, 0);
});
test('市场下调重新计算报价；数据不足显式给出警告', () => {
  const snapshot = createDemoSnapshot();
  const base = computePlan(snapshot);
  const changed = computePlan(applyScenario(snapshot, 'market-drop'));
  assert.ok(changed.pricing.find(row => row.productId === 'blueberry' && row.quality === 'fresh')!.suggestedPrice <
    base.pricing.find(row => row.productId === 'blueberry' && row.quality === 'fresh')!.suggestedPrice);
  const short = applyScenario(snapshot, 'data-short');
  assert.equal(forecastDemand(short, 'blueberry', offsetDate(short.store.date, 1)).insufficient, true);
  assert.ok(computePlan(short).warnings.some(warning => warning.includes('依据不足')));
});
test('全局缓冲与品类例外：样本不足的品类按 0%，其他品类仍按全局比例', () => {
  const short = applyScenario(createDemoSnapshot(), 'data-short');
  const plan = computePlan(short, 'balanced', 2000, 'base', { bufferPct: 0.08 });
  assert.equal(plan.bufferPct, 0.08);
  const blueberry = plan.restock.find(row => row.productId === 'blueberry')!;
  assert.ok(blueberry.sampleDays < 7);
  assert.equal(blueberry.safetyBuffer, 0, '样本不足的品类取消额外缓冲');
  const cherry = plan.restock.find(row => row.productId === 'cherry')!;
  assert.ok(cherry.safetyBuffer > 0, '样本充足的品类仍按全局缓冲');
  assert.equal(plan.restock.filter(row => row.safetyBuffer === 0 && row.sampleDays < 7).map(row => row.name).length, 1);
});
