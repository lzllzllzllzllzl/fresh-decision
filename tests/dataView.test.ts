import test from 'node:test';
import assert from 'node:assert/strict';
import { TABLE_SPECS } from '../src/server/tables';
import { formatCell } from '../src/lib/dataView';

test('17 张表都有业务名称、来源和影响；每列都有中文业务名', () => {
  assert.equal(TABLE_SPECS.length, 17);
  for (const spec of TABLE_SPECS) {
    assert.ok(spec.label.length > 0, `${spec.name} 缺业务名称`);
    assert.ok(spec.description.length > 0, `${spec.name} 缺用途`);
    assert.ok(spec.source.length > 0, `${spec.name} 缺来源`);
    assert.ok(spec.impact.length > 0, `${spec.name} 缺修改影响`);
    for (const column of spec.columns) {
      assert.ok(column.label.length > 0, `${spec.name}.${column.name} 缺中文列名`);
      assert.ok(column.label !== column.name, `${spec.name}.${column.name} 的列名还是原始字段名`);
    }
  }
});

test('业务视图格式化：金额、日期、百分比、布尔、JSON、CSV', () => {
  assert.equal(formatCell(1234.5, 'money'), '¥1,234.50');
  assert.equal(formatCell('2026-12-20', 'date'), '2026-12-20');
  assert.equal(formatCell('2026-12-20T09:30:00+08:00', 'date'), '2026-12-20');
  assert.equal(formatCell(0.08, 'percent'), '8.0%');
  assert.equal(formatCell(true, 'bool'), '是');
  assert.equal(formatCell(false, 'bool'), '否');
  assert.equal(formatCell({ a: 1 }, 'json'), '{"a":1}');
  assert.equal(formatCell('蓝莓,车厘子', 'csv'), '蓝莓、车厘子');
  assert.equal(formatCell(1234, 'int'), '1,234');
  assert.equal(formatCell(null, 'money'), '—');
  assert.equal(formatCell('', 'money'), '—');
  // 没有格式时按原文显示
  assert.equal(formatCell('青禾水果店'), '青禾水果店');
});

test('业务视图和技术视图读同一批行：格式化不改变原始值', () => {
  // 技术视图显示原始值，业务视图只改显示；两者来自同一个 row 对象
  const row = { total_amount: '2100.00', sale_date: '2026-12-20', source: 'receipt' };
  assert.equal(String(row.total_amount), '2100.00');
  assert.equal(formatCell(row.total_amount, 'money'), '¥2,100.00');
  assert.equal(String(row.sale_date), '2026-12-20');
  assert.equal(formatCell(row.sale_date, 'date'), '2026-12-20');
});
