import { fruitCatalog } from './fruitCatalog.js';
import type { Snapshot } from './types.js';

/** 全链路六个节点：选品 → 投放 → 获客 → 客服 → 交易 → 库存。 */
export type ChainStage = 'selection' | 'promotion' | 'acquisition' | 'service' | 'transaction' | 'inventory';
export type LossRisk = 'low' | 'medium' | 'high';
export type PromotionObjective = 'traffic' | 'revenue' | 'clearance';
/** 四个内置客群；店主在数据底表新增的客群 id 是任意短横线字符串。 */
export type CustomerSegmentId = 'new' | 'returning' | 'group' | 'family';

export interface CatalogCandidate {
  id: string;
  name: string;
  category: string;
  /** 包装规格，例如“4 个 / 袋”，只用于展示。 */
  spec: string;
  /** 销售单位：试销量、售价和采购价都以它计。 */
  unit: string;
  /** 采购单位；不配置时与销售单位相同，不做换算。 */
  purchaseUnit?: string | null;
  /** 换算依据：一个采购单位含多少销售单位。采购单位与销售单位不同时必须有，没有就不自行推算。 */
  unitsPerPurchaseUnit?: number | null;
  referencePrice: number;
  purchasePrice: number;
  elasticity: number;
  shelfLifeDays: number;
  lossRisk: LossRisk;
  /** 最小起订量，按采购单位计。 */
  minOrder: number;
  supplier: string;
  active: boolean;
}

export type CandidateUnits = { salesUnit: string; purchaseUnit: string; unitsPerPurchaseUnit: number; conversionKnown: boolean };

/** 销售单位、采购单位和包装规格分开看：没有采购单位就不换算；配置了却没有换算依据时明确标为未知。 */
export function candidateUnits(candidate: Pick<CatalogCandidate, 'unit' | 'purchaseUnit' | 'unitsPerPurchaseUnit'>): CandidateUnits {
  const salesUnit = candidate.unit?.trim() || '件';
  const purchaseUnit = candidate.purchaseUnit?.trim();
  if (!purchaseUnit || purchaseUnit === salesUnit) return { salesUnit, purchaseUnit: salesUnit, unitsPerPurchaseUnit: 1, conversionKnown: true };
  const factor = typeof candidate.unitsPerPurchaseUnit === 'number' && Number.isFinite(candidate.unitsPerPurchaseUnit) && candidate.unitsPerPurchaseUnit > 0
    ? candidate.unitsPerPurchaseUnit : null;
  return { salesUnit, purchaseUnit, unitsPerPurchaseUnit: factor ?? 0, conversionKnown: factor !== null };
}

export interface PromotionChannel {
  id: string;
  name: string;
  unit: string;
  unitCost: number;
  reachPerUnit: number;
  conversionRate: number;
  minBudget: number;
  note: string;
}

export interface CustomerSegment {
  id: string;
  name: string;
  size: number;
  avgTicket: number;
  recencyDays: number | null;
  preferredProducts: string[];
  note: string;
}

export interface ServicePolicy {
  id: string;
  category: string;
  keywords: string[];
  question: string;
  answer: string;
  compensationCap: string | null;
  escalate: boolean;
}

export interface ChainConfig {
  catalogCandidates: CatalogCandidate[];
  promotionChannels: PromotionChannel[];
  customerSegments: CustomerSegment[];
  servicePolicies: ServicePolicy[];
}

export interface SelectionRow {
  id: string;
  name: string;
  category: string;
  spec: string;
  margin: number;
  marginRatio: number;
  categoryTrend: number | null;
  shelfLifeDays: number;
  lossRisk: LossRisk;
  suggestedTrial: number;
  estimatedDailyMargin: number;
  score: number;
  reason: string;
  trial: boolean;
  /** 销售单位，试销量以它计。 */
  unit: string;
  purchaseUnit: string;
  unitsPerPurchaseUnit: number;
  /** 采购单位与销售单位不同且没有换算依据时为 false，此时不校验起订量。 */
  conversionKnown: boolean;
  /** 最小起订量（按采购单位）。 */
  minOrder: number;
  /** 最小起订量折成销售单位；没有换算依据时为 0。 */
  minOrderUnits: number;
  trialCost: number;
  meetsMinOrder: boolean;
}

