// 手动把营业日整体平移到当天（与线上“访问时自动滚动”共用 src/server/rollDay.ts）。
// 只平移日期、保留数量与校准过的经营数字；真实录入和经营记录不动。
import { database } from '../src/server/db';
import { ensureCurrentDay, shanghaiToday } from '../src/server/rollDay';

const sql = database();
const result = await ensureCurrentDay(sql);
console.log('roll result:', JSON.stringify(result));

const rows = await sql.query(`
  SELECT
    (SELECT simulation_date FROM stores WHERE id = $1) AS store_date,
    (SELECT count(*)::int FROM products) AS products,
    (SELECT count(*)::int FROM batches) AS batches,
    (SELECT count(*)::int FROM daily_sales) AS sales,
    (SELECT count(*)::int FROM market_prices) AS prices,
    (SELECT count(*)::int FROM incoming_shipments) AS incoming
`, ['demo-fruit-shop']);
const batches = await sql.query('SELECT id, arrived_on, sell_by FROM batches ORDER BY id');
console.log(JSON.stringify({ today: shanghaiToday(), summary: rows[0], batches }, null, 2));
