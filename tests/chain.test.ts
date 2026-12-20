import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot } from '../src/lib/demo';
import {
  answerService,
  candidateUnits,
  planPromotion,
  recommendAssortment,
  staticChainConfig,
  suggestAcquisition,
  summarizeSelection,
} from '../src/lib/chain';
import { validateCandidateUnits } from '../src/lib/writeLogic';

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

const pick = (config: ReturnType<typeof staticChainConfig>, id: string) => config.catalogCandidates.find(candidate => candidate.id === id)!;
const priceOf = (config: ReturnType<typeof staticChainConfig>, row: { id: string }) => pick(config, row.id).purchasePrice;

test('袋装、盒装、按份的商品各用自己的销售单位，摘要和明细一致', () => {
  const base = staticChainConfig();
  const config = { ...base, catalogCandidates: [pick(base, 'apple'), pick(base, 'grape'), pick(base, 'banana')] };
  const plan = recommendAssortment(snapshot, config, { budget: 300, limit: 3 });
  const byName = Object.fromEntries(plan.rows.map(row => [row.name, row]));
  assert.equal(byName['苹果'].unit, '袋');
  assert.equal(byName['苹果'].purchaseUnit, '袋');
  assert.equal(byName['阳光玫瑰'].unit, '盒');
  assert.equal(byName['香蕉'].unit, '份');
  for (const row of plan.rows) {
    assert.equal(row.unit, pick(config, row.id).unit, row.name);
    assert.ok(plan.recommendation.includes(`${row.name} ${row.suggestedTrial} ${row.unit}`), row.name);
  }
  assert.doesNotMatch(plan.recommendation, /苹果 \d+ 盒|香蕉 \d+ 盒/);
});

test('六节点摘要里的选品一句话也带各自单位，不写死“盒”', () => {
  const config = staticChainConfig();
  const plan = recommendAssortment(snapshot, config, { budget: 300, limit: 3 });
  const summary = summarizeSelection(plan.rows);
  assert.equal(summary.split('、').length, 3);
  for (const row of plan.rows) assert.ok(summary.includes(`${row.name} ${row.suggestedTrial} ${row.unit}`), row.name);
  const changed = recommendAssortment(snapshot, { ...config, catalogCandidates: [{ ...pick(config, 'apple'), unit: '包' }, pick(config, 'grape')] }, { budget: 300 });
  assert.ok(summarizeSelection(changed.rows).includes(`苹果 ${changed.rows.find(row => row.id === 'apple')!.suggestedTrial} 包`));
});

test('修改配置里的单位后，试销摘要同步更新', () => {
  const base = staticChainConfig();
  const config = { ...base, catalogCandidates: [{ ...pick(base, 'apple'), unit: '包' }, pick(base, 'grape')] };
  const plan = recommendAssortment(snapshot, config, { budget: 300, limit: 2 });
  const apple = plan.rows.find(row => row.id === 'apple')!;
  assert.equal(apple.unit, '包');
  assert.ok(plan.recommendation.includes(`苹果 ${apple.suggestedTrial} 包`));
});

test('试销量乘采购价等于试销成本；抬到起订量后超出预算就减少候选', () => {
  const config = staticChainConfig();
  for (const budget of [200, 300, 500, 800]) {
    const plan = recommendAssortment(snapshot, config, { budget });
    assert.ok(plan.rows.length >= 1, `budget ${budget}`);
    for (const row of plan.rows) {
      assert.ok(row.suggestedTrial >= 3 && row.suggestedTrial <= 12, `${row.name} budget ${budget}`);
      assert.equal(row.trialCost, Math.round(row.suggestedTrial * priceOf(config, row) * 100) / 100);
      assert.equal(row.meetsMinOrder, row.suggestedTrial >= row.minOrder, row.name);
    }
    const sum = Math.round(plan.rows.reduce((total, row) => total + row.trialCost, 0) * 100) / 100;
    assert.equal(plan.totalTrialCost, sum);
    assert.ok(sum <= budget || plan.rows.length === 1, `budget ${budget} cost ${sum}`);
  }
  const single = recommendAssortment(snapshot, config, { budget: 20, limit: 1 });
  assert.ok(single.totalTrialCost > 20);
  assert.ok(single.warnings.some(warning => warning.includes('超出预算')));
  assert.match(single.recommendation, /不够覆盖最小起订量/);
});

