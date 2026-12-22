import test from 'node:test';
import assert from 'node:assert/strict';
import { applyScenario, createDemoSnapshot } from '../src/lib/demo';
import { computePlan } from '../src/lib/planner';
import {
  buildCandidate, buildDecisionMessages, candidateId, defaultLevers, extractJson, factNumbers, fallbackDecision,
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

test('模型把候选 id 写进给店主看的文字时，统一替换成中文杠杆说法', () => {
  const decoded = validateDecision({
    choiceId: 'balanced-0-high', headline: 'balanced-0-high 更合适',
    reason: 'balanced-0-high 与 balanced-8-high、balanced-15-high 缺货风险同为 0 盒，balanced-0-high 明日余量最少。',
    watch: '留意 clearance-0-base 的到期余货', actions: ['按 balanced-0-high 执行'],
    rejected: [{ choiceId: 'steady-15-high', why: 'steady-15-high 到期余货更多' }],
  }, candidates);
  assert.ok(decoded);
  assert.equal(decoded.headline, '平衡经营（缓冲 0%、需求偏高）更合适');
  assert.match(decoded.reason, /平衡经营（缓冲 0%、需求偏高）与平衡经营（缓冲 8%、需求偏高）/);
  assert.doesNotMatch(decoded.reason, /balanced-/);
  assert.doesNotMatch(decoded.watch, /clearance-/);
  assert.doesNotMatch(decoded.actions[0], /balanced-/);
  assert.doesNotMatch(decoded.rejected[0].why, /steady-/);
  assert.equal(decoded.rejected[0].choiceId, 'steady-15-high');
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
  assert.match(messages.system, /默认的取舍顺序/);
  assert.match(messages.system, /必须逐级执行/);
  assert.match(messages.system, /不要因为某一档缓冲/);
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

test('模型回复里夹带思考段、代码围栏、解释或被截断时，也能取出 JSON', () => {
  assert.deepEqual(extractJson('{"choiceId":"balanced-8-base"}'), { choiceId: 'balanced-8-base' });
  assert.deepEqual(extractJson('```json\n{"choiceId":"balanced-8-base"}\n```'), { choiceId: 'balanced-8-base' });
  assert.deepEqual(extractJson('<think>先比较一下</think>\n好的：```JSON\n{"choiceId":"balanced-8-base","levers":{"bufferPct":0.08}}\n```'), { choiceId: 'balanced-8-base', levers: { bufferPct: 0.08 } });
  assert.deepEqual(extractJson('前面是一句解释\n{"choiceId":"balanced-8-base"}\n后面又是一句'), { choiceId: 'balanced-8-base' });
  // 被截断：补齐引号和括号，丢掉没写完的最后一项
  assert.deepEqual(extractJson('{"choiceId":"clearance-0-base","reason":"到期余货 0 盒","actions":["摆到门口","贴临期标'), { choiceId: 'clearance-0-base', reason: '到期余货 0 盒', actions: ['摆到门口'] });
  assert.deepEqual(extractJson('{"choiceId":"clearance-0-base","headline":"x","reason":"y","rejected":[{"choiceId":"balanced-8-base","why":"余'), { choiceId: 'clearance-0-base', headline: 'x', reason: 'y', rejected: [{ choiceId: 'balanced-8-base', why: '余' }] });
  assert.deepEqual(extractJson('{"choiceId":"balanced-8-base","levers":{"pricing":"steady",'), { choiceId: 'balanced-8-base', levers: { pricing: 'steady' } });
  assert.equal(extractJson('抱歉，我无法决定。'), null);
  assert.equal(extractJson('[1,2,3]'), null);
  assert.equal(extractJson(''), null);
});

test('输出被 max_tokens 截断时照样采用，只丢掉没写完的部分', async () => {
  const truncated = await decideDailyPlan({ snapshot, budget, callModel: async () => ({ content: '{"choiceId":"steady-15-high","confidence":"high","headline":"今天少让价","reason":"毛利更高。","actions":["照常陈列","贴新', finishReason: 'length' }) });
  assert.equal(truncated.source, 'deepseek');
  assert.equal(truncated.decision.choiceId, 'steady-15-high');
  assert.equal(truncated.decision.confidence, 'high');
  assert.deepEqual(truncated.decision.actions, ['照常陈列']);
});

test('第一轮回复不是 JSON 或选择无效时，带着具体问题让模型重发一次', async () => {
  const turns: { role: string; content: string }[][] = [];
  let calls = 0;
  const result = await decideDailyPlan({ snapshot, budget, callModel: async (messages) => {
    calls += 1;
    turns.push(messages.map(message => ({ role: message.role, content: message.content })));
    return calls === 1 ? '我先比较一下这 27 种做法……' : JSON.stringify({ choiceId: 'clearance-0-base', headline: '先清到期蓝莓', reason: '到期余货 0 盒。' });
  } });
  assert.equal(calls, 2);
  assert.equal(result.source, 'deepseek');
  assert.equal(result.decision.choiceId, 'clearance-0-base');
  assert.deepEqual(turns[1].map(message => message.role), ['system', 'user', 'assistant', 'user']);
  assert.equal(turns[1][2].content, '我先比较一下这 27 种做法……');
  assert.match(turns[1][3].content, /JSON 对象/);

  let again = 0;
  const invalidThenValid = await decideDailyPlan({ snapshot, budget, callModel: async (messages) => {
    again += 1;
    if (again === 1) return JSON.stringify({ choiceId: 'made-up', headline: 'x', reason: 'y' });
    assert.match(messages[messages.length - 1].content, /choiceId 不在候选表里/);
    return JSON.stringify({ choiceId: 'balanced-8-base', headline: '按平衡经营', reason: '到期余货 0 盒。' });
  } });
  assert.equal(invalidThenValid.source, 'deepseek');
  assert.equal(again, 2);
});

test('两轮都不行才回退，并在调用记录里留下诊断信息', async () => {
  const replies = [JSON.stringify({ choiceId: 'made-up', headline: 'x', reason: 'y' }), '还是不行'];
  const failed = await decideDailyPlan({ snapshot, budget, callModel: async () => replies.shift() as string });
  assert.equal(failed.source, 'rules');
  assert.equal(failed.trace.ok, false);
  assert.match(failed.decision.warnings[0], /不是合法 JSON/);
  assert.deepEqual((failed.trace.result as { debug: unknown }).debug, { finishReason: null, reasoningChars: null, completionTokens: null, preview: '还是不行' });

  const wrongTwice = await decideDailyPlan({ snapshot, budget, callModel: async () => ({ content: JSON.stringify({ choiceId: 'made-up', headline: 'x', reason: 'y' }), finishReason: 'stop' }) });
  assert.match(wrongTwice.decision.warnings[0], /不在候选范围内/);
  assert.deepEqual((wrongTwice.trace.result as { debug: unknown }).debug, { finishReason: 'stop', reasoningChars: null, completionTokens: null, preview: JSON.stringify({ choiceId: 'made-up', headline: 'x', reason: 'y' }) });

  // 正文为空（比如思考太长把输出用完了）也先重试一次，两次都空才回退
  const blankReplies = ['   ', ''];
  const blank = await decideDailyPlan({ snapshot, budget, callModel: async () => blankReplies.shift() as string });
  assert.equal(blankReplies.length, 0);
  assert.match(blank.decision.warnings[0], /没有返回内容/);
  assert.deepEqual((blank.trace.result as { debug: unknown }).debug, { finishReason: null, reasoningChars: null, completionTokens: null, preview: '' });
});

test('真实调用：普通模式、输出长度放宽，只思考没正文时会再要一次', async () => {
  const previousKey = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'test-key';
  const originalFetch = globalThis.fetch;
  const sent: { bodies: Record<string, unknown>[] } = { bodies: [] };
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.bodies.push(body);
    // 第一次只有思考没有正文，第二次正常给出 JSON
    const message = sent.bodies.length === 1
      ? { content: '', reasoning_content: '想一想' }
      : { content: JSON.stringify({ choiceId: 'clearance-0-base', headline: '先清到期蓝莓', reason: '到期余货 0 盒。' }) };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: sent.bodies.length === 1 ? 'length' : 'stop' }], usage: { completion_tokens: 8000 } }), { status: 200 });
  }) as typeof fetch;
  try {
    const result = await decideDailyPlan({ snapshot, budget });
    assert.equal(sent.bodies.length, 2);
    assert.equal(result.source, 'deepseek');
    assert.equal(result.decision.choiceId, 'clearance-0-base');
    for (const body of sent.bodies) {
      assert.equal(body.response_format, undefined);
      assert.equal(body.max_tokens, 8000);
      assert.equal(body.model, 'deepseek-flash');
    }
    const second = sent.bodies[1].messages as { role: string; content: string }[];
    assert.equal(second[second.length - 1].role, 'user');
    assert.match(second[second.length - 1].content, /直接返回一个 JSON 对象/);

    // 两次都只有思考：回退，并记下结束原因、思考长度和 token 用量
    sent.bodies.length = 0;
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      sent.bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(JSON.stringify({ choices: [{ message: { content: '', reasoning_content: '想了很久' }, finish_reason: 'length' }], usage: { completion_tokens: 8000 } }), { status: 200 });
    }) as typeof fetch;
    const emptyReply = await decideDailyPlan({ snapshot, budget });
    assert.equal(sent.bodies.length, 2);
    assert.match(emptyReply.decision.warnings[0], /没有返回内容/);
    assert.deepEqual((emptyReply.trace.result as { debug: unknown }).debug, { finishReason: 'length', reasoningChars: 4, completionTokens: 8000, preview: '' });
  } finally {
    globalThis.fetch = originalFetch;
    if (previousKey === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = previousKey;
  }
});