export interface SelectionPlan {
  budget: number;
  rows: SelectionRow[];
  totalTrialCost: number;
  warnings: string[];
  recommendation: string;
}

/** 六节点摘要用的选品一句话：每个候选带自己的销售单位，和选品卡里的试销列一致。 */
export function summarizeSelection(rows: SelectionRow[], limit = 3): string {
  return rows.slice(0, limit).map(row => `${row.name} ${row.suggestedTrial} ${row.unit}`).join('、');
}

export interface PromotionRow {
  channelId: string;
  name: string;
  spend: number;
  reach: number;
  orders: number;
  revenue: number;
  grossProfit: number;
  roi: number;
}

export interface PromotionPlan {
  budget: number;
  objective: PromotionObjective;
  rows: PromotionRow[];
  totalReach: number;
  totalOrders: number;
  totalRevenue: number;
  totalGrossProfit: number;
  blendedRoi: number;
  warnings: string[];
  recommendation: string;
}

export interface AcquisitionAction {
  segmentId: string;
  segmentName: string;
  action: string;
  channel: string;
  cost: number;
  estimatedReach: number;
  estimatedConversions: number;
  estimatedRevenue: number;
  reason: string;
}

export interface AcquisitionPlan {
  peakDays: { day: string; index: number; average: number }[];
  /** 销量合计的单位：在售商品单位一致时用该单位，否则用“件”。 */
  quantityUnit: string;
  peakHours: string[];
  segments: CustomerSegment[];
  actions: AcquisitionAction[];
  warnings: string[];
  recommendation: string;
}

export interface ServiceAnswer {
  question: string;
  category: string;
  matched: ServicePolicy[];
  answer: string;
  escalate: boolean;
  warnings: string[];
}

const money = (value: number) => Math.round(value * 100) / 100;
const average = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const candidateMeta: Record<string, { shelfLifeDays: number; lossRisk: LossRisk; minOrder: number; supplier: string }> = {
  mango: { shelfLifeDays: 5, lossRisk: 'medium', minOrder: 6, supplier: '海南芒果合作社' },
  banana: { shelfLifeDays: 4, lossRisk: 'medium', minOrder: 10, supplier: '广西香蕉基地' },
  apple: { shelfLifeDays: 14, lossRisk: 'low', minOrder: 8, supplier: '陕西洛川果园' },
  grape: { shelfLifeDays: 6, lossRisk: 'medium', minOrder: 6, supplier: '云南阳光玫瑰园' },
  orange: { shelfLifeDays: 12, lossRisk: 'low', minOrder: 8, supplier: '赣南脐橙合作社' },
  pear: { shelfLifeDays: 10, lossRisk: 'low', minOrder: 8, supplier: '山东秋月梨园' },
  kiwi: { shelfLifeDays: 10, lossRisk: 'medium', minOrder: 6, supplier: '周至猕猴桃基地' },
  strawberry: { shelfLifeDays: 3, lossRisk: 'high', minOrder: 6, supplier: '本地草莓园' },
  dragonfruit: { shelfLifeDays: 7, lossRisk: 'medium', minOrder: 6, supplier: '广西火龙果基地' },
  lemon: { shelfLifeDays: 14, lossRisk: 'low', minOrder: 8, supplier: '安岳柠檬合作社' },
  pineapple: { shelfLifeDays: 6, lossRisk: 'medium', minOrder: 6, supplier: '海南凤梨基地' },
  watermelon: { shelfLifeDays: 5, lossRisk: 'medium', minOrder: 4, supplier: '本地麒麟瓜园' },
};

