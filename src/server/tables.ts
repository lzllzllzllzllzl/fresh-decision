import { database } from './db.js';
import type { Scope } from '../lib/recordScope.js';

type ColumnSpec = { name: string; mask?: 'session' };
type TableSpec = { name: string; label: string; description: string; columns: ColumnSpec[]; orderBy: string; scope: Scope; editable?: string[]; insertable?: boolean };

/** 只读白名单：只暴露经营演示表；售货单原文、图片指纹和会话 ID 不进入视图。scope 说明表属于全店还是各个会话。 */
export const TABLE_SPECS: TableSpec[] = [
  {
    name: 'stores', label: '店铺', description: '店铺与营业日',
    columns: [{ name: 'id' }, { name: 'name' }, { name: 'simulation_date' }, { name: 'timezone' }, { name: 'budget' }, { name: 'capacity' }],
    orderBy: 'id', scope: 'store',
  },
  {
    name: 'products', label: '商品', description: '在售商品与规格',
    columns: [{ name: 'id' }, { name: 'name' }, { name: 'spec' }, { name: 'unit' }, { name: 'reference_price' }, { name: 'purchase_price' }, { name: 'elasticity' }, { name: 'position' }],
    orderBy: 'position', scope: 'store',
  },
  {
    name: 'batches', label: '批次库存', description: '按批次管理货龄与可售时间',
    columns: [{ name: 'id' }, { name: 'product_id' }, { name: 'arrived_on' }, { name: 'sell_by' }, { name: 'quantity' }, { name: 'cost' }, { name: 'quality' }],
    orderBy: 'id', scope: 'store',
  },
  {
    name: 'daily_sales', label: '销售流水（种子）', description: '演示用的 42 天日销量，会被实际流水覆盖',
    columns: [{ name: 'product_id' }, { name: 'sale_date' }, { name: 'quantity' }, { name: 'price' }, { name: 'stockout' }],
    orderBy: 'sale_date DESC, product_id', scope: 'store',
  },
  {
    name: 'market_prices', label: '市场行情', description: '市场参考价',
    columns: [{ name: 'product_id' }, { name: 'price_date' }, { name: 'reference_price' }],
    orderBy: 'price_date DESC, product_id', scope: 'store',
  },
  {
    name: 'incoming_shipments', label: '在途到货', description: '已确定到货，避免重复采购',
    columns: [{ name: 'id' }, { name: 'product_id' }, { name: 'arrival_date' }, { name: 'quantity' }, { name: 'cost' }],
    orderBy: 'arrival_date, id', scope: 'store',
  },
  {
    name: 'confirmed_orders', label: '确认订单', description: '团购与品质要求',
    columns: [{ name: 'id' }, { name: 'product_id' }, { name: 'delivery_date' }, { name: 'quantity' }, { name: 'minimum_quality' }],
    orderBy: 'delivery_date, id', scope: 'store',
  },
  {
    name: 'action_records', label: '经营记录', description: '各会话采用过的方案与回填',
    columns: [{ name: 'id' }, { name: 'session_id', mask: 'session' }, { name: 'scenario' }, { name: 'plan' }, { name: 'actuals' }, { name: 'ai_decision' }, { name: 'created_at' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'catalog_candidates', label: '选品候选', description: '下一批可试销的品类；单位、起订量按配置读取',
    columns: [{ name: 'id' }, { name: 'name' }, { name: 'category' }, { name: 'spec' }, { name: 'unit' }, { name: 'purchase_unit' }, { name: 'units_per_purchase_unit' }, { name: 'reference_price' }, { name: 'purchase_price' }, { name: 'elasticity' }, { name: 'shelf_life_days' }, { name: 'loss_risk' }, { name: 'min_order' }, { name: 'supplier' }, { name: 'active' }],
    orderBy: 'category, id', scope: 'store',
    editable: ['name', 'category', 'spec', 'unit', 'purchase_unit', 'units_per_purchase_unit', 'reference_price', 'purchase_price', 'elasticity', 'shelf_life_days', 'loss_risk', 'min_order', 'supplier', 'active'],
    insertable: true,
  },
  {
    name: 'promotion_channels', label: '投放渠道', description: '推广渠道参数',
    columns: [{ name: 'id' }, { name: 'name' }, { name: 'unit' }, { name: 'unit_cost' }, { name: 'reach_per_unit' }, { name: 'conversion_rate' }, { name: 'min_budget' }, { name: 'note' }],
    orderBy: 'id', scope: 'store',
    editable: ['name', 'unit', 'unit_cost', 'reach_per_unit', 'conversion_rate', 'min_budget', 'note'],
  },
  {
    name: 'campaigns', label: '投放记录', description: '投放执行记录（预留）',
    columns: [{ name: 'id' }, { name: 'session_id', mask: 'session' }, { name: 'budget' }, { name: 'objective' }, { name: 'allocation' }, { name: 'created_at' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'customer_segments', label: '客群', description: '新客、回流、团购与家庭客',
    columns: [{ name: 'id' }, { name: 'name' }, { name: 'size' }, { name: 'avg_ticket' }, { name: 'recency_days' }, { name: 'preferred_products' }, { name: 'note' }],
    orderBy: 'id', scope: 'store',
    editable: ['name', 'size', 'avg_ticket', 'recency_days', 'preferred_products', 'note'],
    insertable: true,
  },
  {
    name: 'service_policies', label: '客服政策', description: '退换、赔付、储存、配送、团购、会员',
    columns: [{ name: 'id' }, { name: 'category' }, { name: 'keywords' }, { name: 'question' }, { name: 'answer' }, { name: 'compensation_cap' }, { name: 'escalate' }, { name: 'policy_version' }],
    orderBy: 'id', scope: 'store',
    editable: ['category', 'keywords', 'question', 'answer', 'compensation_cap', 'escalate', 'policy_version'],
  },
  {
    name: 'sales_imports', label: '销售录入', description: '各会话确认过的售货单与汇总（不含原文）',
    columns: [{ name: 'id' }, { name: 'session_id', mask: 'session' }, { name: 'filename' }, { name: 'source' }, { name: 'sale_date' }, { name: 'scope' }, { name: 'total_amount' }, { name: 'created_at' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'daily_sales_actual', label: '实际流水', description: '店主确认写入的实际销售',
    columns: [{ name: 'id' }, { name: 'product_id' }, { name: 'sale_date' }, { name: 'quantity' }, { name: 'price' }, { name: 'source' }, { name: 'note' }, { name: 'updated_at' }],
    orderBy: 'sale_date DESC, product_id', scope: 'store',
  },
  {
    name: 'sales_day_totals', label: '当日总额', description: '只有总额的销售汇总',
    columns: [{ name: 'sale_date' }, { name: 'total_amount' }, { name: 'source' }, { name: 'note' }, { name: 'updated_at' }],
    orderBy: 'sale_date DESC', scope: 'store',
  },
  {
    name: 'write_audit', label: '写入审计', description: '每次写入的前后值',
    columns: [{ name: 'id' }, { name: 'session_id', mask: 'session' }, { name: 'source' }, { name: 'kind' }, { name: 'table_name' }, { name: 'record_id' }, { name: 'before' }, { name: 'after' }, { name: 'created_at' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
];

const tableNames = TABLE_SPECS.map(spec => `'${spec.name}'`).join(', ');

type CountRow = { table_name: string; n: number };
type ColumnRow = { table_name: string; column_name: string; data_type: string };

export async function listTables() {
  const sql = database();
  const countSql = TABLE_SPECS.map(spec => `SELECT '${spec.name}' AS table_name, COUNT(*)::int AS n FROM "${spec.name}"`).join(' UNION ALL ');
  const counts = (await sql.query(countSql)) as CountRow[];
  const columns = (await sql.query(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN (${tableNames}) ORDER BY table_name, ordinal_position`)) as ColumnRow[];
  const byTable = new Map(columns.map(column => [column.table_name, [] as { name: string; type: string }[]]));
  for (const column of columns) byTable.get(column.table_name)?.push({ name: column.column_name, type: column.data_type });
  return TABLE_SPECS.map(spec => ({
    name: spec.name,
    label: spec.label,
    description: spec.description,
    scope: spec.scope,
    rows: counts.find(count => count.table_name === spec.name)?.n ?? 0,
    columns: (byTable.get(spec.name) ?? []).filter(column => spec.columns.some(allowed => allowed.name === column.name)),
    // 只把表里实际存在的列列为可编辑：后加的列要等迁移跑过才会出现。
    editable: (spec.editable ?? []).filter(field => (byTable.get(spec.name) ?? []).some(column => column.name === field)),
    insertable: spec.insertable ?? false,
  }));
}

/** 表里实际存在的列，缓存 60 秒。白名单里的列要等迁移跑过才会出现，读取和编辑都只认已有的列。 */
const columnCache = new Map<string, { at: number; columns: Promise<Set<string>> }>();
export async function existingColumns(table: string): Promise<Set<string>> {
  const cached = columnCache.get(table);
  if (cached && Date.now() - cached.at < 60000) return cached.columns;
  const columns = database()
    .query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`, [table])
    .then(rows => new Set((rows as { column_name: string }[]).map(row => row.column_name)), error => { columnCache.delete(table); throw error; });
  columnCache.set(table, { at: Date.now(), columns });
  return columns;
}

/**
 * 读一张表。会话表列出的是本店全部会话的行，不按会话过滤（底表页用来看全貌）；
 * 带上当前会话 ID 时标出哪些行属于它，并返回会话数，页面上说明范围。
 */
export async function readTable(name: string, limit: number, offset: number, sessionId?: string) {
  const spec = TABLE_SPECS.find(item => item.name === name);
  if (!spec) throw new Error('表不在允许列表中');
  const sql = database();
  const present = await existingColumns(spec.name);
  const columns = spec.columns.filter(column => present.has(column.name));
  const selectList = columns.map(column => column.mask === 'session'
    // 会话 ID 只显示前 8 位；有的表把它存成 uuid，先转成文字再截。
    ? `LEFT("${column.name}"::text, 8) || '…' AS "${column.name}"`
    : `"${column.name}"`).join(', ');
  const rows = (await sql.query(`SELECT ${selectList} FROM "${spec.name}" ORDER BY ${spec.orderBy} LIMIT $1 OFFSET $2`, [limit, offset])) as Record<string, unknown>[];
  const totalRows = (await sql.query(`SELECT COUNT(*)::int AS n FROM "${spec.name}"`)) as { n: number }[];
  const sessioned = spec.scope === 'session';
  const sessionRows = sessioned ? (await sql.query(`SELECT COUNT(DISTINCT session_id)::int AS n FROM "${spec.name}"`))[0] : undefined;
  const ownRows = sessioned && sessionId ? await sql.query(`SELECT id FROM "${spec.name}" WHERE session_id=$1`, [sessionId]) : [];
  const own = new Set(ownRows.map(row => String(row.id)));
  return {
    table: spec.name,
    label: spec.label,
    description: spec.description,
    scope: spec.scope,
    columns: columns.map(column => column.name),
    rows: rows.map(row => ({ ...row })),
    // 与 rows 一一对应：这一行是否属于当前会话。只对会话表返回。
    mine: sessioned ? rows.map(row => own.has(String(row.id))) : undefined,
    sessions: sessioned ? Number(sessionRows?.n ?? 0) : undefined,
    editable: (spec.editable ?? []).filter(field => present.has(field)),
    insertable: spec.insertable ?? false,
    total: totalRows[0]?.n ?? 0,
    limit,
    offset,
  };
}
