import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { database } from './db.js';
import { existingColumns } from './tables.js';
import { importFullyWritten } from './receipts.js';
import { configFieldLabel, qualityLabels, summarizeWrite, validateCandidateUnits, validateConfigChanges, validateConfigInsert, writeProductNames } from '../lib/writeLogic.js';
import type { WriteDiffRow, WriteKind, WritePreview } from '../lib/writeTypes.js';
import { ensureRestockColumns } from './rollDay.js';

const sessionSchema = z.string().uuid();
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const productIdSchema = z.enum(['blueberry', 'cherry', 'tomato']);
const salesRowSchema = z.object({
  productId: z.enum(['blueberry', 'cherry', 'tomato']),
  quantity: z.number().positive().max(10000),
  price: z.number().min(0).max(100000),
});
const salesSchema = z.object({
  date: dateSchema,
  rows: z.array(salesRowSchema).min(1).max(50),
  source: z.enum(['manual', 'assistant', 'receipt']).default('manual'),
  importId: z.string().uuid().optional(),
  note: z.string().max(300).optional(),
});
const dayTotalSchema = z.object({
  date: dateSchema,
  totalAmount: z.number().min(0).max(10000000),
  source: z.enum(['manual', 'assistant', 'receipt']).default('manual'),
  importId: z.string().uuid().optional(),
  note: z.string().max(300).optional(),
});
const configSchema = z.object({
  table: z.enum(['customer_segments', 'catalog_candidates', 'promotion_channels', 'service_policies']),
  id: z.string().min(1).max(80),
  changes: z.record(z.string(), z.unknown()),
});
const configInsertSchema = z.object({
  table: z.enum(['customer_segments', 'catalog_candidates']),
  id: z.string().min(1).max(40),
  values: z.record(z.string(), z.unknown()),
});
const shipmentInsertSchema = z.object({
  productId: productIdSchema,
  arrivalDate: dateSchema,
  quantity: z.number().int().positive().max(10000),
  cost: z.number().min(0).max(100000),
  note: z.string().max(300).optional(),
});
const batchInsertSchema = z.object({
  productId: productIdSchema,
  arrivedOn: dateSchema,
  sellBy: dateSchema,
  quantity: z.number().int().positive().max(10000),
  cost: z.number().min(0).max(100000),
  quality: z.enum(['fresh', 'good', 'aging', 'last-day']),
  note: z.string().max(300).optional(),
});
export const writePreviewSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('sales.upsert'), sessionId: sessionSchema, payload: salesSchema }),
  z.object({ kind: z.literal('day_total.upsert'), sessionId: sessionSchema, payload: dayTotalSchema }),
  z.object({ kind: z.literal('config.upsert'), sessionId: sessionSchema, payload: configSchema }),
  z.object({ kind: z.literal('config.insert'), sessionId: sessionSchema, payload: configInsertSchema }),
  z.object({ kind: z.literal('shipment.insert'), sessionId: sessionSchema, payload: shipmentInsertSchema }),
  z.object({ kind: z.literal('batch.insert'), sessionId: sessionSchema, payload: batchInsertSchema }),
]);
export const writeCommitSchema = z.object({ previewId: z.string().uuid(), sessionId: sessionSchema });
export const writeUndoSchema = z.object({ auditId: z.string().uuid(), sessionId: sessionSchema });

const productNames = writeProductNames;
const BATCH_PREFIX: Record<string, string> = { blueberry: 'BL', cherry: 'CH', tomato: 'TM' };
const mmdd = (date: string) => date.slice(5).replace('-', '');