const promotionChannels: PromotionChannel[] = [
  { id: 'group-buy', name: '社区团购', unit: '场', unitCost: 80, reachPerUnit: 120, conversionRate: 0.08, minBudget: 80, note: '适合临期批次和整箱走量' },
  { id: 'moments', name: '朋友圈本地推广', unit: '千次曝光', unitCost: 30, reachPerUnit: 1000, conversionRate: 0.012, minBudget: 90, note: '覆盖周边 3 公里' },
  { id: 'tasting', name: '店内试吃', unit: '场', unitCost: 120, reachPerUnit: 60, conversionRate: 0.18, minBudget: 120, note: '适合新品和高毛利品类' },
  { id: 'sms', name: '会员短信召回', unit: '百条', unitCost: 5, reachPerUnit: 100, conversionRate: 0.04, minBudget: 20, note: '适合 30 天未复购会员' },
];

const customerSegments: CustomerSegment[] = [
  { id: 'new', name: '周边新客', size: 800, avgTicket: 35, recencyDays: null, preferredProducts: ['小番茄', '蓝莓'], note: '首单低门槛' },
  { id: 'returning', name: '30 天未复购', size: 85, avgTicket: 58, recencyDays: 30, preferredProducts: ['车厘子', '蓝莓'], note: '召回成本低于拉新' },
  { id: 'group', name: '团购客户', size: 6, avgTicket: 420, recencyDays: 7, preferredProducts: ['车厘子', '蓝莓'], note: '整箱走量' },
  { id: 'family', name: '周末家庭客', size: 210, avgTicket: 88, recencyDays: 7, preferredProducts: ['苹果', '脐橙', '麒麟西瓜'], note: '周末试吃转化高' },
];

const servicePolicies: ServicePolicy[] = [
  { id: 'bad-fruit', category: '坏果赔付', keywords: ['坏', '烂', '赔付', '坏果', '质量问题', '不新鲜'], question: '水果坏了怎么赔？', answer: '拍照并在 24 小时内联系门店，按坏果比例赔付；单笔赔付不超过订单实付金额。', compensationCap: '不超过订单实付金额', escalate: false },
  { id: 'return', category: '退换货', keywords: ['退', '换', '退货', '换货', '不满意'], question: '不想要了能退吗？', answer: '未拆封 7 天内可退；生鲜拆封后不支持无理由退货，坏果按赔付处理。', compensationCap: null, escalate: false },
  { id: 'storage', category: '储存', keywords: ['保存', '储存', '冷藏', '放冰箱', '能放多久'], question: '买回去怎么保存？', answer: '蓝莓、车厘子 0–4°C 冷藏；小番茄常温避光；香蕉、芒果常温后熟。', compensationCap: null, escalate: false },
  { id: 'delivery', category: '配送', keywords: ['配送', '送货', '快递', '多久到', '运费'], question: '怎么配送？', answer: '3 公里内满 58 元免配送费，当日达；团购提前一天下单。', compensationCap: null, escalate: false },
  { id: 'group-buy', category: '团购', keywords: ['团购', '批发', '大量', '公司', '单位'], question: '公司团购怎么买？', answer: '团购提前一天下单，按批发价，最小起订量 10 盒；临期批次可做专项团购。', compensationCap: null, escalate: false },
  { id: 'member', category: '会员', keywords: ['会员', '积分', '优惠', '抵扣'], question: '积分怎么用？', answer: '1 元 1 积分，100 积分抵 5 元；积分不兑现。', compensationCap: null, escalate: false },
  { id: 'complaint', category: '投诉升级', keywords: ['投诉', '食品安全', '吃坏', '肚子', '腹泻', '医院', '过敏', '不适'], question: '吃出问题怎么办？', answer: '涉及食品安全或人身不适，请立即停止食用并联系店主；门店会先行处理并保留凭证。', compensationCap: '按实际损失协商', escalate: true },
];

