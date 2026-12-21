import type { ReceiptDocument } from './receipts.js';
import type { Sale } from './types.js';
import type { SalesRowInput, WriteProposal } from './writeTypes.js';

export interface ActualSale {
  productId: string;
  date: string;
  quantity: number;
  price: number;
  source: 'manual' | 'assistant' | 'receipt' | 'undo';
}

const money = (value: number) => Math.round(value * 100) / 100;

export const writeProductNames: Record<string, string> = { blueberry: '蓝莓', cherry: '车厘子', tomato: '小番茄' };

/** 三个在售品类的默认货架期（天）：到货批次的默认可售截止日按它推算，仍可手动改。 */
export const productShelfLifeDays: Record<string, number> = { blueberry: 4, cherry: 6, tomato: 5 };

export const qualityLabels: Record<string, string> = { fresh: '新鲜', good: '良好', aging: '货龄较长', 'last-day': '最后可售日' };

/** 把售货单明细映射成实际流水行；没有关联商品、单位不是盒或缺少单价的行会被跳过。 */
export function buildSalesRows(document: ReceiptDocument, fallbackDate: string) {
  const rows: SalesRowInput[] = [];
  const skipped: string[] = [];
  for (const item of document.items) {
    if (!item.name.trim()) continue;
    if (!item.productId) { skipped.push(`${item.name}：未关联店内商品`); continue; }
    if (item.unit !== '盒') { skipped.push(`${item.name}：单位不是盒`); continue; }
    if (item.quantity === null || item.quantity <= 0) { skipped.push(`${item.name}：数量为空或为 0`); continue; }
    const price = item.unitPrice ?? (item.amount !== null ? item.amount / item.quantity : null);
    if (price === null || !Number.isFinite(price) || price < 0) { skipped.push(`${item.name}：缺少单价`); continue; }
    rows.push({ productId: item.productId, quantity: item.quantity, price: money(price) });
  }
  return { date: document.saleDate ?? fallbackDate, rows, skipped };
}

/** 实际流水覆盖同一天同商品的种子流水；只在实际里出现的天数也会补进来。 */
export function mergeSales(seed: Sale[], actual: ActualSale[]): Sale[] {
  const merged = new Map<string, Sale>();
  for (const sale of seed) {
    merged.set(`${sale.productId}|${sale.date}`, { ...sale, source: 'seed' });
  }
  for (const row of actual) {
    merged.set(`${row.productId}|${row.date}`, {
      productId: row.productId, date: row.date, quantity: row.quantity, price: row.price, stockout: false, source: 'actual',
    });
  }
  return [...merged.values()].sort((a, b) => a.date.localeCompare(b.date) || a.productId.localeCompare(b.productId));
}

export type FieldType = 'text' | 'nullable_text' | 'longtext' | 'number' | 'integer' | 'nullable_number' | 'boolean' | 'csv' | 'risk';

const configFields: Record<string, Record<string, FieldType>> = {
  customer_segments: {
    name: 'text', size: 'integer', avg_ticket: 'number', recency_days: 'nullable_number', preferred_products: 'csv', note: 'text',
  },
  catalog_candidates: {
    name: 'text', category: 'text', spec: 'text', unit: 'text', reference_price: 'number', purchase_price: 'number',
    elasticity: 'number', shelf_life_days: 'integer', loss_risk: 'risk', min_order: 'integer', supplier: 'text', active: 'boolean',
    purchase_unit: 'nullable_text', units_per_purchase_unit: 'nullable_number',
  },
  promotion_channels: {
    name: 'text', unit: 'text', unit_cost: 'number', reach_per_unit: 'integer', conversion_rate: 'number', min_budget: 'number', note: 'text',
  },
  service_policies: {
    category: 'text', keywords: 'csv', question: 'text', answer: 'longtext', compensation_cap: 'nullable_text', escalate: 'boolean', policy_version: 'text',
  },
};

/** 允许新增行的配置表，以及新增时必须填的字段（数据库里 NOT NULL 且没有默认值）。 */
const insertRequired: Record<string, string[]> = {
  customer_segments: ['name', 'size', 'avg_ticket', 'preferred_products', 'note'],
  catalog_candidates: ['name', 'category', 'spec', 'unit', 'reference_price', 'purchase_price', 'elasticity', 'shelf_life_days', 'loss_risk', 'min_order', 'supplier'],
};

export const configTableLabels: Record<string, string> = {
  customer_segments: '客群', catalog_candidates: '选品候选', promotion_channels: '投放渠道', service_policies: '客服政策',
};

