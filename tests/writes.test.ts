import test from 'node:test';
import assert from 'node:assert/strict';
import type { ReceiptDocument } from '../src/lib/receipts';
import type { Sale } from '../src/lib/types';
import { offsetDate } from '../src/lib/demo';
import {
  buildSalesRows,
  formatDiffValue,
  mergeSales,
  parseSalesStatement,
  summarizeWrite,
  validateConfigChanges,
  validateConfigInsert,
} from '../src/lib/writeLogic';

const document = (patch: Partial<ReceiptDocument> = {}): ReceiptDocument => ({
  scope: 'receipt', saleDate: '2026-12-19', receiptNumber: null, merchant: null, totalAmount: 100, items: [], rawText: '', warnings: [], ...patch,
});
const item = (name: string, productId: 'blueberry' | 'cherry' | 'tomato' | null, quantity: number | null, unit: string | null, unitPrice: number | null, amount: number | null) =>
  ({ name, productId, quantity, unit, unitPrice, amount });

test('售货单明细只映射关联了店内商品、单位为盒的行，并用金额推算缺失的单价', () => {
  const { rows, skipped, date } = buildSalesRows(document({ items: [
    item('蓝莓125g', 'blueberry', 10, '盒', 19.9, 199),
    item('车厘子500g', 'cherry', 2, '盒', null, 128),
    item('草莓', null, 5, '盒', 20, 100),
    item('蓝莓', 'blueberry', 3, '斤', 19.9, 59.7),
    item('小番茄', 'tomato', 0, '盒', 12, 0),
    item('小番茄', 'tomato', 4, '盒', null, null),
  ] }), '2026-12-18');
  assert.deepEqual(rows, [
    { productId: 'blueberry', quantity: 10, price: 19.9 },
    { productId: 'cherry', quantity: 2, price: 64 },
  ]);
  assert.equal(skipped.length, 4);
  assert.match(skipped[0], /草莓.*未关联/);
  assert.match(skipped[1], /单位不是盒/);
  assert.match(skipped[2], /数量为空或为 0/);
  assert.match(skipped[3], /缺少单价/);
  assert.equal(date, '2026-12-19');
  assert.equal(buildSalesRows(document({ saleDate: null }), '2026-12-18').date, '2026-12-18');
});

test('实际流水按商品和日期覆盖种子流水，并补上种子里没有的天数', () => {
  const seed: Sale[] = [
    { productId: 'blueberry', date: '2026-12-18', quantity: 12, price: 19.9, stockout: false },
    { productId: 'blueberry', date: '2026-12-19', quantity: 11, price: 19.9, stockout: false },
    { productId: 'cherry', date: '2026-12-19', quantity: 4, price: 64, stockout: false },
  ];
  const merged = mergeSales(seed, [
    { productId: 'blueberry', date: '2026-12-19', quantity: 10, price: 19.5, source: 'manual' },
    { productId: 'tomato', date: '2026-12-20', quantity: 6, price: 12, source: 'assistant' },
  ]);
  assert.equal(merged.length, 4);
  assert.deepEqual(merged.map(sale => `${sale.productId}|${sale.date}|${sale.quantity}|${sale.source}`), [
    'blueberry|2026-12-18|12|seed', 'blueberry|2026-12-19|10|actual', 'cherry|2026-12-19|4|seed', 'tomato|2026-12-20|6|actual',
  ]);
  assert.equal(merged[1].price, 19.5);
  assert.equal(merged[1].stockout, false);
});