export function staticChainConfig(): ChainConfig {
  return {
    catalogCandidates: fruitCatalog.filter(fruit => !fruit.active).map(fruit => ({
      id: fruit.id,
      name: fruit.name,
      category: fruit.category,
      spec: fruit.spec,
      unit: fruit.unit,
      referencePrice: fruit.referencePrice,
      purchasePrice: fruit.purchasePrice,
      elasticity: fruit.elasticity,
      ...(candidateMeta[fruit.id] ?? { shelfLifeDays: 7, lossRisk: 'medium' as LossRisk, minOrder: 6, supplier: '本地供应商' }),
      active: false,
    })),
    promotionChannels: promotionChannels.map(channel => ({ ...channel })),
    customerSegments: customerSegments.map(segment => ({ ...segment, preferredProducts: [...segment.preferredProducts] })),
    servicePolicies: servicePolicies.map(policy => ({ ...policy, keywords: [...policy.keywords] })),
  };
}

const categoryProduct: Record<string, string> = { 浆果: 'blueberry', 核果: 'cherry', 茄果: 'tomato' };

function categoryTrend(snapshot: Snapshot, category: string): number | null {
  const productId = categoryProduct[category];
  if (!productId) return null;
  const sales = snapshot.sales
    .filter(sale => sale.productId === productId && !sale.stockout && sale.date < snapshot.store.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sales.length < 14) return null;
  const last7 = average(sales.slice(-7).map(sale => sale.quantity));
  const previous7 = average(sales.slice(-14, -7).map(sale => sale.quantity));
  return previous7 ? Math.round((last7 / previous7) * 100) / 100 : 1;
}

const shelfFactor = (days: number) => days >= 10 ? 1 : days >= 5 ? 0.9 : 0.75;
const lossFactor = (risk: LossRisk) => risk === 'low' ? 1 : risk === 'medium' ? 0.9 : 0.7;
const lossLabel: Record<LossRisk, string> = { low: '低', medium: '中', high: '高' };
/** 试销量的上下限（按销售单位计）。 */
const MIN_TRIAL = 3;
const MAX_TRIAL = 12;

