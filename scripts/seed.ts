import { database } from '../src/server/db';
import { createDemoSnapshot } from '../src/lib/demo';

const sql = database();
const d = createDemoSnapshot();
const schema = `
  CREATE TABLE IF NOT EXISTS stores (id text PRIMARY KEY, name text NOT NULL, simulation_date text NOT NULL, timezone text NOT NULL, budget numeric NOT NULL, capacity integer NOT NULL);
  CREATE TABLE IF NOT EXISTS products (id text PRIMARY KEY, name text NOT NULL, spec text NOT NULL, unit text NOT NULL, reference_price numeric NOT NULL, purchase_price numeric NOT NULL, elasticity numeric NOT NULL, position integer NOT NULL);
  CREATE TABLE IF NOT EXISTS batches (id text PRIMARY KEY, product_id text REFERENCES products(id), arrived_on text NOT NULL, sell_by text NOT NULL, quantity integer NOT NULL, cost numeric NOT NULL, quality text NOT NULL);
  CREATE TABLE IF NOT EXISTS daily_sales (product_id text REFERENCES products(id), sale_date text NOT NULL, quantity integer NOT NULL, price numeric NOT NULL, stockout boolean NOT NULL, PRIMARY KEY(product_id,sale_date));
  CREATE TABLE IF NOT EXISTS market_prices (product_id text REFERENCES products(id), price_date text NOT NULL, reference_price numeric NOT NULL, PRIMARY KEY(product_id,price_date));
  CREATE TABLE IF NOT EXISTS incoming_shipments (id text PRIMARY KEY, product_id text REFERENCES products(id), arrival_date text NOT NULL, quantity integer NOT NULL, cost numeric NOT NULL);
  CREATE TABLE IF NOT EXISTS confirmed_orders (id text PRIMARY KEY, product_id text REFERENCES products(id), delivery_date text NOT NULL, quantity integer NOT NULL, minimum_quality text NOT NULL);
  CREATE TABLE IF NOT EXISTS action_records (id text PRIMARY KEY, session_id text NOT NULL, scenario text NOT NULL, plan jsonb NOT NULL, actuals jsonb, created_at timestamptz NOT NULL DEFAULT now());
  CREATE INDEX IF NOT EXISTS actions_session ON action_records(session_id,created_at DESC);
`;
await sql.transaction(schema.split(';').map(statement => statement.trim()).filter(Boolean).map(statement => sql.query(statement)));
await sql.query('INSERT INTO stores VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,simulation_date=EXCLUDED.simulation_date,budget=EXCLUDED.budget,capacity=EXCLUDED.capacity', [d.store.id,d.store.name,d.store.date,d.store.timezone,d.store.budget,d.store.capacity]);
await sql.transaction(d.products.map((p,i) => sql.query('INSERT INTO products VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(id) DO UPDATE SET reference_price=EXCLUDED.reference_price', [p.id,p.name,p.spec,p.unit,p.referencePrice,p.purchasePrice,p.elasticity,i])));
await sql.transaction([
  ...d.batches.map(b => sql.query('INSERT INTO batches VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(id) DO NOTHING', [b.id,b.productId,b.arrivedOn,b.sellBy,b.quantity,b.cost,b.quality])),
  ...d.sales.map(s => sql.query('INSERT INTO daily_sales VALUES ($1,$2,$3,$4,$5) ON CONFLICT(product_id,sale_date) DO NOTHING', [s.productId,s.date,s.quantity,s.price,s.stockout])),
  ...d.products.map(p => sql.query('INSERT INTO market_prices VALUES ($1,$2,$3) ON CONFLICT(product_id,price_date) DO NOTHING', [p.id,d.store.date,p.referencePrice])),
  ...d.incoming.map(i => sql.query('INSERT INTO incoming_shipments VALUES ($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING', [i.id,i.productId,i.date,i.quantity,i.cost])),
]);
const rows = await sql.query('SELECT (SELECT count(*) FROM products)::int AS products, (SELECT count(*) FROM batches)::int AS batches, (SELECT count(*) FROM daily_sales)::int AS sales');
console.log('Neon 模拟数据初始化完成', rows[0]);
