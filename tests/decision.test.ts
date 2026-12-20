import test from 'node:test';
import assert from 'node:assert/strict';
import { applyScenario, createDemoSnapshot } from '../src/lib/demo';
import { computePlan } from '../src/lib/planner';
import {
  buildCandidate, buildDecisionMessages, candidateId, defaultLevers, factNumbers, fallbackDecision,
  generateCandidates, unmatchedNumbers, validateDecision,
} from '../src/lib/decision';
import { decideDailyPlan } from '../src/server/decision';

const snapshot = createDemoSnapshot();
const budget = 2000;
const candidates = generateCandidates(snapshot, budget);
const pick = (id: string) => candidates.find(candidate => candidate.id === id)!;

test('引擎生成 27 种做法，每种都不超预算、id 唯一，结果和 computePlan 一致', () => {
  assert.equal(candidates.length, 27);
  assert.equal(new Set(candidates.map(candidate => candidate.id)).size, 27);
  for (const candidate of candidates) {
    assert.ok(Math.round(candidate.purchaseAmount * 100) <= budget * 100, `${candidate.id} 超预算`);
    assert.ok(candidate.shortageRisk >= 0 && candidate.leftover >= 0);
    assert.equal(candidate.id, candidateId(candidate.levers));
  }
  const chosen = pick('clearance-0-base');
  const plan = computePlan(snapshot, 'clearance', budget, 'base', { bufferPct: 0 });
  assert.equal(chosen.estimatedTodayRevenue, plan.estimatedTodayRevenue);
  assert.equal(chosen.purchaseAmount, plan.purchaseAmount);
  assert.equal(chosen.expiryRemaining, plan.expiryRemaining);
  assert.equal(chosen.restockBoxes, plan.restock.reduce((sum, row) => sum + row.suggestedQuantity, 0));
  // 默认杠杆算出来就是原来的平衡经营方案
  const fallback = buildCandidate(snapshot, budget, defaultLevers);
  assert.equal(fallback.id, 'balanced-8-base');
  assert.equal(fallback.estimatedTodayRevenue, computePlan(snapshot, 'balanced', budget, 'base').estimatedTodayRevenue);
});

test('模型的选择必须指向真实候选或在杠杆范围内，否则退回规则建议', () => {
  const valid = validateDecision({ choiceId: 'steady-15-high', confidence: 'high', headline: '今天少让价', reason: '毛利更高', watch: '', actions: [], rejected: [{ choiceId: 'clearance-0-base', why: '让价太多' }] }, candidates);
  assert.ok(valid);
  assert.deepEqual(valid.levers, pick('steady-15-high').levers);
  assert.equal(valid.choiceId, 'steady-15-high');
  assert.deepEqual(valid.rejected, [{ choiceId: 'clearance-0-base', why: '让价太多' }]);

  assert.equal(validateDecision({ choiceId: 'no-such-plan', headline: 'x', reason: 'y' }, candidates), null);
  assert.equal(validateDecision({ headline: 'x', reason: 'y' }, candidates), null);
  assert.equal(validateDecision({ choiceId: 'balanced-8-base', reason: '缺少标题' }, candidates), null);
  assert.equal(validateDecision('not an object', candidates), null);

  const leversOnly = validateDecision({ levers: { pricing: 'clearance', bufferPct: 0.5, demandLevel: 'high' }, headline: 'x', reason: 'y' }, candidates);
  assert.ok(leversOnly);
  assert.deepEqual(leversOnly.levers, { pricing: 'clearance', bufferPct: 0.2, demandLevel: 'high' });
  // 20% 在允许范围内但不在三档候选里：照它给的数值算，choiceId 留空
  assert.equal(leversOnly.choiceId, null);
  const inTable = validateDecision({ levers: { pricing: 'clearance', bufferPct: 0.15, demandLevel: 'high' }, headline: 'x', reason: 'y' }, candidates);
  assert.equal(inTable?.choiceId, 'clearance-15-high');
  const negative = validateDecision({ levers: { bufferPct: -1 }, headline: 'x', reason: 'y' }, candidates);
  assert.equal(negative?.levers.bufferPct, 0);
  const stringBuffer = validateDecision({ levers: { bufferPct: '0.08', pricing: 'clearance' }, headline: 'x', reason: 'y' }, candidates);
  assert.deepEqual(stringBuffer?.levers, { pricing: 'clearance', bufferPct: 0.08, demandLevel: 'base' });
});

test('理由里的金额和三位数要能在候选结果里找到，百分比和个位数不核对', () => {
  const facts = factNumbers(snapshot, budget, pick('balanced-8-base'));
  const revenue = pick('balanced-8-base').estimatedTodayRevenue;
  assert.deepEqual(unmatchedNumbers(`预计销售额 ${revenue} 元，让价 35%，26 盒今天卖完。`, facts), []);
  assert.deepEqual(unmatchedNumbers('采购额 ¥99999，另需 888 元。', facts), ['99999', '888']);
});

