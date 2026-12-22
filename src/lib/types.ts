import type { WriteProposal } from './writeTypes.js';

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
  source?: 'seed' | 'actual';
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
  dayTotals?: { date: string; amount: number }[];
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
  /** 明日缓冲比例；旧记录没有这个字段，按 strategy 推断（优先去库存 0%，其余 8%）。 */
  bufferPct?: number;
  /** 采用时依据的数据版本：快照的批次、流水和订单指纹。 */
  dataVersion?: string;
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
/** AI 或店主可以设定的三个杠杆：让价力度、明日缓冲、明日需求情景。数字永远由 computePlan 计算。 */
export interface PlanLevers {
  pricing: Strategy;
  bufferPct: number;
  demandLevel: DemandLevel;
}
/** 一种杠杆组合算出来的结果，用来给 AI 和店主做比较。 */
export interface PlanCandidate {
  id: string;
  levers: PlanLevers;
  estimatedTodayRevenue: number;
  estimatedTodayGrossProfit: number;
  expiryRemaining: number;
  purchaseAmount: number;
  restockBoxes: number;
  /** 明日需求偏高时的缺口盒数：需求高值减去（适销余货 + 在途 + 建议采购）。 */
  shortageRisk: number;
  /** 明日按基准需求卖完后还剩的盒数。 */
  leftover: number;
}
/** AI 在候选里做出的选择和解释。 */
export interface AiDecision {
  levers: PlanLevers;
  choiceId: string | null;
  confidence: 'high' | 'medium' | 'low';
  headline: string;
  reason: string;
  watch: string;
  actions: string[];
  rejected: { choiceId: string; why: string }[];
  warnings: string[];
}
export interface DecisionResult {
  source: 'deepseek' | 'rules';
  model: string;
  decision: AiDecision;
  elapsedMs: number;
  trace: ToolTrace;
}
export interface ChatResult {
  content: string;
  traces: ToolTrace[];
  model: string;
  status: 'ok' | 'degraded';
  proposals?: WriteProposal[];
  decision?: DecisionResult;
}
export interface ActionRecord {
  id: string;
  sessionId: string;
  scenario: Scenario;
  plan: DailyPlan;
  /** 采用时依据的 AI 决策；店主手动调整后采用则为空。 */
  aiDecision?: AiDecision | null;
  /** 采用时保存的统一行动单（试销、投放、获客、补货）；旧记录没有这个字段。 */
  actions?: import('./actions.js').ActionPlan | null;
  actuals: {
    revenue?: number;
    waste?: number;
    /** 实际做了什么、和方案哪里不同（执行偏差）。 */
    actions?: string;
    /** 外部因素：天气、活动、施工等。 */
    external?: string;
    /** 旧记录只有一段备注，兼容显示。 */
    note?: string;
  } | null;
  createdAt: string;
}
