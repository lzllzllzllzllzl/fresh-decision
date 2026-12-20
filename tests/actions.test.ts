import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot } from '../src/lib/demo';
import { planPromotion, recommendAssortment, staticChainConfig, suggestAcquisition } from '../src/lib/chain';
import { computePlan } from '../src/lib/planner';
import { buildActionPlan } from '../src/lib/actions';

const snapshot = createDemoSnapshot();
const config = staticChainConfig();
const selection = recommendAssortment(snapshot, config, { budget: 300 });
const dailyPlan = computePlan(snapshot, 'balanced', 2000, 'base', { bufferPct: 0.08 });

function actionPlanFor(budget = 300, objective: 'traffic' | 'revenue' | 'clearance' = 'revenue', source = snapshot) {
  return buildActionPlan({
    snapshot: source,
    promotion: planPromotion(source, config, { budget, objective }),
    acquisition: suggestAcquisition(source, config),
    selection,
    plan: dailyPlan,
  });
}

test('同一场活动在两张卡里只算一次成本', () => {
  const plan = actionPlanFor();
  assert.ok(plan.actions.some(action => action.id === 'promo:group-buy'));
  // 获客的团购动作不再单独出现在行动单里，而是记在“同一场活动”说明里
  assert.ok(!plan.actions.some(action => action.id === 'acq:group'));
  // 同一渠道的另一种活动不能写成“同一场活动”
  const smsRow = plan.actions.find(action => action.id === 'promo:sms')!;
  assert.match(smsRow.note, /另一种活动/);
  assert.doesNotMatch(smsRow.note, /成本不再重复计/);
  const duplicate = plan.duplicates.find(item => item.id === 'acq:group');
  assert.ok(duplicate && /同一场活动/.test(duplicate.text) && /不再计费/.test(duplicate.text));
  const promotionCost = plan.actions.filter(action => action.pool === 'promotion-budget').reduce((sum, action) => sum + action.cost, 0);
  assert.equal(promotionCost, plan.promotionCost);
  assert.equal(plan.promotionCost, plan.pools.find(pool => pool.pool === 'promotion-budget')!.cost);
});

test('获客的独立动作标明“未计入主方案”，不与推广预算相加', () => {
  const plan = actionPlanFor();
  const independent = plan.actions.filter(action => action.pool === 'independent');
  // 新客、30 天未复购是独立动作；试吃这次没排进投放，也按独立动作算（如果做就是同一场活动）
  assert.deepEqual(independent.map(action => action.id).sort(), ['acq:family', 'acq:new', 'acq:returning']);
  assert.ok(independent.every(action => action.status.includes('未计入主方案') && action.counted.includes('未计入主方案')));
  assert.equal(plan.independentCost, independent.reduce((sum, action) => sum + action.cost, 0));
  assert.equal(plan.independentCost, 120 + 25 + 120);
  assert.ok(plan.summary.includes('未计入主方案'));
  assert.ok(plan.summary.includes('各自独立，不相加'));
});

test('三笔预算各自独立，行动单不把它们相加成一个总数', () => {
  const plan = actionPlanFor();
  const pools = Object.fromEntries(plan.pools.map(pool => [pool.pool, pool]));
  assert.equal(pools['promotion-budget'].cost, plan.promotionCost);
  assert.equal(pools['selection-budget'].cost, selection.totalTrialCost);
  assert.equal(pools['restock-budget'].cost, dailyPlan.purchaseAmount);
  assert.equal(pools.independent.cost, plan.independentCost);
  assert.ok(pools['promotion-budget'].note.includes('独立预算'));
  assert.ok(plan.notes.some(note => note.includes('独立预算池')));
  // 行动单没有“总花费”字段，避免把不同预算池相加
  assert.ok(!('totalCost' in plan) && !('total' in plan));
});

test('每个动作都有目标、商品、时间、成本、估算结果、计入哪里、状态和回填入口', () => {
  const plan = actionPlanFor();
  assert.ok(plan.actions.length >= 5);
  for (const action of plan.actions) {
    for (const field of ['name', 'goal', 'products', 'when', 'estimate', 'counted', 'status', 'where'] as const) {
      assert.ok(action[field].trim().length > 0, `${action.id} 缺 ${field}`);
    }
    assert.ok(action.cost >= 0, `${action.id} 成本不能为负`);
  }
  const restock = plan.actions.find(action => action.id === 'restock')!;
  assert.ok(restock.estimate.includes('已确认订单'));
  assert.ok(restock.note.includes('预计投放/获客订单不计入'));
});

test('调整投放方案后，行动摘要同步变化', () => {
  const small = actionPlanFor(100);
  const large = actionPlanFor(1000);
  assert.notEqual(small.summary, large.summary);
  assert.notEqual(small.promotionCost, large.promotionCost);
  assert.notEqual(small.actions.find(action => action.id === 'promo:group-buy')!.cost, large.actions.find(action => action.id === 'promo:group-buy')!.cost);
});

test('行动单可以存进经营记录，历史记录不随配置变化', () => {
  const plan = actionPlanFor();
  const stored = JSON.parse(JSON.stringify(plan)) as typeof plan;
  assert.equal(stored.summary, plan.summary);
  assert.ok(stored.actions.every(action => action.name.length > 0 && action.cost >= 0));
  assert.ok(stored.summary.includes('三笔预算各自独立'));
  // 配置或预算变化后，存下来的行动单不变（历史记录保存的是当时的快照）
  const changed = actionPlanFor(1000);
  assert.notEqual(changed.summary, stored.summary);
});

test('可行性检查：活动订单不计入补货、已确认订单不随情景减少、临期与库存不足要提示', () => {
  const plan = actionPlanFor();
  assert.ok(plan.feasibility.some(note => note.text.includes('没有计入次日补货需求')));
  assert.ok(plan.feasibility.some(note => note.text.includes('已确认订单') && note.text.includes('三种需求情景下都不减少')));
  assert.ok(plan.feasibility.some(note => note.level === 'warn' && note.text.includes('来不及')));
  // 库存不足：把在库压到 1 件，预计投放收入远超在库货值
  const thin = { ...snapshot, batches: snapshot.batches.slice(0, 1).map(batch => ({ ...batch, quantity: 1 })) };
  const thinPlan = actionPlanFor(1000, 'revenue', thin);
  assert.ok(thinPlan.feasibility.some(note => note.level === 'warn' && note.text.includes('超过当前在库货值')));
  // 已确认订单在三种需求情景下相同（补货不因情景减少确认订单）
  for (const level of ['low', 'base', 'high'] as const) {
    const plan2 = computePlan(snapshot, 'balanced', 2000, level, { bufferPct: 0.08 });
    for (const row of plan2.restock) {
      assert.equal(row.confirmedOrders, dailyPlan.restock.find(item => item.productId === row.productId)!.confirmedOrders);
    }
  }
});