test('数字核对不把批次号和候选之间的差当成编造', () => {
  const facts = factNumbers(snapshot, budget, pick('balanced-15-base'), candidates);
  const steady = pick('steady-15-base');
  const gain = Math.round((steady.estimatedTodayGrossProfit - pick('balanced-15-base').estimatedTodayGrossProfit) * 100) / 100;
  assert.match(snapshot.batches[0].id, /^[A-Z]+-\d+$/);
  assert.deepEqual(unmatchedNumbers(`为 ${snapshot.batches[0].id} 设临期专区；比少让价少赚 ${gain} 元，预算还剩 ${budget - pick('balanced-15-base').purchaseAmount} 元。`, facts), []);
  // 引用别的候选的指标也算对得上
  const other = pick('clearance-0-base');
  assert.deepEqual(unmatchedNumbers(`优先去库存能清到 ${other.expiryRemaining} 盒到期余货，但毛利只有 ${other.estimatedTodayGrossProfit} 元。`, facts), []);
  // 用当前快照算出的真实数字，而不是写死某一天的值：候选指标会随营业日的星期季节系数变化。
  const purchase = pick('balanced-15-base').purchaseAmount;
  assert.ok(facts.has(purchase));
  assert.deepEqual(unmatchedNumbers(`采购 ${purchase} 元，多花了 99999.99 元。`, facts), ['99999.99']);
});
