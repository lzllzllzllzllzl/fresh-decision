// 营业日自动滚动（“整体平移”，不是按当天重新生成）。
// Neon 里的 stores.simulation_date 是这套校准过的演示数据的“今天”。手动刷新只在
// 执行当天生效，过后营业日会停在旧日期，右上角与整页“今日/明日”口径随之过期。
// 这里在每次读快照前自愈：若库里营业日早于上海当天，就把种子表的日期列整体加上
// 相差天数，数量/价格/品质等全部原样保留。
//
// 为什么是平移而不是 createDemoSnapshot() 重新生成：需求模型带星期季节系数
// （周日最高、周一最低），且流水波动按序号相位生成；重新生成会让周一的数字相对
// 校准过的周日场景大幅变化（3063.08/588 会掉到约 2070/128）。整体平移时，日期与
// 星期同时偏移，“同星期历史样本集合”不变，因此定价、补货、销售额分毫不差，只是
// 日历翻到了真实今天。
//
// 只动种子表（batches / daily_sales / market_prices / incoming_shipments / stores）。
// 真实录入 daily_sales_actual、日汇总 sales_day_totals、经营记录 action_records、
// 已确认订单 confirmed_orders 一律不碰，保留在它们真实发生的日期。
import { offsetDate } from '../lib/demo.js';
import type { database } from './db.js';

type SqlClient = ReturnType<typeof database>;
type Row = Record<string, unknown>;

export const STORE_ID = 'demo-fruit-shop';
// 事务级咨询锁：同一时刻只允许一个滚动写事务，避免并发首请求交错改写。
const ROLL_LOCK_KEY = 20261221;

let restockColumnsReady: Promise<unknown> | undefined;

/**
 * 批次与在途表要区分“种子行”和“店主录入行”：加一列 source，默认 seed。
 * 只在首次调用时执行两次幂等 ALTER；失败时清掉缓存，下次重试。
 */
export async function ensureRestockColumns(sql: SqlClient) {
  if (!restockColumnsReady) {
    restockColumnsReady = sql.transaction([
      sql.query("ALTER TABLE batches ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'seed'"),
      sql.query("ALTER TABLE incoming_shipments ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'seed'"),
    ]).catch(error => { restockColumnsReady = undefined; throw error; });
  }
  await restockColumnsReady;
}

/** 上海时区的当前营业日，格式 YYYY-MM-DD。调用时实时计算，兼容跨午夜仍存活的实例。 */
export function shanghaiToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** 两个 YYYY-MM-DD 日期相差的整天数（to - from）。 */
export function dayDelta(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Math.round(ms / 86_400_000);
}

/**
 * 计算需要整体平移的天数。种子流水的约定是“最后一条恰好落在营业日的前一天”，
 * 因此用销量最大日期锚定到“今天的前一天”。这样即使两个请求并发、或对已平移过的
 * 数据重复执行，算出来的偏移也是 0，不会把日期再推一次（幂等）。
 * 没有流水时回退为营业日 -> 今天的差。
 */
export function rollOffset(rows: Row[], currentDate: string, today: string): number {
  const maxSale = rows.map(r => day(r.sale_date)).sort().at(-1);
  if (maxSale) return Math.max(0, dayDelta(maxSale, offsetDate(today, -1)));
  return Math.max(0, dayDelta(currentDate, today));
}

const mmdd = (date: string) => date.slice(5).replace('-', '');
const BATCH_PREFIX: Record<string, string> = { blueberry: 'BL', cherry: 'CH', tomato: 'TM' };
const prefixFor = (productId: string, legacyId: string) => BATCH_PREFIX[productId] ?? legacyId.split('-')[0] ?? 'XX';
const day = (value: unknown) => String(value).slice(0, 10);

export type TranslatedSeed = {
  delta: number;
  batches: { id: string; productId: string; arrivedOn: string; sellBy: string; quantity: number; cost: number; quality: string }[];
  sales: { productId: string; date: string; quantity: number; price: number; stockout: boolean }[];
  prices: { productId: string; date: string; referencePrice: number }[];
  incoming: { id: string; productId: string; date: string; quantity: number; cost: number }[];
};

/** 把读出的种子行整体平移 delta 天；保留全部数值，只改日期与日期后缀 ID。 */
export function translateSeedRows(rows: { batches: Row[]; sales: Row[]; prices: Row[]; incoming: Row[] }, delta: number): TranslatedSeed {
  const shift = (date: string) => offsetDate(date, delta);
  return {
    delta,
    batches: rows.batches.map(r => {
      const productId = String(r.product_id);
      const arrivedOn = shift(day(r.arrived_on));
      const sellBy = shift(day(r.sell_by));
      // ID 形如 BL-1217，后缀是到货日 MMDD；平移后按新到货日重算，避免 ID 与日期对不上。
      return {
        id: `${prefixFor(productId, String(r.id))}-${mmdd(arrivedOn)}`,
        productId,
        arrivedOn,
        sellBy,
        quantity: Number(r.quantity),
        cost: Number(r.cost),
        quality: String(r.quality),
      };
    }),
    sales: rows.sales.map(r => ({
      productId: String(r.product_id),
      date: shift(day(r.sale_date)),
      quantity: Number(r.quantity),
      price: Number(r.price),
      stockout: Boolean(r.stockout),
    })),
    prices: rows.prices.map(r => ({
      productId: String(r.product_id),
      date: shift(day(r.price_date)),
      referencePrice: Number(r.reference_price),
    })),
    incoming: rows.incoming.map(r => {
      const productId = String(r.product_id);
      const date = shift(day(r.arrival_date));
      // 在途单 ID 形如 IN-BL-1221，后缀是到货日 MMDD。
      return {
        id: `IN-${prefixFor(productId, String(r.id))}-${mmdd(date)}`,
        productId,
        date,
        quantity: Number(r.quantity),
        cost: Number(r.cost),
      };
    }),
  };
}