export const configFieldLabels: Record<string, string> = {
  name: '名称', size: '人数', avg_ticket: '客单价', recency_days: '最近购买（天前）', preferred_products: '偏好商品', note: '备注',
  category: '品类', spec: '规格', unit: '单位', reference_price: '参考售价', purchase_price: '采购价', elasticity: '价格弹性',
  shelf_life_days: '货架期（天）', loss_risk: '损耗风险', min_order: '最小起订量', supplier: '供应商', active: '是否启用',
  unit_cost: '单位成本', reach_per_unit: '单位触达', conversion_rate: '转化率', min_budget: '最小预算',
  keywords: '关键词', question: '示例问题', answer: '政策回答', compensation_cap: '赔付上限', escalate: '需升级店主', policy_version: '政策版本',
  purchase_unit: '采购单位', units_per_purchase_unit: '每采购单位含多少销售单位',
};

/** 同一个字段在不同表里含义不同时，按表覆盖显示名。选品候选里要分清销售单位、采购单位和包装规格。 */
const configFieldLabelsByTable: Record<string, Record<string, string>> = {
  catalog_candidates: {
    spec: '包装规格', unit: '销售单位', reference_price: '参考售价（每销售单位）', purchase_price: '采购价（每销售单位）',
    min_order: '最小起订量（按采购单位）', purchase_unit: '采购单位（不填则与销售单位相同）', units_per_purchase_unit: '每采购单位含多少销售单位',
  },
};

export function configFieldLabel(table: string, field: string): string {
  return configFieldLabelsByTable[table]?.[field] ?? configFieldLabels[field] ?? field;
}

/**
 * 选品候选的单位约定：售价和采购价都按销售单位计；采购单位与销售单位不同时，必须给出每采购单位含多少销售单位，
 * 没有依据就不换算。前后端共用这一条检查。
 */
export function validateCandidateUnits(values: { unit?: unknown; purchase_unit?: unknown; units_per_purchase_unit?: unknown }): string[] {
  const unit = String(values.unit ?? '').trim();
  const purchaseUnit = String(values.purchase_unit ?? '').trim();
  const raw = values.units_per_purchase_unit;
  const factor = raw === null || raw === undefined || raw === '' ? null : Number(raw);
  if (!purchaseUnit || purchaseUnit === unit) {
    return factor !== null && !(factor > 0) ? ['每采购单位含多少销售单位必须是大于 0 的数字'] : [];
  }
  if (factor === null || !(factor > 0)) return [`采购单位（${purchaseUnit}）与销售单位（${unit || '未填写'}）不同，必须填写每采购单位含多少销售单位，否则无法换算`];
  return [];
}

export const riskOptions = [{ value: 'low', label: '低' }, { value: 'medium', label: '中' }, { value: 'high', label: '高' }] as const;

export interface ConfigFieldMeta { unit?: string; min?: number; max?: number; step?: string; hint?: string }
/** 配置字段的单位、范围和提示：前端表单和服务端校验用同一份，数值表单不再只写“数字”。 */
export const configFieldMeta: Record<string, ConfigFieldMeta> = {
  reference_price: { unit: '元/销售单位', min: 0, max: 100000, step: '0.01' },
  purchase_price: { unit: '元/采购单位', min: 0.01, max: 100000, step: '0.01' },
  elasticity: { unit: '倍', min: 0.1, max: 5, step: '0.1', hint: '1 表示价格涨 10% 需求降 10%' },
  shelf_life_days: { unit: '天', min: 0, max: 365 },
  min_order: { unit: '按采购单位', min: 0, max: 10000 },
  units_per_purchase_unit: { unit: '销售单位/采购单位', min: 1, max: 1000 },
  unit_cost: { unit: '元/份', min: 0.01, max: 100000, step: '0.01' },
  reach_per_unit: { unit: '人/份', min: 0, max: 10000000 },
  conversion_rate: { unit: '0–1，0.08 表示 8%', min: 0, max: 1, step: '0.001' },
  min_budget: { unit: '元', min: 0, max: 1000000 },
  size: { unit: '人', min: 0, max: 1000000 },
  avg_ticket: { unit: '元/单', min: 0, max: 100000, step: '0.01' },
  recency_days: { unit: '天', min: 0, max: 3650 },
  position: { unit: '位', min: 0, max: 100 },
};

export function configFieldNames(table: string): string[] {
  return Object.keys(configFields[table] ?? {});
}

export function configFieldType(table: string, field: string): FieldType | undefined {
  return configFields[table]?.[field];
}

export function insertableTables(): string[] {
  return Object.keys(insertRequired);
}