export async function previewWrite(input: z.infer<typeof writePreviewSchema>): Promise<WritePreview> {
  const sql = database();
  await ensureRestockColumns(sql);
  const rows: WriteDiffRow[] = [];
  const warnings: string[] = [];
  // 同一份销售录入已经全部写入、之后也没有改过时，不再生成写入预览，避免重复写入。
  if ((input.kind === 'sales.upsert' || input.kind === 'day_total.upsert') && input.payload.importId
      && await importFullyWritten(input.sessionId, input.payload.importId)) {
    throw new Error('这份销售录入已经写入实际流水，没有重复写入；要修改请先撤销上一次写入，或修改录入后重新保存');
  }
  if (input.kind === 'sales.upsert') {
    const payload = input.payload;
    for (const row of payload.rows) {
      const actual = (await sql.query('SELECT quantity, price FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2', [row.productId, payload.date]))[0];
      const seed = (await sql.query('SELECT quantity, price FROM daily_sales WHERE product_id=$1 AND sale_date=$2', [row.productId, payload.date]))[0];
      const before = actual
        ? { quantity: Number(actual.quantity), price: Number(actual.price), source: 'actual' }
        : seed ? { quantity: Number(seed.quantity), price: Number(seed.price), source: 'seed' } : null;
      rows.push({
        key: `${row.productId}|${payload.date}`,
        label: `${productNames[row.productId]} · ${payload.date}`,
        before,
        after: { quantity: row.quantity, price: row.price, source: payload.source },
      });
    }
    if (rows.some(row => (row.before as { source?: string } | null)?.source === 'seed')) warnings.push('部分日期会覆盖种子流水，预测会改用实际值。');
    if (rows.some(row => (row.before as { source?: string } | null)?.source === 'actual')) warnings.push('部分日期已有实际流水，本次会覆盖。');
  } else if (input.kind === 'day_total.upsert') {
    const payload = input.payload;
    const current = (await sql.query('SELECT total_amount FROM sales_day_totals WHERE sale_date=$1', [payload.date]))[0];
    rows.push({ key: payload.date, label: `${payload.date} 当日总额`, before: current ? Number(current.total_amount) : null, after: payload.totalAmount });
  } else if (input.kind === 'shipment.insert') {
    const payload = input.payload;
    const storeDate = String((await sql.query('SELECT simulation_date FROM stores WHERE id=$1', ['demo-fruit-shop']))[0]?.simulation_date ?? '');
    const existing = await sql.query('SELECT COALESCE(SUM(quantity),0)::int AS n FROM incoming_shipments WHERE product_id=$1 AND arrival_date=$2', [payload.productId, payload.arrivalDate]);
    const already = Number(existing[0]?.n ?? 0);
    rows.push({
      key: `shipment|${payload.productId}|${payload.arrivalDate}`,
      label: `${productNames[payload.productId]} · ${payload.arrivalDate} 在途`,
      before: already ? `${already} 盒` : null,
      after: `${already + payload.quantity} 盒（新增 ${payload.quantity} 盒，成本 ¥${payload.cost.toFixed(2)}/盒）`,
    });
    if (storeDate && payload.arrivalDate < storeDate) warnings.push('到货日早于营业日：在途只扣明日到货，这笔不会计入明日补货，建议直接录成到货批次。');
    else if (storeDate && payload.arrivalDate === storeDate) warnings.push('到货日就是今天：明日补货只扣明天到货的在途，今天到的货请录成到货批次。');
    if (already) warnings.push(`同日同商品已有在途 ${already} 盒，本次为新增一笔，不会覆盖。`);
    warnings.push('确认后在途数量会从次日补货建议里扣除，避免重复进货。');
  } else if (input.kind === 'batch.insert') {
    const payload = input.payload;
    if (payload.sellBy < payload.arrivedOn) throw new Error('可售截止日不能早于到货日');
    const storeDate = String((await sql.query('SELECT simulation_date FROM stores WHERE id=$1', ['demo-fruit-shop']))[0]?.simulation_date ?? '');
    rows.push({
      key: `batch|${payload.productId}|${payload.arrivedOn}`,
      label: `${productNames[payload.productId]} · ${payload.arrivedOn} 到货新批次`,
      before: null,
      after: `${payload.quantity} 盒 · 成本 ¥${payload.cost.toFixed(2)}/盒 · 可售至 ${payload.sellBy} · ${qualityLabels[payload.quality]}`,
    });
    if (storeDate && payload.arrivedOn > storeDate) warnings.push('到货日晚于营业日：到货当天才会进入今日定价。');
    if (storeDate && payload.sellBy < storeDate) warnings.push('可售截止日早于营业日：这批不会进入今日定价。');
    warnings.push('确认后生成新批次，进入今日定价卡和批次库存。');
  } else if (input.kind === 'config.insert') {
    const payload = input.payload;
    const { values, errors } = validateConfigInsert(payload.table, payload.id, payload.values);
    if (errors.length) throw new Error(errors.join('；'));
    // 表里还没有的列（例如尚未迁移的采购单位）不写入；选品候选再核对销售单位与采购单位是否对得上。
    const present = await existingColumns(payload.table);
    for (const field of Object.keys(values)) if (!present.has(field)) delete values[field];
    if (payload.table === 'catalog_candidates') {
      const unitErrors = validateCandidateUnits(values);
      if (unitErrors.length) throw new Error(unitErrors.join('；'));
    }
    const existing = await sql.query(`SELECT id FROM "${payload.table}" WHERE id=$1`, [payload.id]);
    if (existing.length) throw new Error('已有相同 ID 的记录，请换一个 ID，或改用编辑');
    for (const [field, after] of Object.entries(values)) {
      rows.push({ key: field, label: configFieldLabel(payload.table, field), before: null, after });
    }
    warnings.push('新增后会立即进入对应节点的计算。');
  } else {
    const payload = input.payload;
    const { changes, errors } = validateConfigChanges(payload.table, payload.changes);
    if (errors.length) throw new Error(errors.join('；'));
    const current = (await sql.query(`SELECT * FROM "${payload.table}" WHERE id=$1`, [payload.id]))[0] as Record<string, unknown> | undefined;
    if (!current) throw new Error('记录不存在');
    for (const field of Object.keys(changes)) if (!(field in current)) delete changes[field];
    if (payload.table === 'catalog_candidates') {
      const unitErrors = validateCandidateUnits({ ...current, ...changes });
      if (unitErrors.length) throw new Error(unitErrors.join('；'));
    }
    for (const [field, after] of Object.entries(changes)) {
      if (String(current[field] ?? '') === String(after ?? '')) continue;
      rows.push({ key: field, label: configFieldLabel(payload.table, field), before: current[field] ?? null, after });
    }
    if (!rows.length) warnings.push('没有字段发生变化。');
  }
  const previewId = randomUUID();
  await sql.query(
    'INSERT INTO write_previews (id, session_id, kind, payload, diff, warnings) VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb)',
    [previewId, input.sessionId, input.kind, JSON.stringify(input.payload), JSON.stringify(rows), JSON.stringify(warnings)],
  );
  return { previewId, kind: input.kind, summary: summarizeWrite(input.kind, input.payload as Record<string, unknown>), rows, warnings };
}

