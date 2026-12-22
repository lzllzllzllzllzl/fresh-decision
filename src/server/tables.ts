import { database } from './db.js';
import type { Scope } from '../lib/recordScope.js';

type ColumnSpec = { name: string; label: string; format?: ColumnFormat; mask?: 'session' };
export type ColumnFormat = 'money' | 'date' | 'datetime' | 'int' | 'number' | 'percent' | 'bool' | 'json' | 'csv';
type TableSpec = { name: string; label: string; description: string; source: string; impact: string; columns: ColumnSpec[]; orderBy: string; scope: Scope; editable?: string[]; insertable?: boolean };

/** 只读白名单：只暴露经营演示表；售货单原文、图片指纹和会话 ID 不进入视图。scope 说明表属于全店还是各个会话。 */
export const TABLE_SPECS: TableSpec[] = [
  {
    name: 'stores', label: '店铺', description: '店铺与营业日', source: '种子数据（scripts/seed.ts）', impact: '营业日、预算、仓储容量',
    columns: [{ name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'simulation_date', label: '营业日', format: 'date' }, { name: 'timezone', label: '时区' }, { name: 'budget', label: '预算（元）', format: 'money' }, { name: 'capacity', label: '仓储容量（盒）', format: 'int' }],
    orderBy: 'id', scope: 'store',
  },
  {
    name: 'products', label: '商品', description: '在售商品与规格', source: '种子数据', impact: '定价、补货、选品',
    columns: [{ name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'spec', label: '规格' }, { name: 'unit', label: '单位' }, { name: 'reference_price', label: '参考售价（元）', format: 'money' }, { name: 'purchase_price', label: '采购价（元）', format: 'money' }, { name: 'elasticity', label: '价格弹性', format: 'number' }, { name: 'position', label: '排序', format: 'int' }],
    orderBy: 'position', scope: 'store',
  },
  {
    name: 'batches', label: '批次库存', description: '按批次管理货龄与可售时间', source: '种子数据（营业日刷新）+ 店主补货录入', impact: '今日定价、次日补货',
    columns: [{ name: 'id', label: 'ID' }, { name: 'product_id', label: '商品' }, { name: 'arrived_on', label: '到货日', format: 'date' }, { name: 'sell_by', label: '可售截止日', format: 'date' }, { name: 'quantity', label: '数量', format: 'int' }, { name: 'cost', label: '采购成本（元）', format: 'money' }, { name: 'quality', label: '品质' }],
    orderBy: 'id', scope: 'store',
  },
  {
    name: 'daily_sales', label: '销售流水（种子）', description: '演示用的 42 天日销量，会被实际流水覆盖', source: '种子数据（42 天）', impact: '需求预测（被实际流水覆盖）',
    columns: [{ name: 'product_id', label: '商品' }, { name: 'sale_date', label: '销售日期', format: 'date' }, { name: 'quantity', label: '数量', format: 'int' }, { name: 'price', label: '单价（元）', format: 'money' }, { name: 'stockout', label: '缺货', format: 'bool' }],
    orderBy: 'sale_date DESC, product_id', scope: 'store',
  },
  {
    name: 'market_prices', label: '市场行情', description: '市场参考价', source: '种子数据', impact: '行情情景',
    columns: [{ name: 'product_id', label: '商品' }, { name: 'price_date', label: '价格日期', format: 'date' }, { name: 'reference_price', label: '参考售价（元）', format: 'money' }],
    orderBy: 'price_date DESC, product_id', scope: 'store',
  },
  {
    name: 'incoming_shipments', label: '在途到货', description: '已确定到货，避免重复采购', source: '种子数据 + 店主补货录入', impact: '补货扣除在途',
    columns: [{ name: 'id', label: 'ID' }, { name: 'product_id', label: '商品' }, { name: 'arrival_date', label: '到货日', format: 'date' }, { name: 'quantity', label: '数量', format: 'int' }, { name: 'cost', label: '采购成本（元）', format: 'money' }],
    orderBy: 'arrival_date, id', scope: 'store',
  },
  {
    name: 'confirmed_orders', label: '确认订单', description: '团购与品质要求', source: '种子数据', impact: '补货（已确认订单不随情景减少）',
    columns: [{ name: 'id', label: 'ID' }, { name: 'product_id', label: '商品' }, { name: 'delivery_date', label: '送达日', format: 'date' }, { name: 'quantity', label: '数量', format: 'int' }, { name: 'minimum_quality', label: '最低品质' }],
    orderBy: 'delivery_date, id', scope: 'store',
  },
  {
    name: 'action_records', label: '经营记录', description: '各会话采用过的方案与回填', source: '店主采用方案（页面写入）', impact: '经营记录、复盘',
    columns: [{ name: 'id', label: 'ID' }, { name: 'session_id', label: '会话', mask: 'session' }, { name: 'scenario', label: '经营情景' }, { name: 'plan', label: '方案', format: 'json' }, { name: 'actuals', label: '实际结果', format: 'json' }, { name: 'ai_decision', label: 'AI 决策', format: 'json' }, { name: 'created_at', label: '创建时间', format: 'datetime' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'catalog_candidates', label: '选品候选', description: '下一批可试销的品类；单位、起订量按配置读取', source: '种子数据 + 店主编辑', impact: '选品试销',
    columns: [{ name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'category', label: '类别' }, { name: 'spec', label: '规格' }, { name: 'unit', label: '单位' }, { name: 'purchase_unit', label: '采购单位' }, { name: 'units_per_purchase_unit', label: '每采购单位含销售单位', format: 'int' }, { name: 'reference_price', label: '参考售价（元）', format: 'money' }, { name: 'purchase_price', label: '采购价（元）', format: 'money' }, { name: 'elasticity', label: '价格弹性', format: 'number' }, { name: 'shelf_life_days', label: '货架期（天）', format: 'int' }, { name: 'loss_risk', label: '损耗风险' }, { name: 'min_order', label: '最小起订量', format: 'int' }, { name: 'supplier', label: '供应商' }, { name: 'active', label: '启用', format: 'bool' }],
    orderBy: 'category, id', scope: 'store',
    editable: ['name', 'category', 'spec', 'unit', 'purchase_unit', 'units_per_purchase_unit', 'reference_price', 'purchase_price', 'elasticity', 'shelf_life_days', 'loss_risk', 'min_order', 'supplier', 'active'],
    insertable: true,
  },
  {
    name: 'fruit_season_scores', label: '水果季节分', description: '深圳试销优先级：15 种水果四季供给分与天气敏感度，只读展示；试销候选标记仅说明，实际候选以选品候选表为准', source: '公开产地上市资料整理（scripts/migrate-season-scores.ts 写入）', impact: '试销优先级（季节供给分占 75%）',
    columns: [
      { name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'category', label: '类别' },
      { name: 'trial_candidate', label: '试销候选（说明）', format: 'bool' },
      { name: 'spring', label: '春季分', format: 'int' }, { name: 'summer', label: '夏季分', format: 'int' },
      { name: 'autumn', label: '秋季分', format: 'int' }, { name: 'winter', label: '冬季分', format: 'int' },
      { name: 'temperature_sensitivity', label: '天气敏感度（±分）', format: 'int' },
      { name: 'source', label: '来源' }, { name: 'source_url', label: '来源链接' }, { name: 'basis', label: '依据' },
      { name: 'updated_at', label: '更新时间', format: 'datetime' },
    ],
    orderBy: 'id', scope: 'store',
  },
  {
    name: 'promotion_channels', label: '投放渠道', description: '推广渠道参数', source: '种子数据 + 店主编辑', impact: '投放估算',
    columns: [{ name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'unit', label: '单位' }, { name: 'unit_cost', label: '每份成本（元）', format: 'money' }, { name: 'reach_per_unit', label: '每份触达（人）', format: 'int' }, { name: 'conversion_rate', label: '转化率', format: 'percent' }, { name: 'min_budget', label: '最小起投（元）', format: 'money' }, { name: 'note', label: '备注' }],
    orderBy: 'id', scope: 'store',
    editable: ['name', 'unit', 'unit_cost', 'reach_per_unit', 'conversion_rate', 'min_budget', 'note'],
  },
  {
    name: 'campaigns', label: '投放记录', description: '投放执行记录（预留）', source: '预留（本轮未写入）', impact: '投放执行记录',
    columns: [{ name: 'id', label: 'ID' }, { name: 'session_id', label: '会话', mask: 'session' }, { name: 'budget', label: '预算（元）', format: 'money' }, { name: 'objective', label: '目标' }, { name: 'allocation', label: '分配' }, { name: 'created_at', label: '创建时间', format: 'datetime' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'customer_segments', label: '客群', description: '新客、回流、团购与家庭客', source: '种子数据 + 店主编辑/新增', impact: '获客估算',
    columns: [{ name: 'id', label: 'ID' }, { name: 'name', label: '名称' }, { name: 'size', label: '人数', format: 'int' }, { name: 'avg_ticket', label: '客单价（元）', format: 'money' }, { name: 'recency_days', label: '未复购天数', format: 'int' }, { name: 'preferred_products', label: '偏好商品', format: 'csv' }, { name: 'note', label: '备注' }],
    orderBy: 'id', scope: 'store',
    editable: ['name', 'size', 'avg_ticket', 'recency_days', 'preferred_products', 'note'],
    insertable: true,
  },
  {
    name: 'service_policies', label: '客服政策', description: '退换、赔付、储存、配送、团购、会员', source: '种子数据 + 店主编辑', impact: '客服政策问答',
    columns: [{ name: 'id', label: 'ID' }, { name: 'category', label: '类别' }, { name: 'keywords', label: '关键词', format: 'csv' }, { name: 'question', label: '问题' }, { name: 'answer', label: '回答' }, { name: 'compensation_cap', label: '赔付上限' }, { name: 'escalate', label: '升级店主', format: 'bool' }, { name: 'policy_version', label: '政策版本' }],
    orderBy: 'id', scope: 'store',
    editable: ['category', 'keywords', 'question', 'answer', 'compensation_cap', 'escalate', 'policy_version'],
  },
  {
    name: 'sales_imports', label: '销售录入', description: '各会话确认过的售货单与汇总（不含原文）', source: '店主保存售货单（页面写入）', impact: '销售录入、实际流水来源',
    columns: [{ name: 'id', label: 'ID' }, { name: 'session_id', label: '会话', mask: 'session' }, { name: 'filename', label: '文件名' }, { name: 'source', label: '来源' }, { name: 'sale_date', label: '销售日期', format: 'date' }, { name: 'scope', label: '范围' }, { name: 'total_amount', label: '总额（元）', format: 'money' }, { name: 'created_at', label: '创建时间', format: 'datetime' }],
    orderBy: 'created_at DESC', scope: 'session',
  },
  {
    name: 'daily_sales_actual', label: '实际流水', description: '店主确认写入的实际销售', source: '店主确认写入（页面/助手提案）', impact: '单品预测、复盘',
    columns: [{ name: 'id', label: 'ID' }, { name: 'product_id', label: '商品' }, { name: 'sale_date', label: '销售日期', format: 'date' }, { name: 'quantity', label: '数量', format: 'int' }, { name: 'price', label: '单价（元）', format: 'money' }, { name: 'source', label: '来源' }, { name: 'note', label: '备注' }, { name: 'updated_at', label: '更新时间', format: 'datetime' }],
    orderBy: 'sale_date DESC, product_id', scope: 'store',
  },
  {
    name: 'sales_day_totals', label: '当日总额', description: '只有总额的销售汇总', source: '店主确认写入', impact: '复盘、数据底表（不参与单品预测）',
    columns: [{ name: 'sale_date', label: '销售日期', format: 'date' }, { name: 'total_amount', label: '总额（元）', format: 'money' }, { name: 'source', label: '来源' }, { name: 'note', label: '备注' }, { name: 'updated_at', label: '更新时间', format: 'datetime' }],
    orderBy: 'sale_date DESC', scope: 'store',
  },
  {
    name: 'write_audit', label: '写入审计', description: '每次写入的前后值', source: '每次写入自动记录', impact: '写入审计、撤销依据',
    columns: [{ name: 'id', label: 'ID' }, { name: 'session_id', label: '会话', mask: 'session' }, { name: 'source', label: '来源' }, { name: 'kind', label: '类型' }, { name: 'table_name', label: '表' }, { name: 'record_id', label: '记录' }, { name: 'before', label: '写入前', format: 'json' }, { name: 'after', label: '写入后', format: 'json' }, { name: 'created_at', label: '创建时间', format: 'datetime' }],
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
    origin: spec.source,
    impact: spec.impact,
    scope: spec.scope,
    rows: counts.find(count => count.table_name === spec.name)?.n ?? 0,
    // 业务视图用中文列名，技术视图用原始字段名；两者读的是同一批行。
    columns: (byTable.get(spec.name) ?? []).filter(column => spec.columns.some(allowed => allowed.name === column.name)).map(column => {
      const allowed = spec.columns.find(item => item.name === column.name);
      return { ...column, label: allowed?.label ?? column.name, format: allowed?.format };
    }),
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
 * 读一张表。会话表默认列出的是本店全部会话的行（底表页用来看全貌）；
 * 带上当前会话 ID 时标出哪些行属于它，并返回会话数；`mineOnly` 时只列当前会话的行。
 */
export async function readTable(name: string, limit: number, offset: number, sessionId?: string, mineOnly = false) {
  const spec = TABLE_SPECS.find(item => item.name === name);
  if (!spec) throw new Error('表不在允许列表中');
  const sql = database();
  const present = await existingColumns(spec.name);
  const columns = spec.columns.filter(column => present.has(column.name));
  const selectList = columns.map(column => column.mask === 'session'
    // 会话 ID 只显示前 8 位；有的表把它存成 uuid，先转成文字再截。
    ? `LEFT("${column.name}"::text, 8) || '…' AS "${column.name}"`
    : `"${column.name}"`).join(', ');
  // 只看本会话：只对会话表生效，且必须带上会话 ID；不改变其他表的范围。
  const filterMine = mineOnly && sessionId && spec.scope === 'session';
  const where = filterMine ? ' WHERE session_id = $3' : '';
  const rows = (await sql.query(`SELECT ${selectList} FROM "${spec.name}"${where} ORDER BY ${spec.orderBy} LIMIT $1 OFFSET $2`, filterMine ? [limit, offset, sessionId] : [limit, offset])) as Record<string, unknown>[];
  const totalRows = (await sql.query(`SELECT COUNT(*)::int AS n FROM "${spec.name}"${filterMine ? ' WHERE session_id = $1' : ''}`, filterMine ? [sessionId] : [])) as { n: number }[];
  const sessioned = spec.scope === 'session';
  const sessionRows = sessioned ? (await sql.query(`SELECT COUNT(DISTINCT session_id)::int AS n FROM "${spec.name}"`))[0] : undefined;
  const ownRows = sessioned && sessionId ? await sql.query(`SELECT id FROM "${spec.name}" WHERE session_id=$1`, [sessionId]) : [];
  const own = new Set(ownRows.map(row => String(row.id)));
  // 更新时间：优先 updated_at，其次 created_at；没有时间列的表返回 null。
  const timeColumn = present.has('updated_at') ? 'updated_at' : present.has('created_at') ? 'created_at' : null;
  const updatedAt = timeColumn ? String((await sql.query(`SELECT MAX("${timeColumn}")::text AS at FROM "${spec.name}"`))[0]?.at ?? '') || null : null;
  return {
    table: spec.name,
    label: spec.label,
    description: spec.description,
    origin: spec.source,
    impact: spec.impact,
    scope: spec.scope,
    updatedAt,
    columns: columns.map(column => column.name),
    columnMeta: columns.map(column => ({ name: column.name, label: column.label, format: column.format })),
    rows: rows.map(row => ({ ...row })),
    // 与 rows 一一对应：这一行是否属于当前会话。只对会话表返回。
    mine: sessioned ? rows.map(row => own.has(String(row.id))) : undefined,
    sessions: sessioned ? Number(sessionRows?.n ?? 0) : undefined,
    mineOnly: Boolean(filterMine),
    editable: (spec.editable ?? []).filter(field => present.has(field)),
    insertable: spec.insertable ?? false,
    total: totalRows[0]?.n ?? 0,
    limit,
    offset,
  };
}