export function recommendAssortment(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: { budget?: number; category?: string; limit?: number } = {}): SelectionPlan {
  const budget = Math.max(0, Math.min(100000, options.budget ?? 300));
  const limit = Math.max(1, Math.min(12, options.limit ?? 4));
  const sorted = config.catalogCandidates
    .filter(candidate => candidate.active === false)
    .filter(candidate => !options.category || candidate.category === options.category)
    .map(candidate => {
      const margin = money(candidate.referencePrice - candidate.purchasePrice);
      const marginRatio = candidate.referencePrice ? margin / candidate.referencePrice : 0;
      const trend = categoryTrend(snapshot, candidate.category);
      const score = Math.round(marginRatio * (trend ?? 1) * shelfFactor(candidate.shelfLifeDays) * lossFactor(candidate.lossRisk) * 100) / 100;
      return {
        id: candidate.id, name: candidate.name, category: candidate.category, spec: candidate.spec,
        margin, marginRatio: Math.round(marginRatio * 100) / 100, categoryTrend: trend,
        shelfLifeDays: candidate.shelfLifeDays, lossRisk: candidate.lossRisk,
        suggestedTrial: 0, estimatedDailyMargin: 0, score, reason: '', trial: true,
      } as SelectionRow;
    })
    .sort((a, b) => b.score - a.score);

  // 每个品类先取一个，避免四张候选全是同一类；不足时再补齐。
  const picked: SelectionRow[] = [];
  const seenCategories = new Set<string>();
  for (const row of sorted) {
    if (seenCategories.has(row.category)) continue;
    seenCategories.add(row.category);
    picked.push(row);
    if (picked.length >= limit) break;
  }
  if (picked.length < limit) {
    for (const row of sorted) {
      if (picked.includes(row)) continue;
      picked.push(row);
      if (picked.length >= limit) break;
    }
  }
  const rows = picked;

  const perRow = rows.length ? budget / rows.length : 0;
  const priceOf = (row: SelectionRow) => config.catalogCandidates.find(item => item.id === row.id)?.purchasePrice ?? 0;
  for (const row of rows) {
    const candidate = config.catalogCandidates.find(item => item.id === row.id)!;
    const units = candidateUnits(candidate);
    row.unit = units.salesUnit;
    row.purchaseUnit = units.purchaseUnit;
    row.unitsPerPurchaseUnit = units.unitsPerPurchaseUnit;
    row.conversionKnown = units.conversionKnown;
    row.minOrder = candidate.minOrder;
    row.suggestedTrial = Math.max(MIN_TRIAL, Math.min(MAX_TRIAL, Math.floor(perRow / Math.max(1, candidate.purchasePrice))));
    row.estimatedDailyMargin = money(row.margin * (row.categoryTrend && row.categoryTrend > 1 ? 8 : 5));
    row.reason = row.categoryTrend === null
      ? `${row.category}暂无同品类销售数据，建议小批量试销；货架期 ${row.shelfLifeDays} 天，损耗风险${lossLabel[row.lossRisk]}。`
      : `${row.category}近 7 天销量是前 7 天的 ${row.categoryTrend} 倍；毛利 ${Math.round(row.marginRatio * 100)}%，货架期 ${row.shelfLifeDays} 天。`;
  }

  // 最小起订量按采购单位配置，折成销售单位；没有换算依据时不校验起订量，并在提示里说明。
  for (const row of rows) {
    row.minOrderUnits = row.conversionKnown ? Math.ceil(Math.max(1, row.minOrder) * row.unitsPerPurchaseUnit) : 0;
    // 低于起订量的抬到起订量；超过试销上限的不硬抬，如实标注。
    if (row.minOrderUnits > row.suggestedTrial && row.minOrderUnits <= MAX_TRIAL) row.suggestedTrial = row.minOrderUnits;
    row.meetsMinOrder = row.minOrderUnits <= row.suggestedTrial;
    row.trialCost = money(row.suggestedTrial * priceOf(row));
  }

  // 抬到起订量后可能超出预算：从评分最低的候选起减少，至少保留一个。
  const kept = [...rows];
  const dropped: SelectionRow[] = [];
  const costOf = (list: SelectionRow[]) => money(list.reduce((sum, row) => sum + row.trialCost, 0));
  while (kept.length > 1 && costOf(kept) > budget + 0.001) dropped.unshift(kept.pop()!);
  const totalTrialCost = costOf(kept);
  const overBudget = totalTrialCost > budget + 0.001;

  const names = (list: SelectionRow[]) => list.map(row => row.name).join('、');
  const warnings = ['候选品类没有本店销售历史，试销量和日毛利都是估算。', '同品类趋势来自现有 3 个在售品类，不能直接当作新品类的销量。'];
  const unknown = kept.filter(row => !row.conversionKnown);
  if (unknown.length) warnings.push(`${names(unknown)}配置了采购单位但没有换算依据，试销量按销售单位估算，未校验起订量。`);
  const short = kept.filter(row => row.conversionKnown && !row.meetsMinOrder);
  if (short.length) warnings.push(`${names(short)}的试销量低于最小起订量（${short.map(row => `${row.name}至少 ${row.minOrderUnits} ${row.unit}`).join('，')}），需要合并起订或提高预算。`);
  if (dropped.length) warnings.push(`预算 ¥${budget} 覆盖不了全部候选的最小起订量，已去掉 ${names(dropped)}。`);
  if (overBudget) warnings.push(`试销成本 ¥${totalTrialCost} 超出预算 ¥${budget}，需要提高预算后再试销。`);

  const top = kept.slice(0, 3).map(row => `${row.name} ${row.suggestedTrial} ${row.unit}`).join('、');
  return {
    budget, rows: kept, totalTrialCost, warnings,
    recommendation: !kept.length ? '当前没有可试销的候选品类。'
      : overBudget ? `预算 ¥${budget} 不够覆盖最小起订量（需要 ¥${totalTrialCost}），建议提高预算后再试销。`
        : `先试销 ${top}；两周后按动销和损耗决定是否转常规品类。`,
  };
}

