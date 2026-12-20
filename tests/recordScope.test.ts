import test from 'node:test';
import assert from 'node:assert/strict';
import { recordsView, tableScopeLabel } from '../src/lib/recordScope';
import { TABLE_SPECS } from '../src/server/tables';

test('读取失败且没有旧记录时显示“读不到”，不落到“还没有记录”', () => {
  assert.deepEqual(recordsView('error', 0), { kind: 'failed' });
  assert.deepEqual(recordsView('loading', 0), { kind: 'loading' });
  assert.deepEqual(recordsView('ready', 0), { kind: 'empty', elsewhere: undefined });
  assert.deepEqual(recordsView('ready', 3), { kind: 'list', stale: false });
});

test('手里有上次的记录时，刷新失败或刷新中都继续显示，并标注是旧的', () => {
  assert.deepEqual(recordsView('error', 2), { kind: 'list', stale: true });
  assert.deepEqual(recordsView('loading', 2), { kind: 'list', stale: true });
});

test('空状态区分“当前会话没有、别的会话有”和“整个店都还没有”', () => {
  // 全店有 13 条、本会话 0 条：是范围问题，不能说成“还没人用过”
  assert.deepEqual(recordsView('ready', 0, 13), { kind: 'empty', elsewhere: 13 });
  assert.deepEqual(recordsView('ready', 0, 0), { kind: 'empty', elsewhere: 0 });
  // 不知道全店有多少时不下结论
  assert.deepEqual(recordsView('ready', 0, undefined), { kind: 'empty', elsewhere: undefined });
});

test('底表的范围说明区分全店共用和本店全部会话', () => {
  assert.equal(tableScopeLabel('store'), '全店共用');
  assert.equal(tableScopeLabel(undefined), '全店共用');
  assert.equal(tableScopeLabel('session'), '本店全部会话');
  assert.equal(tableScopeLabel('session', 4), '本店全部会话（4 个会话）');
});

test('每张底表都标了范围；只有带会话列的表才是会话表，并且能用 id 认出本会话的行', () => {
  assert.ok(TABLE_SPECS.length >= 16);
  assert.ok(TABLE_SPECS.every(spec => spec.scope === 'store' || spec.scope === 'session'));
  assert.deepEqual(TABLE_SPECS.filter(spec => spec.scope === 'session').map(spec => spec.name), ['action_records', 'campaigns', 'sales_imports', 'write_audit']);
  for (const spec of TABLE_SPECS) {
    const hasSession = spec.columns.some(column => column.name === 'session_id');
    assert.equal(hasSession, spec.scope === 'session', `${spec.name} 的范围和会话列不一致`);
    if (spec.scope === 'session') {
      assert.ok(spec.columns.some(column => column.name === 'session_id' && column.mask === 'session'), `${spec.name} 的会话 ID 必须脱敏`);
      assert.ok(spec.columns.some(column => column.name === 'id'), `${spec.name} 要暴露 id 才能标出本会话的行`);
    }
  }
});
