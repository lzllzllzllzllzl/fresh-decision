import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot, applyScenario } from '../src/lib/demo';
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
  assert.ok(changed.pricing.find(row => row.batchId === 'BL-1206')!.suggestedPrice <
    base.pricing.find(row => row.batchId === 'BL-1206')!.suggestedPrice);
  const short = applyScenario(snapshot, 'data-short');
  assert.equal(forecastDemand(short, 'blueberry', '2026-12-07').insufficient, true);
  assert.ok(computePlan(short).warnings.some(warning => warning.includes('依据不足')));
});
