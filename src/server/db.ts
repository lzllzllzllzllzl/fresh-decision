import { neon } from '@neondatabase/serverless';
import { applyScenario, createDemoSnapshot } from '../lib/demo.js';
import type { ChainConfig, LossRisk } from '../lib/chain.js';
import { mergeSales, type ActualSale } from '../lib/writeLogic.js';
import { mergeSeasonEvidence, staticSeasonEvidence, type SeasonEvidenceMap, type SeasonScoreRow } from '../lib/shenzhenSeason.js';
import type { ActionRecord, Scenario, Snapshot } from '../lib/types.js';
import { ensureCurrentDay, ensureRestockColumns } from './rollDay.js';

export function database() {
  if (!process.env.DATABASE_URL) throw new Error('数据库未配置');
  return neon(process.env.DATABASE_URL, { fetchOptions: { signal: AbortSignal.timeout(12000) } });
}

export async function readSnapshot(scenario: Scenario): Promise<Snapshot> {
  const sql = database();
  // 每天首次读取时把营业日自愈到上海当天；滚动失败不阻断读取，沿用当前营业日并由下次请求重试。
  // 先确保批次/在途表有 source 列，滚动才能只动种子行、保留店主补录的补货。
  try { await ensureRestockColumns(sql); } catch (error) { console.error('[restock] 补货字段检查失败：', error); }
  try {
    const roll = await ensureCurrentDay(sql);
    if (roll.rolled) console.info(`[roll-day] 营业日 ${roll.from} -> ${roll.today}`);
  } catch (error) {
    console.error('[roll-day] 自动滚动失败，沿用当前营业日：', error);
  }
  const [stores, products, batches, sales, incoming, orders, market] = await sql.transaction([
    sql.query('SELECT * FROM stores WHERE id = $1', ['demo-fruit-shop']),
    sql.query('SELECT * FROM products ORDER BY position'),
    sql.query('SELECT * FROM batches ORDER BY id'),
    sql.query('SELECT * FROM daily_sales ORDER BY sale_date, product_id'),
    sql.query('SELECT * FROM incoming_shipments ORDER BY id'),
    sql.query('SELECT * FROM confirmed_orders ORDER BY id'),
    sql.query('SELECT DISTINCT ON (product_id) product_id,reference_price FROM market_prices WHERE price_date <= (SELECT simulation_date FROM stores WHERE id=$1) ORDER BY product_id,price_date DESC', ['demo-fruit-shop']),
  ]);
  if (!stores[0] || products.length !== 3 || batches.length === 0) throw new Error('店铺数据尚未初始化');
  const s = stores[0];
  const seedSales = sales.map((row: Record<string, unknown>) => ({ productId: String(row.product_id), date: String(row.sale_date), quantity: Number(row.quantity), price: Number(row.price), stockout: Boolean(row.stockout) }));
  let actualSales: ActualSale[] = [];
  let dayTotals: { date: string; amount: number }[] = [];
  try {
    const actualRows = await sql.query('SELECT product_id, sale_date, quantity, price, source FROM daily_sales_actual');
    actualSales = actualRows.map((row: Record<string, unknown>) => ({
      productId: String(row.product_id), date: String(row.sale_date), quantity: Number(row.quantity), price: Number(row.price),
      source: row.source as ActualSale['source'],
    }));
    const totalRows = await sql.query('SELECT sale_date, total_amount FROM sales_day_totals');
    dayTotals = totalRows.map((row: Record<string, unknown>) => ({ date: String(row.sale_date), amount: Number(row.total_amount) }));
  } catch { /* 写入表尚未迁移时，继续使用种子流水 */ }
  return applyScenario({
    store: { id: s.id, name: s.name, date: s.simulation_date, timezone: s.timezone, budget: Number(s.budget), capacity: s.capacity },
    products: products.map(p => ({ id: p.id, name: p.name, spec: p.spec, unit: p.unit, referencePrice: Number(market.find(m=>m.product_id===p.id)?.reference_price ?? p.reference_price), purchasePrice: Number(p.purchase_price), elasticity: Number(p.elasticity) })),
    batches: batches.map(b => ({ id: b.id, productId: b.product_id, arrivedOn: b.arrived_on, sellBy: b.sell_by, quantity: b.quantity, cost: Number(b.cost), quality: b.quality })),
    sales: mergeSales(seedSales, actualSales),
    incoming: incoming.map(i => ({ id: i.id, productId: i.product_id, date: i.arrival_date, quantity: i.quantity, cost: Number(i.cost) })),
    orders: orders.map(o => ({ id: o.id, productId: o.product_id, date: o.delivery_date, quantity: o.quantity, minimumQuality: o.minimum_quality })),
    scenario, source: 'neon', asOf: `${s.simulation_date}T09:00:00+08:00`, dayTotals,
  }, scenario);
}