test('提示词包含当天事实、27 行候选和明确的输出格式', () => {
  const messages = buildDecisionMessages({ snapshot, budget, candidates, goal: '这周想清库存' });
  assert.match(messages.system, /只返回一个 JSON 对象/);
  assert.match(messages.system, /choiceId/);
  assert.match(messages.user, /当天事实/);
  assert.match(messages.user, /店主目标":"这周想清库存"/);
  assert.equal((messages.user.match(/"id":/g) ?? []).length, 27);
});

test('模型给出合法选择时按它的杠杆出决策，数字与引擎一致', async () => {
  const target = pick('clearance-0-base');
  const raw = JSON.stringify({
    choiceId: target.id, levers: { pricing: 'clearance', bufferPct: 0, demandLevel: 'base' }, confidence: 'high',
    headline: '今天优先清掉到期蓝莓', reason: `到期余货 ${target.expiryRemaining} 盒，销售额 ${target.estimatedTodayRevenue} 元。`, watch: '看下午客流',
    actions: ['临期蓝莓摆到门口'], rejected: [{ choiceId: 'balanced-8-base', why: '到期余货更多' }],
  });
  const result = await decideDailyPlan({ snapshot, budget, callModel: async () => raw });
  assert.equal(result.source, 'deepseek');
  assert.equal(result.trace.name, 'choose_daily_plan');
  assert.equal(result.trace.ok, true);
  assert.deepEqual(result.decision.levers, target.levers);
  assert.equal(result.decision.confidence, 'high');
  assert.deepEqual(result.decision.actions, ['临期蓝莓摆到门口']);
  assert.deepEqual(result.decision.warnings, []);
  const plan = computePlan(snapshot, result.decision.levers.pricing, budget, result.decision.levers.demandLevel, { bufferPct: result.decision.levers.bufferPct });
  assert.equal(plan.estimatedTodayRevenue, target.estimatedTodayRevenue);
  assert.equal(plan.purchaseAmount, target.purchaseAmount);
});

test('模型编造表外数字时加上提醒，但仍采用它的选择', async () => {
  const raw = JSON.stringify({ choiceId: 'balanced-8-base', headline: '按平衡经营', reason: '预计销售额 12345.67 元。' });
  const result = await decideDailyPlan({ snapshot, budget, callModel: async () => raw });
  assert.equal(result.source, 'deepseek');
  assert.match(result.decision.warnings[0], /12345\.67.*请以下方表格为准/);
});

test('模型选择无效、返回垃圾或超时，都回退到规则建议并说明原因', async () => {
  const invalid = await decideDailyPlan({ snapshot, budget, demandLevel: 'low', callModel: async () => JSON.stringify({ choiceId: 'made-up', headline: 'x', reason: 'y' }) });
  assert.equal(invalid.source, 'rules');
  assert.equal(invalid.trace.ok, false);
  assert.deepEqual(invalid.decision.levers, { pricing: 'balanced', bufferPct: 0.08, demandLevel: 'low' });
  assert.match(invalid.decision.warnings[0], /不在候选范围内/);
  assert.match(invalid.decision.headline, /今天先处理 \d+ 盒今天到期的货/);

  const garbage = await decideDailyPlan({ snapshot, budget, callModel: async () => '抱歉，我无法决定。' });
  assert.equal(garbage.source, 'rules');
  assert.match(garbage.decision.warnings[0], /不是合法 JSON/);

  const broken = await decideDailyPlan({ snapshot, budget, callModel: async () => { throw new Error('网络错误'); } });
  assert.equal(broken.source, 'rules');
  assert.match(broken.decision.warnings[0], /暂时不可用/);

  const aborted = await decideDailyPlan({ snapshot, budget, callModel: async () => { const error = new Error('aborted'); error.name = 'AbortError'; throw error; } });
  assert.match(aborted.decision.warnings[0], /响应超时/);
});

test('没有配置模型时不发请求，直接给出默认杠杆的规则建议', async () => {
  const previous = process.env.DEEPSEEK_API_KEY;
  delete process.env.DEEPSEEK_API_KEY;
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; throw new Error('不应调用'); }) as typeof fetch;
  try {
    const result = await decideDailyPlan({ snapshot, budget });
    assert.equal(calls, 0);
    assert.equal(result.source, 'rules');
    assert.deepEqual(result.decision.levers, defaultLevers);
    assert.match(result.decision.warnings[0], /AI 未连接/);
    const plan = computePlan(snapshot, 'balanced', budget, 'base');
    assert.equal(result.decision.reason, plan.recommendation);
    assert.deepEqual(fallbackDecision(plan, defaultLevers, '说明').warnings, ['说明']);
  } finally {
    globalThis.fetch = originalFetch;
    if (previous !== undefined) process.env.DEEPSEEK_API_KEY = previous;
  }
});

test('换情景时候选跟着变：新增订单后高需求候选的缺货风险更低', () => {
  const withOrder = generateCandidates(applyScenario(snapshot, 'new-order'), budget);
  assert.equal(withOrder.length, 27);
  const highDemand = withOrder.filter(candidate => candidate.levers.demandLevel === 'high');
  const baseDemand = withOrder.filter(candidate => candidate.levers.demandLevel === 'base');
  const sumRisk = (rows: typeof withOrder) => rows.reduce((sum, row) => sum + row.shortageRisk, 0);
  assert.ok(sumRisk(highDemand) <= sumRisk(baseDemand));
});
