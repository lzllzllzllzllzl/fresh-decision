export type Quality = 'fresh' | 'good' | 'aging' | 'last-day';
export type Scenario = 'base' | 'market-drop' | 'new-order' | 'data-short' | 'tool-error';
export type Strategy = 'steady' | 'balanced' | 'clearance';
export type DemandLevel = 'low' | 'base' | 'high';

export interface Store {
  id: string;
  name: string;
  date: string;
  timezone: string;
  budget: number;
  capacity: number;
}
export interface Product {
  id: string;
  name: string;
  spec: string;
  unit: string;
  referencePrice: number;
  purchasePrice: number;
  elasticity: number;
}
export interface Batch {
  id: string;
  productId: string;
  arrivedOn: string;
  sellBy: string;
  quantity: number;
  cost: number;
  quality: Quality;
}
export interface Sale {
  productId: string;
  date: string;
  quantity: number;
  price: number;
  stockout: boolean;
}
export interface Shipment {
  id: string;
  productId: string;
  date: string;
  quantity: number;
  cost: number;
}
export interface Order {
  id: string;
  productId: string;
  date: string;
  quantity: number;
  minimumQuality: 'any' | 'fresh';
}
export interface Snapshot {
  store: Store;
  products: Product[];
  batches: Batch[];
  sales: Sale[];
  incoming: Shipment[];
  orders: Order[];
  scenario: Scenario;
  source: 'neon' | 'local-demo';
  asOf: string;
}
export interface PricingRow {
  batchId: string;
  productId: string;
  name: string;
  spec: string;
  ageDays: number;
  daysLeft: number;
  quantity: number;
  quality: Quality;
  currentPrice: number;
  suggestedPrice: number;
  estimatedSold: number;
  remaining: number;
  reason: string;
}
export interface RestockRow {
  productId: string;
  name: string;
  demandLow: number;
  demandBase: number;
  demandHigh: number;
  selectedDemand: number;
  safetyBuffer: number;
  usableCarryover: number;
  incoming: number;
  confirmedOrders: number;
  suggestedQuantity: number;
  desiredQuantity: number;
  unitCost: number;
  amount: number;
  reason: string;
  sampleDays: number;
}
export interface DailyPlan {
  id: string;
  scenario: Scenario;
  strategy: Strategy;
  demandLevel: DemandLevel;
  date: string;
  nextDate: string;
  pricing: PricingRow[];
  restock: RestockRow[];
  budget: number;
  purchaseAmount: number;
  estimatedTodayRevenue: number;
  estimatedTodayGrossProfit: number;
  expiryRemaining: number;
  warnings: string[];
  recommendation: string;
}
export interface ToolTrace {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  result: unknown;
  durationMs: number;
  ok: boolean;
}
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}
export interface ChatResult {
  content: string;
  traces: ToolTrace[];
  model: string;
  status: 'ok' | 'degraded';
}
export interface ActionRecord {
  id: string;
  sessionId: string;
  scenario: Scenario;
  plan: DailyPlan;
  actuals: { revenue?: number; waste?: number; note?: string } | null;
  createdAt: string;
}
