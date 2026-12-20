import type { Product, Snapshot } from './types.js';

/** 营业日：默认取上海时区的当天，种子脚本会把它写进 Neon。 */
export const DEMO_DATE = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date());
export function offsetDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
const mmdd = (date: string) => date.slice(5).replace('-', '');
const batchId = (prefix: string, date: string) => `${prefix}-${mmdd(date)}`;

export const products: Product[] = [
  { id: 'blueberry', name: '蓝莓', spec: '125g / 盒', unit: '盒', referencePrice: 19.9, purchasePrice: 12.5, elasticity: 0.85 },
  { id: 'cherry', name: '车厘子', spec: '500g / 盒', unit: '盒', referencePrice: 49.9, purchasePrice: 32, elasticity: 0.65 },
  { id: 'tomato', name: '小番茄', spec: '500g / 盒', unit: '盒', referencePrice: 12.9, purchasePrice: 7.5, elasticity: 0.9 },
];

export function createDemoSnapshot(): Snapshot {
  const base = { blueberry: 39, cherry: 24, tomato: 52 };
  const weekday = [1.25, 0.86, 0.88, 0.92, 0.98, 1.12, 1.3];
  const sales = products.flatMap((product, productIndex) =>
    Array.from({ length: 42 }, (_, index) => {
      const date = offsetDate(DEMO_DATE, index - 42);
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      const fluctuation = ((index * 7 + productIndex * 3) % 13) - 6;
      const quantity = Math.max(1, Math.round(base[product.id as keyof typeof base] * weekday[day] + fluctuation));
      return {
        productId: product.id,
        date,
        quantity,
        price: product.referencePrice,
        stockout: index === 19 && product.id === 'blueberry',
      };
    }),
  );
  return {
    store: { id: 'demo-fruit-shop', name: '青禾水果店', date: DEMO_DATE, timezone: 'Asia/Shanghai', budget: 2000, capacity: 240 },
    products: structuredClone(products),
    batches: [
      { id: batchId('BL', offsetDate(DEMO_DATE, -3)), productId: 'blueberry', arrivedOn: offsetDate(DEMO_DATE, -3), sellBy: DEMO_DATE, quantity: 26, cost: 13, quality: 'last-day' },
      { id: batchId('BL', DEMO_DATE), productId: 'blueberry', arrivedOn: DEMO_DATE, sellBy: offsetDate(DEMO_DATE, 4), quantity: 44, cost: 12.5, quality: 'fresh' },
      { id: batchId('CH', offsetDate(DEMO_DATE, -2)), productId: 'cherry', arrivedOn: offsetDate(DEMO_DATE, -2), sellBy: offsetDate(DEMO_DATE, 1), quantity: 18, cost: 33, quality: 'aging' },
      { id: batchId('CH', DEMO_DATE), productId: 'cherry', arrivedOn: DEMO_DATE, sellBy: offsetDate(DEMO_DATE, 6), quantity: 22, cost: 32, quality: 'fresh' },
      { id: batchId('TM', offsetDate(DEMO_DATE, -2)), productId: 'tomato', arrivedOn: offsetDate(DEMO_DATE, -2), sellBy: offsetDate(DEMO_DATE, 1), quantity: 38, cost: 7.8, quality: 'good' },
      { id: batchId('TM', DEMO_DATE), productId: 'tomato', arrivedOn: DEMO_DATE, sellBy: offsetDate(DEMO_DATE, 5), quantity: 54, cost: 7.5, quality: 'fresh' },
    ],
    sales,
    incoming: [
      { id: batchId('IN-BL', offsetDate(DEMO_DATE, 1)), productId: 'blueberry', date: offsetDate(DEMO_DATE, 1), quantity: 12, cost: 12.5 },
      { id: batchId('IN-TM', offsetDate(DEMO_DATE, 1)), productId: 'tomato', date: offsetDate(DEMO_DATE, 1), quantity: 20, cost: 7.5 },
    ],
    orders: [],
    scenario: 'base',
    source: 'local-demo',
    asOf: `${DEMO_DATE}T09:00:00+08:00`,
  };
}

export function applyScenario(snapshot: Snapshot, scenario: Snapshot['scenario']): Snapshot {
  const data = structuredClone(snapshot);
  data.scenario = scenario;
  if (scenario === 'market-drop') {
    data.products = data.products.map(product =>
      product.id === 'blueberry' ? { ...product, referencePrice: 15.9 } : product,
    );
  }
  if (scenario === 'new-order') {
    const nextDate = offsetDate(data.store.date, 1);
    data.orders.push({ id: `ORDER-GROUP-${mmdd(nextDate)}`, productId: 'blueberry', date: nextDate, quantity: 35, minimumQuality: 'fresh' });
  }
  if (scenario === 'data-short') {
    const cutoff = offsetDate(data.store.date, -3);
    data.sales = data.sales.filter(sale => sale.productId !== 'blueberry' || sale.date >= cutoff);
  }
  return data;
}