const objectiveMix: Record<PromotionObjective, Record<string, number>> = {
  traffic: { 'group-buy': 0.3, moments: 0.4, tasting: 0.2, sms: 0.1 },
  revenue: { 'group-buy': 0.4, moments: 0.25, tasting: 0.2, sms: 0.15 },
  clearance: { 'group-buy': 0.5, moments: 0.2, tasting: 0.15, sms: 0.15 },
};

export function planPromotion(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: { budget?: number; objective?: PromotionObjective } = {}): PromotionPlan {
  const budget = Math.max(0, Math.min(100000, options.budget ?? 300));
  const objective = options.objective ?? 'revenue';
  const avgTicket = average(snapshot.products.map(product => product.referencePrice));
  const avgMargin = average(snapshot.products.map(product => product.referencePrice - product.purchasePrice));
  const mix = objectiveMix[objective];
  const candidates: { row: PromotionRow; share: number }[] = [];

  for (const channel of config.promotionChannels) {
    const share = mix[channel.id] ?? 0;
    if (!share) continue;
    let spend = money(budget * share);
    if (spend < channel.minBudget) {
      if (budget < channel.minBudget) continue;
      spend = channel.minBudget;
    }
    const units = Math.max(1, Math.floor(spend / channel.unitCost));
    spend = money(units * channel.unitCost);
    const reach = units * channel.reachPerUnit;
    const orders = Math.round(reach * channel.conversionRate);
    const revenue = money(orders * avgTicket);
    const grossProfit = money(orders * avgMargin);
    candidates.push({
      share,
      row: { channelId: channel.id, name: channel.name, spend, reach, orders, revenue, grossProfit, roi: spend ? Math.round(((grossProfit - spend) / spend) * 100) / 100 : 0 },
    });
  }

  // 按目标占比从高到低装入预算；装不下的渠道直接不投，避免合计超过预算。
  const rows: PromotionRow[] = [];
  let allocated = 0;
  for (const item of candidates.sort((a, b) => b.share - a.share)) {
    if (allocated + item.row.spend > budget + 0.001) continue;
    rows.push(item.row);
    allocated = money(allocated + item.row.spend);
  }

  const totalReach = rows.reduce((sum, row) => sum + row.reach, 0);
  const totalOrders = rows.reduce((sum, row) => sum + row.orders, 0);
  const totalRevenue = money(rows.reduce((sum, row) => sum + row.revenue, 0));
  const totalGrossProfit = money(rows.reduce((sum, row) => sum + row.grossProfit, 0));
  const totalSpend = money(rows.reduce((sum, row) => sum + row.spend, 0));
  const blendedRoi = totalSpend ? Math.round(((totalGrossProfit - totalSpend) / totalSpend) * 100) / 100 : 0;
  const warnings = ['渠道转化率、客单价和毛利是估算参数，没有真实投放数据。', '投放不会自动执行，需要店主确认后手动下单。'];
  const top = [...rows].sort((a, b) => b.spend - a.spend).slice(0, 2).map(row => row.name).join(' + ');
  return {
    budget, objective, rows, totalReach, totalOrders, totalRevenue, totalGrossProfit, blendedRoi, warnings,
    recommendation: rows.length ? `优先投 ${top}；临期蓝莓走团购，试吃放在周末。` : '预算低于渠道最小起投，建议先做店内试吃或会员召回。',
  };
}

const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const acquisitionActions: Record<string, { action: string; channel: string; cost: number; reach: number; conversion: number; reason: string }> = {
  new: { action: '新客首单券', channel: '朋友圈 + 社群', cost: 120, reach: 800, conversion: 0.03, reason: '周边 3 公里新客，首单低门槛' },
  returning: { action: '30 天未复购召回', channel: '会员短信', cost: 25, reach: 85, conversion: 0.06, reason: '老客召回成本低于拉新' },
  group: { action: '临期蓝莓团购专场', channel: '社区团购', cost: 80, reach: 120, conversion: 0.08, reason: '团购走量，优先消化临期批次' },
  family: { action: '周末家庭试吃', channel: '店内试吃', cost: 120, reach: 60, conversion: 0.18, reason: '周末家庭客客单高' },
};