export function insertRequiredFields(table: string): string[] {
  return insertRequired[table] ?? [];
}

/** 单个字段的归一：合法返回 { value }，否则返回 { error }。 */
function normalizeField(table: string, field: string, type: FieldType, value: unknown): { value?: unknown; error?: string } {
  if (type === 'boolean') return { value: value === true || value === 'true' || value === '是' || value === 1 };
  if (value === null || value === '') {
    if (type === 'nullable_number' || type === 'nullable_text') return { value: null };
    return { error: `${configFieldLabel(table, field)} 不能为空` };
  }
  if (type === 'number' || type === 'integer' || type === 'nullable_number') {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) return { error: `${configFieldLabel(table, field)} 必须是非负数字` };
    if (type === 'integer' && !Number.isInteger(parsed)) return { error: `${configFieldLabel(table, field)} 必须是整数` };
    const meta = configFieldMeta[field];
    const unit = meta?.unit ? `（${meta.unit}）` : '';
    if (meta?.min !== undefined && parsed < meta.min) return { error: `${configFieldLabel(table, field)} 不能小于 ${meta.min}${unit}` };
    if (meta?.max !== undefined && parsed > meta.max) return { error: `${configFieldLabel(table, field)} 不能大于 ${meta.max}${unit}` };
    return { value: parsed };
  }
  if (type === 'csv') {
    const list = Array.isArray(value) ? value : String(value).split(/[,，]/);
    return { value: list.map(item => String(item).trim()).filter(Boolean).join(',') };
  }
  if (type === 'risk') {
    return riskOptions.some(option => option.value === value) ? { value } : { error: `${field} 只能是低、中或高` };
  }
  const text = String(value).trim();
  const limit = type === 'longtext' ? 2000 : 200;
  if (!text) return { error: `${field} 不能为空` };
  if (text.length > limit) return { error: `${field} 超过 ${limit} 字` };
  return { value: text };
}

/** 只保留白名单字段并做类型归一；未知字段直接报错，不进入 SQL。 */
export function validateConfigChanges(table: string, changes: Record<string, unknown>) {
  const fields = configFields[table];
  if (!fields) return { changes: {} as Record<string, unknown>, errors: [`表 ${table} 不允许编辑`] };
  const normalized: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const [field, value] of Object.entries(changes)) {
    const type = fields[field];
    if (!type) { errors.push(`字段 ${field} 不允许编辑`); continue; }
    const result = normalizeField(table, field, type, value);
    if (result.error) { errors.push(result.error); continue; }
    normalized[field] = result.value;
  }
  return { changes: normalized, errors };
}

/** 新增行：在字段白名单之上，再检查必填字段齐全、ID 是小写短横线格式。 */
export function validateConfigInsert(table: string, id: string, values: Record<string, unknown>) {
  if (!insertRequired[table]) return { values: {} as Record<string, unknown>, errors: [`表 ${table} 不允许新增`] };
  if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(id)) return { values: {} as Record<string, unknown>, errors: ['ID 只能是小写字母、数字和短横线，最多 40 个字符'] };
  const { changes, errors } = validateConfigChanges(table, values);
  for (const field of insertRequired[table]) {
    if (changes[field] === undefined || changes[field] === null) errors.push(`${configFieldLabel(table, field)} 是必填项`);
  }
  return { values: changes, errors };
}

/** 把 diff 里的值显示成店主能读的话：流水显示盒数和单价，布尔显示是否。 */
export function formatDiffValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '无';
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value !== 'object') return String(value);
  const record = value as Record<string, unknown>;
  if ('quantity' in record) {
    const origin = record.source === 'seed' ? '种子' : record.source === 'actual' ? '实际' : '';
    return `${String(record.quantity)} 盒 × ¥${Number(record.price).toFixed(2)}${origin ? `（${origin}）` : ''}`;
  }
  return JSON.stringify(value);
}