export async function commitWrite(input: { previewId: string; sessionId: string }) {
  const sql = database();
  await ensureRestockColumns(sql);
  const preview = (await sql.query('SELECT * FROM write_previews WHERE id=$1', [input.previewId]))[0] as Record<string, unknown> | undefined;
  if (!preview) throw new Error('预览不存在或已过期');
  if (preview.session_id !== input.sessionId) throw new Error('预览不属于当前会话');
  if (preview.committed) throw new Error('这次变更已经提交过');
  if (new Date(String(preview.expires_at)).getTime() < Date.now()) throw new Error('预览已过期，请重新预览');
  const kind = preview.kind as WriteKind;
  const payload = preview.payload as Record<string, unknown>;
  const diff = preview.diff as WriteDiffRow[];
  const auditIds: string[] = [];
  const queries = [];

  if (kind === 'sales.upsert') {
    const date = String(payload.date);
    for (const row of payload.rows as { productId: string; quantity: number; price: number }[]) {
      const before = diff.find(item => item.key === `${row.productId}|${date}`)?.before ?? null;
      const auditId = randomUUID();
      auditIds.push(auditId);
      queries.push(sql.query(
        `INSERT INTO daily_sales_actual (id, product_id, sale_date, quantity, price, source, import_id, note, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now())
         ON CONFLICT (product_id, sale_date) DO UPDATE SET
           quantity=EXCLUDED.quantity, price=EXCLUDED.price, source=EXCLUDED.source,
           import_id=EXCLUDED.import_id, note=EXCLUDED.note, updated_at=now()`,
        [`${row.productId}|${date}`, row.productId, date, row.quantity, row.price, payload.source ?? 'manual', payload.importId ?? null, payload.note ?? null],
      ));
      queries.push(sql.query(
        `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
         VALUES ($1,$2,$3,'sales.upsert','daily_sales_actual',$4,$5::jsonb,$6::jsonb)`,
        [auditId, input.sessionId, String(payload.source ?? 'manual'), `${row.productId}|${date}`, JSON.stringify(before), JSON.stringify({ quantity: row.quantity, price: row.price })],
      ));
    }
  } else if (kind === 'day_total.upsert') {
    const auditId = randomUUID();
    auditIds.push(auditId);
    queries.push(sql.query(
      `INSERT INTO sales_day_totals (sale_date, total_amount, source, import_id, note, updated_at)
       VALUES ($1,$2,$3,$4,$5,now())
       ON CONFLICT (sale_date) DO UPDATE SET total_amount=EXCLUDED.total_amount, source=EXCLUDED.source, import_id=EXCLUDED.import_id, note=EXCLUDED.note, updated_at=now()`,
      [payload.date, payload.totalAmount, payload.source ?? 'manual', payload.importId ?? null, payload.note ?? null],
    ));
    queries.push(sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,$3,'day_total.upsert','sales_day_totals',$4,$5::jsonb,$6::jsonb)`,
      [auditId, input.sessionId, String(payload.source ?? 'manual'), String(payload.date), JSON.stringify(diff[0]?.before ?? null), JSON.stringify({ totalAmount: payload.totalAmount })],
    ));
  } else if (kind === 'shipment.insert') {
    const productId = String(payload.productId);
    const arrivalDate = String(payload.arrivalDate);
    const id = `IN-${BATCH_PREFIX[productId] ?? 'XX'}-${mmdd(arrivalDate)}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const auditId = randomUUID();
    auditIds.push(auditId);
    queries.push(sql.query(
      `INSERT INTO incoming_shipments (id, product_id, arrival_date, quantity, cost, source) VALUES ($1,$2,$3,$4,$5,'restock')
       RETURNING id`,
      [id, productId, arrivalDate, payload.quantity, payload.cost],
    ));
    queries.push(sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'manual','shipment.insert','incoming_shipments',$3,'null'::jsonb,$4::jsonb)`,
      [auditId, input.sessionId, id, JSON.stringify({ productId, arrivalDate, quantity: payload.quantity, cost: payload.cost })],
    ));
  } else if (kind === 'batch.insert') {
    const productId = String(payload.productId);
    const arrivedOn = String(payload.arrivedOn);
    const id = `${BATCH_PREFIX[productId] ?? 'XX'}-${mmdd(arrivedOn)}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const auditId = randomUUID();
    auditIds.push(auditId);
    queries.push(sql.query(
      `INSERT INTO batches (id, product_id, arrived_on, sell_by, quantity, cost, quality, source) VALUES ($1,$2,$3,$4,$5,$6,$7,'restock')
       RETURNING id`,
      [id, productId, arrivedOn, payload.sellBy, payload.quantity, payload.cost, payload.quality],
    ));
    queries.push(sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'manual','batch.insert','batches',$3,'null'::jsonb,$4::jsonb)`,
      [auditId, input.sessionId, id, JSON.stringify({ productId, arrivedOn, sellBy: payload.sellBy, quantity: payload.quantity, cost: payload.cost, quality: payload.quality })],
    ));
  } else if (kind === 'config.insert') {
    const table = String(payload.table);
    const id = String(payload.id);
    const values = validateConfigInsert(table, id, payload.values as Record<string, unknown>).values;
    const insertable = await existingColumns(table);
    for (const field of Object.keys(values)) if (!insertable.has(field)) delete values[field];
    if (table === 'catalog_candidates') {
      const unitErrors = validateCandidateUnits(values);
      if (unitErrors.length) throw new Error(unitErrors.join('；'));
    }
    const entries = Object.entries(values);
    const auditId = randomUUID();
    auditIds.push(auditId);
    const columns = ['id', ...entries.map(([field]) => field)];
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
    queries.push(sql.query(
      `INSERT INTO "${table}" (${columns.map(column => `"${column}"`).join(', ')}) VALUES (${placeholders})`,
      [id, ...entries.map(([, value]) => value)],
    ));
    queries.push(sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'manual','config.insert',$3,$4,'null'::jsonb,$5::jsonb)`,
      [auditId, input.sessionId, table, id, JSON.stringify(values)],
    ));
  } else {
    const table = String(payload.table);
    const id = String(payload.id);
    const changes = validateConfigChanges(table, payload.changes as Record<string, unknown>).changes;
    const updatable = await existingColumns(table);
    for (const field of Object.keys(changes)) if (!updatable.has(field)) delete changes[field];
    if (table === 'catalog_candidates') {
      const current = (await sql.query(`SELECT * FROM "${table}" WHERE id=$1`, [id]))[0] as Record<string, unknown> | undefined;
      if (!current) throw new Error('记录不存在');
      const unitErrors = validateCandidateUnits({ ...current, ...changes });
      if (unitErrors.length) throw new Error(unitErrors.join('；'));
    }
    const entries = Object.entries(changes);
    const auditId = randomUUID();
    auditIds.push(auditId);
    if (entries.length) {
      const setClause = entries.map(([field], index) => `"${field}"=$${index + 1}`).join(', ');
      queries.push(sql.query(
        `UPDATE "${table}" SET ${setClause} WHERE id=$${entries.length + 1}`,
        [...entries.map(([, value]) => value), id],
      ));
    }
    queries.push(sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'manual','config.upsert',$3,$4,$5::jsonb,$6::jsonb)`,
      [auditId, input.sessionId, table, id, JSON.stringify(diff.filter(row => row.before !== undefined).reduce<Record<string, unknown>>((acc, row) => { acc[row.key] = row.before; return acc; }, {})), JSON.stringify(changes)],
    ));
  }
  queries.push(sql.query('UPDATE write_previews SET committed=true WHERE id=$1', [input.previewId]));
  await sql.transaction(queries);
  return { ok: true, auditIds, summary: summarizeWrite(kind, payload) };
}

export async function undoWrite(input: { auditId: string; sessionId: string }) {
  const sql = database();
  const audit = (await sql.query('SELECT * FROM write_audit WHERE id=$1 AND session_id=$2', [input.auditId, input.sessionId]))[0] as Record<string, unknown> | undefined;
  if (!audit) throw new Error('审计记录不存在');
  // 当日总额：写入前没有记录就删掉这一行，否则恢复成写入前的金额。
  if (audit.kind === 'day_total.upsert') {
    const saleDate = String(audit.record_id ?? '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(saleDate)) throw new Error('审计记录缺少日期');
    const before = audit.before as { totalAmount?: number | null } | null;
    if (!before || before.totalAmount === null || before.totalAmount === undefined) {
      await sql.query('DELETE FROM sales_day_totals WHERE sale_date=$1', [saleDate]);
    } else {
      await sql.query(
        `UPDATE sales_day_totals SET total_amount=$2, source='undo', import_id=NULL, note='撤销写入', updated_at=now() WHERE sale_date=$1`,
        [saleDate, before.totalAmount],
      );
    }
    await sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'undo','day_total.upsert','sales_day_totals',$3,$4::jsonb,$5::jsonb)`,
      [randomUUID(), input.sessionId, saleDate, JSON.stringify(audit.after ?? null), JSON.stringify(before)],
    );
    return { ok: true };
  }
  if (audit.kind === 'shipment.insert' || audit.kind === 'batch.insert') {
    const table = audit.kind === 'shipment.insert' ? 'incoming_shipments' : 'batches';
    const recordId = String(audit.record_id ?? '');
    await sql.query(`DELETE FROM "${table}" WHERE id=$1`, [recordId]);
    await sql.query(
      `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
       VALUES ($1,$2,'undo',$3,$4,$5,$6::jsonb,'null'::jsonb)`,
      [randomUUID(), input.sessionId, audit.kind, table, recordId, JSON.stringify(audit.after ?? null)],
    );
    return { ok: true };
  }
  if (audit.kind !== 'sales.upsert') throw new Error('当前只支持撤销销售流水、当日总额和本次补货录入');
  const before = audit.before as { quantity?: number; price?: number; source?: string } | null;
  const [productId, saleDate] = String(audit.record_id ?? '').split('|');
  if (!productId || !saleDate) throw new Error('审计记录缺少商品或日期');
  if (!before || before.source === 'seed') {
    await sql.query('DELETE FROM daily_sales_actual WHERE product_id=$1 AND sale_date=$2', [productId, saleDate]);
  } else {
    await sql.query(
      `INSERT INTO daily_sales_actual (id, product_id, sale_date, quantity, price, source, note, updated_at)
       VALUES ($1,$2,$3,$4,$5,'undo','撤销写入',now())
       ON CONFLICT (product_id, sale_date) DO UPDATE SET quantity=EXCLUDED.quantity, price=EXCLUDED.price, source='undo', import_id=NULL, updated_at=now()`,
      [randomUUID(), productId, saleDate, before.quantity ?? 0, before.price ?? 0],
    );
  }
  await sql.query(
    `INSERT INTO write_audit (id, session_id, source, kind, table_name, record_id, before, after)
     VALUES ($1,$2,'undo','sales.upsert','daily_sales_actual',$3,$4::jsonb,$5::jsonb)`,
    [randomUUID(), input.sessionId, String(audit.record_id), JSON.stringify(audit.after ?? null), JSON.stringify(before)],
  );
  return { ok: true };
}
