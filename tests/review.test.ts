import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot } from '../src/lib/demo';
import { computePlan } from '../src/lib/planner';
import { actualFields, nextRound, pendingItems } from '../src/lib/review';
import type { ActionRecord } from '../src/lib/types';

const plan = computePlan(createDemoSnapshot(), 'balanced', 2000, 'base', { bufferPct: 0.08 });
const record = (actuals: ActionRecord['actuals']): ActionRecord => ({ id: 'r1', sessionId: 's', scenario: 'base', plan, aiDecision: null, actuals, createdAt: '2026-12-20T10:00:00Z' });

test('回填区分执行偏差和外部因素，旧记录的一段备注兼容显示', () => {
  const fields = actualFields(record({ revenue: 2930, waste: 0, actions: '旧批按建议价销售', external: '下午下雨' }));
  assert.equal(fields.actions, '旧批按建议价销售');
  assert.equal(fields.external, '下午下雨');
  assert.equal(fields.legacyNote, '');
  const legacy = actualFields(record({ revenue: 100, waste: 1, note: '旧记录备注' }));
  assert.equal(legacy.legacyNote, '旧记录备注');
  assert.equal(legacy.actions, '');
});

test('只回填总收入时列出待核对项，下一轮不生成单品结果', () => {
  const items = pendingItems(record({ revenue: 2930, waste: 1 }));
  assert.ok(items.some(item => item.includes('单品销量')));
  assert.ok(items.some(item => item.includes('执行偏差')));
  assert.ok(items.some(item => item.includes('外部因素')));
  assert.ok(items.some(item => item.includes('报损批次')));
  const complete = pendingItems(record({ revenue: 1, waste: 0, actions: 'a', external: 'b' }));
  assert.equal(complete.length, 1);
  assert.ok(complete[0].includes('单品销量'));
  const next = nextRound(record({ revenue: 2930, waste: 0, actions: 'a', external: '' }));
  assert.equal(next.uses.length, 4);
  assert.ok(!next.uses.some(item => /蓝莓|车厘子|小番茄/.test(item)), '下一轮不采用未经提供的单品结果');
  assert.equal(next.demandLevel, 'base');
  assert.equal(next.budget, 2000);
  assert.match(next.note, /不会从总额推断单品销量/);
});

test('数据版本：同一快照稳定，批次、订单或在途变化就变', () => {
  const snapshot = createDemoSnapshot();
  const a = computePlan(snapshot, 'balanced', 2000, 'base');
  const b = computePlan(snapshot, 'clearance', 1500, 'high', { bufferPct: 0.15 });
  assert.equal(a.dataVersion, b.dataVersion, '同一快照的数据版本不随杠杆变化');
  const changed = { ...snapshot, batches: snapshot.batches.map((batch, index) => index === 0 ? { ...batch, quantity: batch.quantity - 1 } : batch) };
  assert.notEqual(computePlan(changed).dataVersion, a.dataVersion);
  const incomingChanged = { ...snapshot, incoming: snapshot.incoming.map((item, index) => index === 0 ? { ...item, quantity: item.quantity + 1 } : item) };
  assert.notEqual(computePlan(incomingChanged).dataVersion, a.dataVersion, '在途变了数据版本也要变');
});