test('采购单位与销售单位不同时，有换算依据才换算，没有依据不自行推算', () => {
  assert.deepEqual(candidateUnits({ unit: '袋' }), { salesUnit: '袋', purchaseUnit: '袋', unitsPerPurchaseUnit: 1, conversionKnown: true });
  // 单位相同就不换算，即使填了数字
  assert.equal(candidateUnits({ unit: '袋', purchaseUnit: '袋', unitsPerPurchaseUnit: 5 }).unitsPerPurchaseUnit, 1);
  assert.deepEqual(candidateUnits({ unit: '袋', purchaseUnit: '箱', unitsPerPurchaseUnit: 4 }), { salesUnit: '袋', purchaseUnit: '箱', unitsPerPurchaseUnit: 4, conversionKnown: true });
  assert.equal(candidateUnits({ unit: '袋', purchaseUnit: '箱', unitsPerPurchaseUnit: null }).conversionKnown, false);
  assert.equal(candidateUnits({ unit: '袋', purchaseUnit: '箱', unitsPerPurchaseUnit: 0 }).conversionKnown, false);

  const base = staticChainConfig();
  const apple = pick(base, 'apple');
  const config = { ...base, catalogCandidates: [
    { ...apple, purchaseUnit: '箱', unitsPerPurchaseUnit: 4, minOrder: 3 },
    { ...apple, id: 'apple-no-factor', name: '苹果（缺换算）', purchaseUnit: '箱', unitsPerPurchaseUnit: null },
    { ...apple, id: 'apple-big', name: '苹果（整箱）', purchaseUnit: '箱', unitsPerPurchaseUnit: 20, minOrder: 1 },
  ] };
  const plan = recommendAssortment(snapshot, config, { budget: 400, limit: 3 });
  const byName = Object.fromEntries(plan.rows.map(row => [row.name, row]));
  const converted = byName['苹果'];
  assert.equal(converted.minOrderUnits, 12);
  assert.equal(converted.suggestedTrial, 12);
  assert.equal(converted.meetsMinOrder, true);
  assert.equal(converted.trialCost, Math.round(12 * apple.purchasePrice * 100) / 100);
  const noFactor = byName['苹果（缺换算）'];
  assert.equal(noFactor.conversionKnown, false);
  assert.equal(noFactor.minOrderUnits, 0);
  const big = byName['苹果（整箱）'];
  assert.equal(big.minOrderUnits, 20);
  assert.equal(big.meetsMinOrder, false);
  assert.ok(plan.warnings.some(warning => warning.includes('苹果（缺换算）') && warning.includes('没有换算依据')));
  assert.ok(plan.warnings.some(warning => warning.includes('苹果（整箱）') && warning.includes('至少 20 袋')));
});

test('配置写入前后端共用一条单位检查：采购单位不同时必须有换算依据', () => {
  assert.deepEqual(validateCandidateUnits({ unit: '袋' }), []);
  assert.deepEqual(validateCandidateUnits({ unit: '袋', purchase_unit: '', units_per_purchase_unit: 4 }), []);
  assert.deepEqual(validateCandidateUnits({ unit: '袋', purchase_unit: '箱', units_per_purchase_unit: 4 }), []);
  assert.deepEqual(validateCandidateUnits({ unit: '袋', purchase_unit: '箱' }), ['采购单位（箱）与销售单位（袋）不同，必须填写每采购单位含多少销售单位，否则无法换算']);
  assert.equal(validateCandidateUnits({ unit: '袋', purchase_unit: '箱', units_per_purchase_unit: 0 }).length, 1);
  assert.deepEqual(validateCandidateUnits({ unit: '袋', units_per_purchase_unit: 0 }), ['每采购单位含多少销售单位必须是大于 0 的数字']);
});

test('获客卡的销量单位来自在售商品：单位一致用该单位，不一致就不写具体单位', () => {
  assert.equal(suggestAcquisition(snapshot, staticChainConfig()).quantityUnit, '盒');
  const mixed = { ...snapshot, products: snapshot.products.map((product, index) => index === 0 ? { ...product, unit: '袋' } : product) };
  assert.equal(suggestAcquisition(mixed, staticChainConfig()).quantityUnit, '件');
});