export function suggestAcquisition(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: { segment?: string } = {}): AcquisitionPlan {
  const byWeekday = Array.from({ length: 7 }, () => [] as number[]);
  const counts = Array.from({ length: 7 }, () => 0);
  for (const sale of snapshot.sales) {
    if (sale.stockout) continue;
    const day = new Date(`${sale.date}T00:00:00Z`).getUTCDay();
    byWeekday[day].push(sale.quantity);
    counts[day] += 1;
  }
  const averages = byWeekday.map((values, day) => ({ day, average: Math.round(average(values)), samples: counts[day] }));
  const peakDays = [...averages].filter(item => item.samples > 0).sort((a, b) => b.average - a.average).slice(0, 2)
    .map(item => ({ day: weekdayNames[item.day], index: item.day, average: item.average }));
  const peakHours = ['17:00–19:00', '07:00–09:00', '11:00–13:00'];
  const segments = config.customerSegments.filter(segment => !options.segment || segment.id === options.segment);
  const actions: AcquisitionAction[] = segments.map(segment => {
    // 店主新增的客群没有预设动作：按人数估算触达，转化按新客均值，避免整张获客卡报错。
    const preset = acquisitionActions[segment.id] ?? {
      action: `${segment.name}定向券`, channel: '朋友圈 + 社群', cost: Math.max(20, Math.round(segment.size * 0.5)), reach: segment.size, conversion: 0.03,
      reason: '新增客群：按人数估算触达，转化按新客均值',
    };
    const estimatedConversions = Math.round(preset.reach * preset.conversion);
    return {
      segmentId: segment.id, segmentName: segment.name, action: preset.action, channel: preset.channel,
      cost: preset.cost, estimatedReach: preset.reach, estimatedConversions,
      estimatedRevenue: money(estimatedConversions * segment.avgTicket), reason: preset.reason,
    };
  });
  const warnings = ['没有客户级数据，客群规模、触达和转化都是估算。', '客流高峰来自 42 天销售日期模式，未含天气、节假日和周边活动。'];
  const peakText = peakDays.map(item => item.day).join('、') || '样本不足';
  // 销量合计只在在售商品单位一致时才有意义；单位不同就不写具体单位。
  const units = new Set(snapshot.products.map(product => product.unit).filter(Boolean));
  const quantityUnit = units.size === 1 ? [...units][0] : '件';
  return {
    peakDays, quantityUnit, peakHours, segments, actions, warnings,
    recommendation: `${peakText} 晚 17–19 点做试吃；临期蓝莓走团购；30 天未复购会员先发召回。`,
  };
}

export function answerService(question: string, config: ChainConfig = staticChainConfig(), options: { category?: string } = {}): ServiceAnswer {
  const normalized = question.trim();
  const scored = config.servicePolicies
    .filter(policy => !options.category || policy.category === options.category)
    .map(policy => {
      const hits = policy.keywords.filter(keyword => normalized.includes(keyword)).length;
      const categoryHit = normalized.includes(policy.category) ? 2 : 0;
      return { policy, score: hits + categoryHit };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => (Number(b.policy.escalate) - Number(a.policy.escalate)) || (b.score - a.score));
  const matched = scored.slice(0, 2).map(item => item.policy);
  const escalate = matched.some(policy => policy.escalate) || matched.length === 0;
  const answer = matched.length
    ? matched.map(policy => `【${policy.category}】${policy.answer}`).join('\n')
    : '暂未收录这个问题，建议联系店主确认；涉及食品安全请直接到店处理。';
  return {
    question: normalized,
    category: matched[0]?.category ?? '未匹配',
    matched,
    answer,
    escalate,
    warnings: ['政策为演示配置，实际以门店公示为准。', '不构成食品安全承诺；涉及人身不适必须升级店主。'],
  };
}

export const chainStageLabels: Record<ChainStage, string> = {
  selection: '选品', promotion: '投放', acquisition: '获客', service: '客服', transaction: '交易', inventory: '库存',
};
