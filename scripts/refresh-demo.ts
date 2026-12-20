// 把演示数据整体平移到当天：只重写日期相关的四张表，历史经营记录和销售录入不动。
import { database } from '../src/server/db';
import { createDemoSnapshot } from '../src/lib/demo';

const sql = database();
const d = createDemoSnapshot();

await sql.query('DELETE FROM incoming_shipments');
await sql.query('DELETE FROM market_prices');
await sql.query('DELETE FROM daily_sales');
await sql.query('DELETE FROM batches');

await sql.query(
  'INSERT INTO stores VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,simulation_date=EXCLUDED.simulation_date,budget=EXCLUDED.budget,capacity=EXCLUDED.capacity',
  [d.store.id, d.store.name, d.store.date, d.store.timezone, d.store.budget, d.store.capacity],
);
await sql.transaction(d.products.map((p, i) => sql.query(
  'INSERT INTO products VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET reference_price=EXCLUDED.reference_price',
  [p.id, p.name, p.spec, p.unit, p.referencePrice, p.purchasePrice, p.elasticity, i],
)));
await sql.transaction([
  ...d.batches.map(b => sql.query(
    'INSERT INTO batches VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING',
    [b.id, b.productId, b.arrivedOn, b.sellBy, b.quantity, b.cost, b.quality],
  )),
  ...d.sales.map(s => sql.query(
    'INSERT INTO daily_sales VALUES ($1,$2,$3,$4,$5) ON CONFLICT(product_id,sale_date) DO NOTHING',
    [s.productId, s.date, s.quantity, s.price, s.stockout],
  )),
  ...d.products.map(p => sql.query(
    'INSERT INTO market_prices VALUES ($1,$2,$3) ON CONFLICT(product_id,price_date) DO NOTHING',
    [p.id, d.store.date, p.referencePrice],
  )),
  ...d.incoming.map(i => sql.query(
    'INSERT INTO incoming_shipments VALUES ($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
    [i.id, i.productId, i.date, i.quantity, i.cost],
  )),
]);

const rows = await sql.query(`
  SELECT
    (SELECT simulation_date FROM stores WHERE id = $1) AS store_date,
    (SELECT count(*)::int FROM products) AS products,
    (SELECT count(*)::int FROM batches) AS batches,
    (SELECT count(*)::int FROM daily_sales) AS sales,
    (SELECT count(*)::int FROM market_prices) AS prices,
    (SELECT count(*)::int FROM incoming_shipments) AS incoming
`, [d.store.id]);
const batches = await sql.query('SELECT id, arrived_on, sell_by FROM batches ORDER BY id');
console.log(JSON.stringify({ summary: rows[0], batches }, null, 2));
