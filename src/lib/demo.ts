import type { Product, Snapshot } from './types.js';

export const DEMO_DATE = '2026-12-06';
export function offsetDate(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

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
      { id: 'BL-1203', productId: 'blueberry', arrivedOn: '2026-12-03', sellBy: '2026-12-06', quantity: 26, cost: 13, quality: 'last-day' },
      { id: 'BL-1206', productId: 'blueberry', arrivedOn: '2026-12-06', sellBy: '2026-12-10', quantity: 44, cost: 12.5, quality: 'fresh' },
      { id: 'CH-1204', productId: 'cherry', arrivedOn: '2026-12-04', sellBy: '2026-12-07', quantity: 18, cost: 33, quality: 'aging' },
      { id: 'CH-1206', productId: 'cherry', arrivedOn: '2026-12-06', sellBy: '2026-12-12', quantity: 22, cost: 32, quality: 'fresh' },
      { id: 'TM-1204', productId: 'tomato', arrivedOn: '2026-12-04', sellBy: '2026-12-07', quantity: 38, cost: 7.8, quality: 'good' },
      { id: 'TM-1206', productId: 'tomato', arrivedOn: '2026-12-06', sellBy: '2026-12-11', quantity: 54, cost: 7.5, quality: 'fresh' },
    ],
    sales,
    incoming: [
      { id: 'IN-BL-1207', productId: 'blueberry', date: '2026-12-07', quantity: 12, cost: 12.5 },
      { id: 'IN-TM-1207', productId: 'tomato', date: '2026-12-07', quantity: 20, cost: 7.5 },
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
    data.orders.push({ id: 'ORDER-GROUP-1207', productId: 'blueberry', date: '2026-12-07', quantity: 35, minimumQuality: 'fresh' });
  }
  if (scenario === 'data-short') {
    data.sales = data.sales.filter(sale => sale.productId !== 'blueberry' || sale.date >= '2026-12-03');
  }
  return data;
}