test('配置修改只接受白名单字段，并按类型归一', () => {
  const { changes, errors } = validateConfigChanges('customer_segments', {
    name: ' 社区家庭客 ', size: '120', avg_ticket: '38.5', recency_days: '', preferred_products: '蓝莓，车厘子, 小番茄', bogus: 1,
  });
  assert.deepEqual(changes, { name: '社区家庭客', size: 120, avg_ticket: 38.5, recency_days: null, preferred_products: '蓝莓,车厘子,小番茄' });
  assert.deepEqual(errors, ['字段 bogus 不允许编辑']);
  assert.deepEqual(validateConfigChanges('stores', { budget: 999 }).errors, ['表 stores 不允许编辑']);
  assert.deepEqual(validateConfigChanges('catalog_candidates', { loss_risk: 'huge', shelf_life_days: 2.5, purchase_price: -1, active: 'false', unit_cost: 1 }).errors, [
    'loss_risk 只能是低、中或高', '货架期（天） 必须是整数', '采购价（每销售单位） 必须是非负数字', '字段 unit_cost 不允许编辑',
  ]);
  assert.equal(validateConfigChanges('service_policies', { compensation_cap: '', escalate: 'true' }).changes.compensation_cap, null);
  assert.equal(validateConfigChanges('service_policies', { escalate: 'true' }).changes.escalate, true);
  assert.deepEqual(validateConfigChanges('service_policies', { answer: '   ' }).errors, ['answer 不能为空']);
});

test('数值字段带单位与范围，前后端用同一份校验', () => {
  // 转化率 0–1：2 超出范围，0.08 合法
  assert.deepEqual(validateConfigChanges('promotion_channels', { conversion_rate: 2 }).errors, ['转化率 不能大于 1（0–1，0.08 表示 8%）']);
  assert.deepEqual(validateConfigChanges('promotion_channels', { conversion_rate: 0.08 }).changes, { conversion_rate: 0.08 });
  // 客单价、每份成本、触达都有上下限
  assert.match(validateConfigChanges('customer_segments', { avg_ticket: -1 }).errors[0], /客单价 必须是非负数字/);
  assert.match(validateConfigChanges('promotion_channels', { unit_cost: 0 }).errors[0], /单位成本 不能小于 0.01/);
  assert.match(validateConfigChanges('promotion_channels', { reach_per_unit: 20000000 }).errors[0], /单位触达 不能大于 10000000/);
  // 新增行也走同一份校验
  const inserted = validateConfigInsert('customer_segments', 'test-seg', { name: '测试客群', size: 10, avg_ticket: 20, recency_days: 30, preferred_products: '蓝莓', note: 'x' });
  assert.deepEqual(inserted.errors, []);
  assert.match(validateConfigInsert('customer_segments', 'test-seg', { name: '测试客群', size: -1, avg_ticket: 20, recency_days: 30, preferred_products: '蓝莓', note: 'x' }).errors[0], /人数 必须是非负数字/);
});

test('新增配置行要求必填字段齐全，ID 是小写短横线', () => {
  const ok = validateConfigInsert('customer_segments', 'family-new', { name: '家庭客', size: 30, avg_ticket: 40, preferred_products: '蓝莓', note: '试销' });
  assert.deepEqual(ok.errors, []);
  assert.deepEqual(ok.values, { name: '家庭客', size: 30, avg_ticket: 40, preferred_products: '蓝莓', note: '试销' });
  const missing = validateConfigInsert('customer_segments', 'family-new', { name: '家庭客', size: 30 });
  assert.deepEqual(missing.errors, ['客单价 是必填项', '偏好商品 是必填项', '备注 是必填项']);
  assert.deepEqual(validateConfigInsert('customer_segments', 'Bad ID', { name: 'x' }).errors, ['ID 只能是小写字母、数字和短横线，最多 40 个字符']);
  assert.deepEqual(validateConfigInsert('promotion_channels', 'x', { name: 'x' }).errors, ['表 promotion_channels 不允许新增']);
});

