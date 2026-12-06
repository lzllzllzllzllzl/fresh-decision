import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarDay, freshnessLabel, saleableDays } from '../src/lib/freshness';

test('paper calendar includes the final saleable day and shows no folds after expiry', () => {
  assert.equal(saleableDays(0), 1);
  assert.equal(freshnessLabel(0), '今天最后可售');
  assert.equal(saleableDays(4), 5);
  assert.equal(freshnessLabel(4), '还可售 5 天');
  assert.equal(saleableDays(-1), 0);
  assert.equal(saleableDays(-8), 0);
  assert.equal(freshnessLabel(-1), '已过可售期');
});

test('paper calendar uses the store date and crosses month/year boundaries', () => {
  assert.equal(calendarDay('2026-12-06', 0), '12/6');
  assert.equal(calendarDay('2026-12-31', 1), '1/1');
  assert.equal(calendarDay('2028-02-28', 1), '2/29');
});
