import test from 'node:test';
import assert from 'node:assert/strict';
import { dayDelta, ensureCurrentDay, rollOffset, shanghaiToday, translateSeedRows } from '../src/server/rollDay';
import { offsetDate } from '../src/lib/demo';

test('dayDelta 按 UTC 日期计算整天差', () => {
  assert.equal(dayDelta('2026-12-20', '2026-12-21'), 1);
  assert.equal(dayDelta('2026-12-31', '2027-01-01'), 1);
  assert.equal(dayDelta('2026-12-21', '2026-12-21'), 0);
});

test('rollOffset 以流水最新日期锚定到昨天，重复执行偏移为 0（幂等）', () => {
  const today = '2026-12-21';
  // 旧营业日 12-20，流水最后 12-19 → 需 +1
  assert.equal(rollOffset([{ sale_date: '2026-12-19' }, { sale_date: '2026-12-18' }], '2026-12-20', today), 1);
  // 已经平移过：流水最后已是昨天 12-20 → 偏移 0，不会再推一次
  assert.equal(rollOffset([{ sale_date: '2026-12-20' }], '2026-12-20', today), 0);
  // 没有流水时回退为营业日差值
  assert.equal(rollOffset([], '2026-12-19', today), 2);
});

test('平移只改日期与日期后缀 ID，数量价格原样保留（保证校准数字不变）', () => {
  const out = translateSeedRows({
    batches: [
      { id: 'BL-1217', product_id: 'blueberry', arrived_on: '2026-12-17', sell_by: '2026-12-20', quantity: 26, cost: 13, quality: 'last-day' },
      { id: 'CH-1218', product_id: 'cherry', arrived_on: '2026-12-18', sell_by: '2026-12-21', quantity: 18, cost: 33, quality: 'aging' },
    ],
    sales: [
      { product_id: 'blueberry', sale_date: '2026-12-19', quantity: 46, price: 19.9, stockout: false },
    ],
    prices: [{ product_id: 'blueberry', price_date: '2026-12-20', reference_price: 19.9 }],
    incoming: [
      { id: 'IN-BL-1221', product_id: 'blueberry', arrival_date: '2026-12-21', quantity: 12, cost: 12.5 },
    ],
  }, 1);

  assert.equal(out.batches[0].arrivedOn, '2026-12-18');
  assert.equal(out.batches[0].sellBy, '2026-12-21');
  assert.equal(out.batches[0].id, 'BL-1218');
  assert.equal(out.batches[0].quantity, 26);
  assert.equal(out.batches[0].cost, 13);
  assert.equal(out.batches[1].id, 'CH-1219');
  assert.equal(out.sales[0].date, '2026-12-20');
  assert.equal(out.sales[0].quantity, 46);
  assert.equal(out.prices[0].date, '2026-12-21');
  assert.equal(out.incoming[0].date, '2026-12-22');
  assert.equal(out.incoming[0].id, 'IN-BL-1222');
  assert.equal(out.incoming[0].quantity, 12);
});

type Q = { sql: string; params: unknown[] };
function makeSql(currentDate: string | null, rows?: { batches?: unknown[]; sales?: unknown[]; prices?: unknown[]; incoming?: unknown[] }) {
  const writeQueries: Q[] = [];
  let writeCount = 0;
  const rowsFor = (text: string) => {
    if (text.includes('simulation_date FROM stores')) return currentDate === null ? [] : [{ simulation_date: currentDate }];
    return [];
  };
  const sql = {
    // 返回可 await 出行、同时携带 sql/params 的描述符（真实 neon 的 QueryPromise 同理）。
    query(text: string, params: unknown[] = []) {
      return { sql: text, params, then(resolve: (value: unknown) => void) { resolve(rowsFor(text)); } };
    },
    async transaction(queries: Q[]) {
      const first = queries[0]?.sql ?? '';
      if (first.includes('FROM batches')) {
        // 读取四张种子表的事务，顺序与 ensureCurrentDay 一致。
        return [rows?.batches ?? [], rows?.sales ?? [], rows?.prices ?? [], rows?.incoming ?? []];
      }
      writeCount += 1;
      writeQueries.push(...queries);
      return [];
    },
  };
  return { sql: sql as unknown as Parameters<typeof ensureCurrentDay>[0], getWriteCount: () => writeCount, writeQueries };
}

test('营业日停在过去时执行平移写事务，并把 stores 推进到今天', async () => {
  const yesterday = offsetDate(shanghaiToday(), -1);
  const { sql, getWriteCount, writeQueries } = makeSql(yesterday, {
    batches: [{ id: 'BL-1217', product_id: 'blueberry', arrived_on: offsetDate(yesterday, -3), sell_by: yesterday, quantity: 26, cost: 13, quality: 'last-day' }],
  });
  const result = await ensureCurrentDay(sql);
  assert.equal(result.rolled, true);
  assert.equal(result.from, yesterday);
  assert.equal(result.today, shanghaiToday());
  assert.equal(result.delta, 1);
  assert.equal(getWriteCount(), 1);
  const update = writeQueries.find(q => q.sql.startsWith('UPDATE stores'));
  assert.ok(update, '应更新 stores.simulation_date');
  assert.deepEqual(update?.params, ['demo-fruit-shop', shanghaiToday()]);
  const batchInsert = writeQueries.find(q => q.sql.includes('INSERT INTO batches'));
  assert.ok(batchInsert, '应写回平移后的批次');
  assert.equal(batchInsert?.params[3], shanghaiToday(), 'sell_by 应平移到今天');
  // 只删种子行：店主补录的批次和在途留在真实日期，不能被跨天滚动清掉。
  assert.ok(writeQueries.find(q => q.sql.startsWith('DELETE FROM batches') && q.sql.includes("source='seed'")));
  assert.ok(writeQueries.find(q => q.sql.startsWith('DELETE FROM incoming_shipments') && q.sql.includes("source='seed'")));
});

test('营业日已是今天时不执行写事务', async () => {
  const { sql, getWriteCount } = makeSql(shanghaiToday());
  const result = await ensureCurrentDay(sql);
  assert.equal(result.rolled, false);
  assert.equal(getWriteCount(), 0);
});

test('营业日晚于今天时不回退', async () => {
  const tomorrow = offsetDate(shanghaiToday(), 1);
  const { sql, getWriteCount } = makeSql(tomorrow);
  const result = await ensureCurrentDay(sql);
  assert.equal(result.rolled, false);
  assert.equal(result.from, tomorrow);
  assert.equal(getWriteCount(), 0);
});

test('店铺行不存在时不滚动，交给上层报未初始化', async () => {
  const { sql, getWriteCount } = makeSql(null);
  const result = await ensureCurrentDay(sql);
  assert.equal(result.rolled, false);
  assert.equal(getWriteCount(), 0);
});