export function summarizeWrite(kind: string, payload: Record<string, unknown>) {
  if (kind === 'sales.upsert') {
    const rows = Array.isArray(payload.rows) ? payload.rows.length : 0;
    return `写入 ${rows} 条实际销售流水（${String(payload.date ?? '')}）`;
  }
  if (kind === 'day_total.upsert') {
    return `写入 ${String(payload.date ?? '')} 当日总额 ¥${String(payload.totalAmount ?? '')}`;
  }
  if (kind === 'config.upsert') {
    return `修改 ${configTableLabels[String(payload.table)] ?? String(payload.table ?? '')} / ${String(payload.id ?? '')}`;
  }
  if (kind === 'config.insert') {
    return `新增 ${configTableLabels[String(payload.table)] ?? String(payload.table ?? '')} / ${String(payload.id ?? '')}`;
  }
  if (kind === 'shipment.insert') {
    const name = writeProductNames[String(payload.productId)] ?? String(payload.productId ?? '');
    return `登记在途订货：${name} ${String(payload.quantity ?? '')} 盒（${String(payload.arrivalDate ?? '')} 到货）`;
  }
  if (kind === 'batch.insert') {
    const name = writeProductNames[String(payload.productId)] ?? String(payload.productId ?? '');
    return `录入到货批次：${name} ${String(payload.quantity ?? '')} 盒（${String(payload.arrivedOn ?? '')} 到货）`;
  }
  return kind;
}

/** 模型不可用时的兜底：只解析“商品 + 盒数”这类明确说法，解析不出来就不提议。 */
export function parseSalesStatement(
  text: string,
  products: { id: string; name: string; referencePrice: number }[],
  storeDate: string,
  offsetDate: (date: string, days: number) => string,
): Omit<WriteProposal, 'id'> | null {
  const normalized = text.replace(/，/g, ',').replace(/\s+/g, ' ').trim();
  if (!normalized || !/卖|售|出货|录入|记|实收|营收|收入/.test(normalized)) return null;
  const warnings: string[] = [];
  let date = storeDate;
  const full = normalized.match(/(\d{4})\s*[年-]\s*(\d{1,2})\s*[月-]\s*(\d{1,2})\s*日?/);
  const short = normalized.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
  if (full) date = `${full[1]}-${full[2].padStart(2, '0')}-${full[3].padStart(2, '0')}`;
  else if (short) date = `${storeDate.slice(0, 4)}-${short[1].padStart(2, '0')}-${short[2].padStart(2, '0')}`;
  else if (/昨天/.test(normalized)) date = offsetDate(storeDate, -1);
  else if (/前天/.test(normalized)) date = offsetDate(storeDate, -2);
  else if (!/今天|今日/.test(normalized)) warnings.push(`没有说明日期，按营业日 ${storeDate} 记入。`);
  if (new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null;
  const rows: SalesRowInput[] = [];
  const clauses = normalized.split(/[,;。;\n]/).filter(Boolean);
  for (const [index, clause] of clauses.entries()) {
    for (const product of products) {
      const quantity = quantityInClause(clause, product.name);
      if (quantity === null) continue;
      // 单价可能写在紧跟的短句里：“车厘子3盒，60元一盒”。
      const next = clauses[index + 1];
      const stated = priceIn(clause) ?? (next && /^\s*(每盒|单价|@)?\s*\d+(?:\.\d+)?\s*(元|块)/.test(next) ? priceIn(next) : null);
      const price = money(stated ?? product.referencePrice);
      if (stated === null) warnings.push(`${product.name}没有说明单价，按参考价 ¥${price.toFixed(2)} 记入。`);
      rows.push({ productId: product.id, quantity, price });
    }
  }
  if (rows.length) {
    return {
      kind: 'sales.upsert',
      payload: { date, rows, source: 'assistant', note: '助手提议（规则解析）' },
      summary: summarizeWrite('sales.upsert', { date, rows }),
      warnings: [...warnings, '这是写入提案，确认后才会保存。'],
    };
  }
  const total = normalized.match(/(\d+(?:\.\d+)?)\s*(?:元|块)/);
  if (total && Number(total[1]) >= 50 && /实收|销售额|营收|收入|总共|一共|合计|全天|今天卖|今日卖|卖了/.test(normalized) && !/多少|几盒|单价|一盒/.test(normalized)) {
    return {
      kind: 'day_total.upsert',
      payload: { date, totalAmount: money(Number(total[1])), source: 'assistant', note: '助手提议（规则解析）' },
      summary: summarizeWrite('day_total.upsert', { date, totalAmount: money(Number(total[1])) }),
      warnings: [...warnings, '这是写入提案，确认后才会保存。'],
    };
  }
  return null;
}

function priceIn(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)\s*(?:元|块)/);
  return match ? Number(match[1]) : null;
}

function quantityInClause(clause: string, name: string): number | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = clause.match(new RegExp(`${escaped}[^0-9]{0,8}(\\d+(?:\\.\\d+)?)\\s*盒`))
    ?? clause.match(new RegExp(`(\\d+(?:\\.\\d+)?)\\s*盒[^0-9]{0,4}${escaped}`));
  if (!match) return null;
  const quantity = Number(match[1]);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : null;
}
