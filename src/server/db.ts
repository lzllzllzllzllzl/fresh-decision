import { neon } from '@neondatabase/serverless';
import { applyScenario, createDemoSnapshot } from '../lib/demo.js';
import type { ActionRecord, Scenario, Snapshot } from '../lib/types.js';

export function database() {
  if (!process.env.DATABASE_URL) throw new Error('数据库未配置');
  return neon(process.env.DATABASE_URL, { fetchOptions: { signal: AbortSignal.timeout(12000) } });
}

export async function readSnapshot(scenario: Scenario): Promise<Snapshot> {
  const sql = database();
  const [stores, products, batches, sales, incoming, orders, market] = await sql.transaction([
    sql.query('SELECT * FROM stores WHERE id = $1', ['demo-fruit-shop']),
    sql.query('SELECT * FROM products ORDER BY position'),
    sql.query('SELECT * FROM batches ORDER BY id'),
    sql.query('SELECT * FROM daily_sales ORDER BY sale_date, product_id'),
    sql.query('SELECT * FROM incoming_shipments ORDER BY id'),
    sql.query('SELECT * FROM confirmed_orders ORDER BY id'),
    sql.query('SELECT DISTINCT ON (product_id) product_id,reference_price FROM market_prices WHERE price_date <= (SELECT simulation_date FROM stores WHERE id=$1) ORDER BY product_id,price_date DESC', ['demo-fruit-shop']),
  ]);
  if (!stores[0] || products.length !== 3 || batches.length === 0) throw new Error('模拟数据尚未初始化');
  const s = stores[0];
  return applyScenario({
    store: { id: s.id, name: s.name, date: s.simulation_date, timezone: s.timezone, budget: Number(s.budget), capacity: s.capacity },
    products: products.map(p => ({ id: p.id, name: p.name, spec: p.spec, unit: p.unit, referencePrice: Number(market.find(m=>m.product_id===p.id)?.reference_price ?? p.reference_price), purchasePrice: Number(p.purchase_price), elasticity: Number(p.elasticity) })),
    batches: batches.map(b => ({ id: b.id, productId: b.product_id, arrivedOn: b.arrived_on, sellBy: b.sell_by, quantity: b.quantity, cost: Number(b.cost), quality: b.quality })),
    sales: sales.map(s => ({ productId: s.product_id, date: s.sale_date, quantity: s.quantity, price: Number(s.price), stockout: s.stockout })),
    incoming: incoming.map(i => ({ id: i.id, productId: i.product_id, date: i.arrival_date, quantity: i.quantity, cost: Number(i.cost) })),
    orders: orders.map(o => ({ id: o.id, productId: o.product_id, date: o.delivery_date, quantity: o.quantity, minimumQuality: o.minimum_quality })),
    scenario, source: 'neon', asOf: `${s.simulation_date}T09:00:00+08:00`,
  }, scenario);
}

export async function snapshotWithFallback(scenario: Scenario) {
  try { return { snapshot: await readSnapshot(scenario), degraded: false }; }
  catch { return { snapshot: applyScenario(createDemoSnapshot(), scenario), degraded: true }; }
}

export async function executionHistory(sessionId: string): Promise<ActionRecord[]> {
  const rows = await database().query('SELECT * FROM action_records WHERE session_id = $1 ORDER BY created_at DESC LIMIT 12', [sessionId]);
  return rows.map(row => ({ id: row.id, sessionId: row.session_id, scenario: row.scenario, plan: row.plan, actuals: row.actuals, createdAt: row.created_at }));
}