test('diff 值和写入摘要显示成店主能读的话', () => {
  assert.equal(formatDiffValue(null), '无');
  assert.equal(formatDiffValue(''), '无');
  assert.equal(formatDiffValue(true), '是');
  assert.equal(formatDiffValue(0.04), '0.04');
  assert.equal(formatDiffValue({ quantity: 12, price: '19.9', source: 'seed' }), '12 盒 × ¥19.90（种子）');
  assert.equal(formatDiffValue({ quantity: 10, price: 19.5, source: 'actual' }), '10 盒 × ¥19.50（实际）');
  assert.equal(formatDiffValue({ quantity: 10, price: 19.5, source: 'manual' }), '10 盒 × ¥19.50');
  assert.equal(summarizeWrite('sales.upsert', { date: '2026-12-19', rows: [{}, {}] }), '写入 2 条实际销售流水（2026-12-19）');
  assert.equal(summarizeWrite('day_total.upsert', { date: '2026-12-19', totalAmount: 2100 }), '写入 2026-12-19 当日总额 ¥2100');
  assert.equal(summarizeWrite('config.insert', { table: 'customer_segments', id: 'family' }), '新增 客群 / family');
  assert.equal(summarizeWrite('config.upsert', { table: 'service_policies', id: 'bad-fruit' }), '修改 客服政策 / bad-fruit');
  assert.equal(summarizeWrite('shipment.insert', { productId: 'blueberry', arrivalDate: '2026-12-22', quantity: 12 }), '登记在途订货：蓝莓 12 盒（2026-12-22 到货）');
  assert.equal(summarizeWrite('batch.insert', { productId: 'cherry', arrivedOn: '2026-12-21', quantity: 20 }), '录入到货批次：车厘子 20 盒（2026-12-21 到货）');
});

test('模型不可用时，规则只把“商品 + 盒数”整理成提案；说不清的句子不提议', () => {
  const products = [
    { id: 'blueberry', name: '蓝莓', referencePrice: 19.9 },
    { id: 'cherry', name: '车厘子', referencePrice: 64 },
    { id: 'tomato', name: '小番茄', referencePrice: 12 },
  ];
  const parse = (text: string) => parseSalesStatement(text, products, '2026-12-19', offsetDate);
  const today = parse('今天蓝莓卖了10盒，车厘子卖了2盒单价60元');
  assert.equal(today?.kind, 'sales.upsert');
  assert.equal(today?.summary, '写入 2 条实际销售流水（2026-12-19）');
  assert.deepEqual(today?.payload.rows, [{ productId: 'blueberry', quantity: 10, price: 19.9 }, { productId: 'cherry', quantity: 2, price: 60 }]);
  assert.equal(today?.warnings.some(warning => warning.includes('蓝莓没有说明单价')), true);
  assert.equal(today?.warnings.some(warning => warning.includes('确认后才会保存')), true);
  const yesterday = parse('昨天小番茄卖出了 8 盒');
  assert.equal(yesterday?.payload.date, '2026-12-18');
  assert.deepEqual(yesterday?.payload.rows, [{ productId: 'tomato', quantity: 8, price: 12 }]);
  assert.ok(yesterday?.warnings.some(warning => warning.includes('按参考价')));
  assert.equal(parse('12月18日卖了5盒蓝莓')?.payload.date, '2026-12-18');
  assert.equal(parse('2026-12-17 车厘子售出 3 盒')?.payload.date, '2026-12-17');
  assert.deepEqual(parse('卖了3盒车厘子,每盒60元')?.payload.rows, [{ productId: 'cherry', quantity: 3, price: 60 }]);
  assert.ok(parse('蓝莓卖了5盒')?.warnings.some(warning => warning.includes('没有说明日期')));
  const total = parse('今天实收2100元');
  assert.equal(total?.kind, 'day_total.upsert');
  assert.deepEqual(total?.payload, { date: '2026-12-19', totalAmount: 2100, source: 'assistant', note: '助手提议（规则解析）' });
  assert.equal(parse('蓝莓一盒多少钱'), null);
  assert.equal(parse('明天蓝莓能卖多少盒'), null);
  assert.equal(parse('今天卖了2月30日'), null);
  assert.equal(parse(''), null);
});