export type DayRollResult = { rolled: boolean; today: string; from?: string; delta?: number };

/**
 * 确保库里营业日不早于上海今天：旧了就把种子数据整体向前平移到今天；
 * 已经是今天或更晚则不动。店铺行不存在时不初始化，交给 readSnapshot 报“未初始化”并走本地兜底。
 */
export async function ensureCurrentDay(sql: SqlClient): Promise<DayRollResult> {
  const today = shanghaiToday();
  // 日常路径只做一条轻量日期查询：营业日已是今天就直接返回，不碰其余表。
  const storeRows = await sql.query('SELECT simulation_date FROM stores WHERE id = $1', [STORE_ID]);
  const current = storeRows[0]?.simulation_date == null ? null : day(storeRows[0].simulation_date);
  if (current === null) return { rolled: false, today };
  if (current >= today) return { rolled: false, today, from: current };

  // 确认过期后再读四张种子表；偏移以流水最新日期为锚，保证并发/重复执行幂等。
  // 批次和在途只取 source='seed' 的种子行：店主补录的批次与在途保留在真实日期，不跟着平移。
  const [batchRows, salesRows, priceRows, incomingRows] = await sql.transaction([
    sql.query("SELECT id, product_id, arrived_on, sell_by, quantity, cost, quality FROM batches WHERE source='seed' ORDER BY id"),
    sql.query('SELECT product_id, sale_date, quantity, price, stockout FROM daily_sales ORDER BY product_id, sale_date'),
    sql.query('SELECT product_id, price_date, reference_price FROM market_prices ORDER BY product_id, price_date'),
    sql.query("SELECT id, product_id, arrival_date, quantity, cost FROM incoming_shipments WHERE source='seed' ORDER BY id"),
  ]);
  const delta = rollOffset(salesRows as Row[], current, today);
  if (delta <= 0) {
    // 数据本身已对齐（常见于并发的另一个请求刚完成滚动），只确保营业日推进到今天。
    await sql.query('UPDATE stores SET simulation_date = $2 WHERE id = $1 AND simulation_date < $2', [STORE_ID, today]);
    return { rolled: false, today, from: current };
  }
  const seed = translateSeedRows({
    batches: batchRows as Row[],
    sales: salesRows as Row[],
    prices: priceRows as Row[],
    incoming: incomingRows as Row[],
  }, delta);

  // 单事务：加锁 → 清空会随日期平移的种子表 → 写回平移后的行 → 推进营业日。
  // 只删种子行；店主自己录入的补货在途与到货批次不能被跨天滚动清掉。
  const queries = [
    sql.query('SELECT pg_advisory_xact_lock($1)', [ROLL_LOCK_KEY]),
    sql.query("DELETE FROM incoming_shipments WHERE source='seed'"),
    sql.query('DELETE FROM market_prices'),
    sql.query('DELETE FROM daily_sales'),
    sql.query("DELETE FROM batches WHERE source='seed'"),
    sql.query('UPDATE stores SET simulation_date = $2 WHERE id = $1', [STORE_ID, today]),
    ...seed.batches.map(b => sql.query(
      'INSERT INTO batches (id, product_id, arrived_on, sell_by, quantity, cost, quality) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [b.id, b.productId, b.arrivedOn, b.sellBy, b.quantity, b.cost, b.quality],
    )),
    ...seed.sales.map(s => sql.query(
      'INSERT INTO daily_sales (product_id, sale_date, quantity, price, stockout) VALUES ($1,$2,$3,$4,$5)',
      [s.productId, s.date, s.quantity, s.price, s.stockout],
    )),
    ...seed.prices.map(p => sql.query(
      'INSERT INTO market_prices (product_id, price_date, reference_price) VALUES ($1,$2,$3)',
      [p.productId, p.date, p.referencePrice],
    )),
    ...seed.incoming.map(i => sql.query(
      'INSERT INTO incoming_shipments (id, product_id, arrival_date, quantity, cost) VALUES ($1,$2,$3,$4,$5)',
      [i.id, i.productId, i.date, i.quantity, i.cost],
    )),
  ];
  await sql.transaction(queries);
  return { rolled: true, today, from: current, delta };
}
