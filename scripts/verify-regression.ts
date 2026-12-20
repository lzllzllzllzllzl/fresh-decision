import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { recommendAssortment, staticChainConfig } from '../src/lib/chain';
import { createDemoSnapshot } from '../src/lib/demo';
import { computePlan } from '../src/lib/planner';

/**
 * 回归门槛（整改清单第六节）里可以用接口和纯函数核对的部分：
 *   1. 17 张底表、4 类配置表单；
 *   2. 四档试销预算；
 *   3. 四档投放预算 × 三个目标；
 *   4. 五种经营情景（含库存工具失败时采用方案被拒）；
 *   5. 六个主页面（前端路由，浏览器里另行核对）。
 * 用法：先启动本地服务，再执行 node --env-file=.env.runtime.local --import tsx scripts/verify-regression.ts [target]
 */
const target = process.argv[2] || 'http://127.0.0.1:4173';
assert.ok(target.startsWith('https://') || /^http:\/\/127\.0\.0\.1:\d+$/.test(target), '只允许本地地址或 HTTPS 地址');
const get = async <T>(path: string) => {
  const response = await fetch(`${target}${path}`, { signal: AbortSignal.timeout(30000) });
  return { status: response.status, body: await response.json() as T };
};
const results: { name: string; ok: boolean; detail: unknown }[] = [];
const check = (name: string, ok: boolean, detail: unknown = {}) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '通过' : '失败'}：${name}`, ok ? '' : JSON.stringify(detail));
};

// 1. 17 张底表 + 4 类配置表单
const tables = await get<{ tables: { name: string; label: string; editable: string[]; insertable: boolean }[] }>('/api/tables');
assert.ok(tables.status === 200, '底表接口不可用');
check('17 张底表都可访问', tables.body.tables.length === 17, { count: tables.body.tables.length });
const editable = tables.body.tables.filter(table => table.editable.length > 0);
check('4 类配置表单可编辑', editable.length === 4 && editable.every(table => table.editable.length > 0), editable.map(table => table.name));
check('2 张表支持新增行', editable.filter(table => table.insertable).length === 2, editable.filter(table => table.insertable).map(table => table.name));

// 2. 四档试销预算
const snapshot = createDemoSnapshot();
const config = staticChainConfig();
for (const budget of [200, 300, 500, 800]) {
  const plan = recommendAssortment(snapshot, config, { budget });
  const cost = plan.rows.reduce((sum, row) => sum + row.trialCost, 0);
  const unitsOk = plan.rows.every(row => row.suggestedTrial >= 3 && row.suggestedTrial <= 12);
  check(`试销预算 ¥${budget}：成本可复算且不超预算（只剩一个候选时除外）`, cost <= budget + 0.001 || plan.rows.length === 1, { cost, budget, rows: plan.rows.length });
  check(`试销预算 ¥${budget}：试销量在 3–12 之间`, unitsOk);
}

// 3. 四档投放预算 × 三个目标
for (const budget of [100, 300, 500, 1000]) {
  for (const objective of ['traffic', 'revenue', 'clearance'] as const) {
    const response = await get<{ promotion: { allocated: number; budget: number; rows: { name: string }[]; recommendation: string } }>(`/api/chain?scenario=base&selectionBudget=300&promotionBudget=${budget}&objective=${objective}`);
    assert.ok(response.status === 200, `投放接口 ${budget}/${objective} 不可用`);
    const plan = response.body.promotion;
    const consistent = plan.allocated <= plan.budget + 0.001 && plan.rows.every(row => plan.recommendation.includes(row.name));
    check(`投放 ¥${budget} / ${objective}：分配不超上限，推荐与分配一致`, consistent, { allocated: plan.allocated, budget: plan.budget });
  }
}

// 4. 五种经营情景
for (const scenario of ['base', 'market-drop', 'new-order', 'data-short', 'tool-error']) {
  const response = await get<{ snapshot?: { source: string } }>(`/api/snapshot?scenario=${scenario}`);
  check(`情景 ${scenario}：快照可读取`, response.status === 200 && Boolean(response.body.snapshot), { status: response.status });
}
const blocked = await fetch(`${target}/api/actions`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ scenario: 'tool-error', strategy: 'balanced', budget: 2000, demandLevel: 'base', sessionId: '00000000-0000-4000-8000-000000000000' }),
});
check('库存工具失败时采用方案被拒（409）', blocked.status === 409, { status: blocked.status });

// 5. 计算一致性：同一快照下，价格/补货/预算的汇总可复算
const plan = computePlan(snapshot, 'balanced', 2000, 'base', { bufferPct: 0.08 });
const restockCost = plan.restock.reduce((sum, row) => sum + row.amount, 0);
check('补货金额 = 各行金额之和', Math.abs(restockCost - plan.purchaseAmount) < 0.01, { restockCost, purchaseAmount: plan.purchaseAmount });
const pricingTotal = plan.pricing.reduce((sum, row) => sum + row.estimatedSold * row.suggestedPrice, 0);
check('预计销售额 = Σ 预计销量 × 建议价', Math.abs(pricingTotal - plan.estimatedTodayRevenue) < 0.05, { pricingTotal, estimatedTodayRevenue: plan.estimatedTodayRevenue });

await writeFile('docs/verification/regression-results.json', JSON.stringify({ target, checkedAt: new Date().toISOString(), results }, null, 2) + '\n');
const failed = results.filter(result => !result.ok);
console.log(`\n回归门槛：${results.length - failed.length}/${results.length} 项通过。`);
if (failed.length) process.exit(1);
