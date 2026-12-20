import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot } from '../src/lib/demo';
import {
  answerService,
  planPromotion,
  recommendAssortment,
  staticChainConfig,
  suggestAcquisition,
} from '../src/lib/chain';

const snapshot = createDemoSnapshot();

test('static chain config keeps the 12 inactive candidates out of the 3 active products', () => {
  const config = staticChainConfig();
  assert.equal(config.catalogCandidates.length, 12);
  assert.equal(config.promotionChannels.length, 4);
  assert.equal(config.customerSegments.length, 4);
  assert.equal(config.servicePolicies.length, 7);
  assert.ok(config.catalogCandidates.every(candidate => candidate.active === false));
  assert.ok(config.catalogCandidates.every(candidate => candidate.purchasePrice > 0));
});

test('assortment marks every candidate as a trial and respects the limit', () => {
  const plan = recommendAssortment(snapshot, staticChainConfig(), { budget: 300, limit: 4 });
  assert.ok(plan.rows.length > 0 && plan.rows.length <= 4);
  assert.ok(plan.rows.every(row => row.trial));
  assert.ok(plan.rows.every(row => row.suggestedTrial >= 3 && row.suggestedTrial <= 12));
  assert.ok(plan.warnings.some(warning => warning.includes('估算')));
  const filtered = recommendAssortment(snapshot, staticChainConfig(), { category: '浆果' });
  assert.ok(filtered.rows.every(row => row.category === '浆果'));
  assert.equal(filtered.rows.every(row => row.categoryTrend !== null), true);
});

test('promotion never spends more than a normal budget and degrades cleanly below minimums', () => {
  const plan = planPromotion(snapshot, staticChainConfig(), { budget: 1000, objective: 'revenue' });
  const spend = plan.rows.reduce((sum, row) => sum + row.spend, 0);
  assert.ok(spend <= 1000);
  assert.equal(plan.objective, 'revenue');
  assert.ok(plan.totalReach > 0);
  assert.ok(plan.warnings.some(warning => warning.includes('估算')));
  const tiny = planPromotion(snapshot, staticChainConfig(), { budget: 10 });
  assert.equal(tiny.rows.length, 0);
  assert.match(tiny.recommendation, /预算低于渠道最小起投/);
});

test('acquisition derives peak days from sales dates and labels its estimates', () => {
  const plan = suggestAcquisition(snapshot, staticChainConfig());
  assert.ok(plan.peakDays.length <= 2);
  assert.equal(plan.actions.length, 4);
  for (const action of plan.actions) {
    assert.ok(action.estimatedConversions > 0);
    assert.ok(action.estimatedRevenue >= 0);
  }
  assert.ok(plan.warnings.some(warning => warning.includes('客户级数据')));
  const one = suggestAcquisition(snapshot, staticChainConfig(), { segment: 'group' });
  assert.equal(one.segments.length, 1);
  assert.equal(one.segments[0].id, 'group');
});

test('店主在数据底表新增的客群和候选不会让工具报错，并按通用规则估算', () => {
  const base = staticChainConfig();
  const config = {
    ...base,
    customerSegments: [...base.customerSegments, { id: 'office', name: '写字楼下午茶', size: 40, avgTicket: 28, recencyDays: null, preferredProducts: ['小番茄'], note: 'e2e' }],
    catalogCandidates: [...base.catalogCandidates, { id: 'peach-e2e', name: '水蜜桃', category: '核果', spec: '500g / 盒', unit: '盒', referencePrice: 25, purchasePrice: 15, elasticity: 1.3, shelfLifeDays: 3, lossRisk: 'high' as const, minOrder: 6, supplier: '测试供应商', active: true }],
  };
  const acquisition = suggestAcquisition(snapshot, config);
  const office = acquisition.actions.find(action => action.segmentId === 'office');
  assert.ok(office);
  assert.equal(office.estimatedReach, 40);
  assert.equal(office.cost, 20);
  assert.equal(office.estimatedConversions, 1);
  assert.equal(acquisition.actions.length, base.customerSegments.length + 1);
  const selection = recommendAssortment(snapshot, config, { budget: 500 });
  assert.ok(selection.rows.every(row => config.catalogCandidates.some(candidate => candidate.id === row.id)));
});

test('service answers quote policy, cap compensation and escalate food safety', () => {
  const badFruit = answerService('顾客说蓝莓坏了怎么赔？', staticChainConfig());
  assert.equal(badFruit.matched[0]?.id, 'bad-fruit');
  assert.equal(badFruit.escalate, false);
  assert.match(badFruit.answer, /不超过订单实付金额/);
  const complaint = answerService('有人吃坏肚子了', staticChainConfig());
  assert.equal(complaint.escalate, true);
  assert.equal(complaint.matched[0]?.id, 'complaint');
  const unknown = answerService('今天几点开门', staticChainConfig());
  assert.equal(unknown.escalate, true);
  assert.match(unknown.answer, /暂未收录/);
});