export async function snapshotWithFallback(scenario: Scenario) {
  try { return { snapshot: await readSnapshot(scenario), degraded: false }; }
  catch { return { snapshot: applyScenario(createDemoSnapshot(), scenario), degraded: true }; }
}

export async function executionHistory(sessionId: string): Promise<ActionRecord[]> {
  const rows = await database().query('SELECT * FROM action_records WHERE session_id = $1 ORDER BY created_at DESC LIMIT 12', [sessionId]);
  return rows.map(row => ({ id: row.id, sessionId: row.session_id, scenario: row.scenario, plan: row.plan, actuals: row.actuals, aiDecision: row.ai_decision ?? null, actions: row.actions ?? null, createdAt: row.created_at }));
}

/**
 * 读取水果季节分表：每次试销推荐都重新读，店主改表后下一次推荐立即生效。
 * 表未迁移、数据库不可用或表为空时回退到代码内静态映射，并返回 source 让页面如实标注。
 */
export async function readFruitSeasonScores(): Promise<{ evidence: SeasonEvidenceMap; source: 'neon' | 'static'; loaded: number }> {
  const num = (value: unknown) => value === null || value === undefined || value === '' ? Number.NaN : Number(value);
  try {
    const rows = await database().query(
      'SELECT id, name, category, trial_candidate, spring, summer, autumn, winter, temperature_sensitivity, source, source_url, basis FROM fruit_season_scores ORDER BY id',
    );
    const mapped: SeasonScoreRow[] = rows.map((row: Record<string, unknown>) => ({
      id: String(row.id ?? ''), name: String(row.name ?? ''), category: String(row.category ?? ''),
      trialCandidate: Boolean(row.trial_candidate),
      spring: num(row.spring), summer: num(row.summer), autumn: num(row.autumn), winter: num(row.winter),
      temperatureSensitivity: num(row.temperature_sensitivity),
      source: String(row.source ?? ''), sourceUrl: String(row.source_url ?? ''), basis: String(row.basis ?? ''),
    }));
    const merged = mergeSeasonEvidence(mapped);
    if (merged.loaded > 0) return { evidence: merged.evidence, source: 'neon', loaded: merged.loaded };
  } catch { /* 表未迁移或数据库不可用时回退静态映射 */ }
  return { evidence: staticSeasonEvidence(), source: 'static', loaded: 0 };
}

/** 读取全链路四张配置表；表不存在或数据库不可用时抛错，由调用方回退到静态配置。 */
export async function readChainData(): Promise<ChainConfig> {
  const sql = database();
  const [candidates, channels, segments, policies] = await sql.transaction([
    sql.query('SELECT * FROM catalog_candidates ORDER BY id'),
    sql.query('SELECT * FROM promotion_channels ORDER BY id'),
    sql.query('SELECT * FROM customer_segments ORDER BY id'),
    sql.query('SELECT * FROM service_policies ORDER BY id'),
  ]);
  return {
    catalogCandidates: candidates.map((row: Record<string, unknown>) => ({
      id: String(row.id), name: String(row.name), category: String(row.category), spec: String(row.spec), unit: String(row.unit),
      referencePrice: Number(row.reference_price), purchasePrice: Number(row.purchase_price), elasticity: Number(row.elasticity),
      shelfLifeDays: Number(row.shelf_life_days), lossRisk: String(row.loss_risk) as LossRisk, minOrder: Number(row.min_order),
      supplier: String(row.supplier), active: Boolean(row.active),
      // 采购单位两列由 scripts/migrate-units.ts 追加；表里还没有这两列时视为与销售单位相同。
      purchaseUnit: row.purchase_unit == null ? null : String(row.purchase_unit),
      unitsPerPurchaseUnit: row.units_per_purchase_unit == null ? null : Number(row.units_per_purchase_unit),
    })),
    promotionChannels: channels.map((row: Record<string, unknown>) => ({
      id: String(row.id), name: String(row.name), unit: String(row.unit), unitCost: Number(row.unit_cost),
      reachPerUnit: Number(row.reach_per_unit), conversionRate: Number(row.conversion_rate), minBudget: Number(row.min_budget), note: String(row.note),
    })),
    customerSegments: segments.map((row: Record<string, unknown>) => ({
      id: String(row.id) as ChainConfig['customerSegments'][number]['id'], name: String(row.name), size: Number(row.size),
      avgTicket: Number(row.avg_ticket), recencyDays: row.recency_days === null ? null : Number(row.recency_days),
      preferredProducts: String(row.preferred_products ?? '').split(',').filter(Boolean), note: String(row.note),
    })),
    servicePolicies: policies.map((row: Record<string, unknown>) => ({
      id: String(row.id), category: String(row.category), keywords: String(row.keywords ?? '').split(',').filter(Boolean),
      question: String(row.question), answer: String(row.answer), compensationCap: row.compensation_cap === null ? null : String(row.compensation_cap),
      escalate: Boolean(row.escalate), policyVersion: row.policy_version === null || row.policy_version === undefined ? null : String(row.policy_version),
    })),
  };
}
