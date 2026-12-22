import { fruitCatalog } from './fruitCatalog.js';
import {
  SEASON_WEIGHT,
  TRIAL_CITY,
  WEATHER_MAX_POINTS,
  seasonForDate,
  seasonLabels,
  shenzhenRetailReport,
  staticSeasonEvidence,
  trialWeatherAdjustment,
  trialWeatherSource,
  type FruitSeason,
  type SeasonEvidenceMap,
  type TrialWeather,
} from './shenzhenSeason.js';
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
  /** 政策版本；问助手时带上，方便核对引用的是哪一版。 */
  policyVersion?: string | null;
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
  /** 综合优先级：季节供给分 × 75% + 本店经营分 × 25% + 天气调整（最多 ±8）。 */
  score: number;
  priorityScore: number;
  /** 在全部可试销候选中的优先级名次，从 1 开始。 */
  rank: number;
  seasonScore: number;
  storeScore: number;
  weatherPoints: number;
  weatherReasons: string[];
  source: string;
  sourceUrl: string;
  basis: string;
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

export interface SelectionRankingRow {
  id: string;
  name: string;
  category: string;
  spec: string;
  /** 未收录在季节分表时为 null，不参与有把握的排序。 */
  rank: number | null;
  selected: boolean;
  mapped: boolean;
  priorityScore: number | null;
  seasonScore: number | null;
  storeScore: number;
  weatherPoints: number;
  weatherReasons: string[];
  margin: number;
  marginRatio: number;
  shelfLifeDays: number;
  lossRisk: LossRisk;
  seasonScores: Record<FruitSeason, number> | null;
  source: string;
  sourceUrl: string;
  basis: string;
}

export interface SelectionSeason {
  city: string;
  date: string;
  season: FruitSeason;
  seasonLabel: string;
  seasonWeight: number;
  storeWeight: number;
  weatherMaxPoints: number;
  weather: TrialWeather | null;
  weatherSource: { title: string; url: string };
  seasonSource: 'neon' | 'static';
  retailReference: typeof shenzhenRetailReport;
}

export interface SelectionPlan {
  budget: number;
  rows: SelectionRow[];
  /** 全部可试销候选的完整优先级；预算只决定本轮选哪些，不改变名次。 */
  ranking: SelectionRankingRow[];
  season: SelectionSeason;
  totalTrialCost: number;
  warnings: string[];
  recommendation: string;
}

/** 六节点摘要用的选品一句话：每个候选带自己的销售单位，和选品卡里的试销列一致。 */
export function summarizeSelection(rows: SelectionRow[], limit = 3): string {
  return rows.slice(0, limit).map(row => `${row.name} ${row.suggestedTrial} ${row.unit}`).join('、');
}

/** 订单类型：零售单是一位顾客一单；团购大单是一个订单向多位顾客履约，客单价高、数量大。两类订单的收入不直接相加。 */
export type OrderType = 'retail' | 'group';

export interface PromotionRow {
  channelId: string;
  name: string;
  /** 购买的份数和每份的单位，例如 3 千次曝光。 */
  units: number;
  unit: string;
  orderType: OrderType;
  orderTypeLabel: string;
  /** 客单价来自哪个客群（配置表），以及每单客单价、每单毛利。 */
  ticketSource: string;
  avgTicket: number;
  marginRatio: number;
  marginPerOrder: number;
  spend: number;
  reach: number;
  orders: number;
  revenue: number;
  grossProfit: number;
  /** 扣除投放费后的净收益 = 毛利 − 投放费。 */
  netReturn: number;
  /** 三种口径是三个不同的数：收入÷投放费、毛利÷投放费、净收益÷投放费。 */
  revenuePerSpend: number;
  grossPerSpend: number;
  netPerSpend: number;
  /** 与 netPerSpend 相同，保留旧名字兼容已有调用。 */
  roi: number;
  /** 为什么排进方案；净收益为负时写明保留的原因。 */
  reason: string;
}

/** 按订单类型分开的汇总。两类订单客单价和履约方式不同，不合并成一个收入数。 */
export interface PromotionTotals {
  orderType: OrderType;
  label: string;
  rows: number;
  orders: number;
  spend: number;
  revenue: number;
  grossProfit: number;
  netReturn: number;
  revenuePerSpend: number;
  grossPerSpend: number;
  netPerSpend: number;
}

export interface PromotionPlan {
  /** 预算上限。 */
  budget: number;
  objective: PromotionObjective;
  objectiveLabel: string;
  rows: PromotionRow[];
  /** 已分配 = 各行花费之和；未使用 = 上限 − 已分配。没花完不是失败，原因见 unspentReason。 */
  allocated: number;
  unspent: number;
  unspentReason: string;
  byOrderType: PromotionTotals[];
  totalReach: number;
  /** 没排进方案的渠道和原因。 */
  excluded: { name: string; reason: string }[];
  rankingMetric: string;
  /** 估算周期。 */
  period: string;
  /** 口径和主要假设。 */
  assumptions: string[];
  /** 近 7 天日均销售额，用来对照大额估算是否离谱。 */
  dailyRevenueReference: number | null;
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
  /** 成交按这个客群在配置里的客单价计；这是一次动作的估算。 */
  avgTicket: number;
  orderType: OrderType;
  orderTypeLabel: string;
  estimatedRevenue: number;
  /** 对应的投放渠道 id；同一场活动用同一个 id，统一行动单靠它去重。 */
  channelId?: string;
  /** 与投放卡是同一场活动（成本只算一次）；同一渠道的另一种活动为 false。 */
  sameActivity?: boolean;
  /** 和投放卡里对应渠道的关系：是同一场活动，还是同一渠道的另一种活动。 */
  relation: string;
  /** 上面这句的短标签，放在表格单元格里；完整说明在表格下方。 */
  relationShort: string;
  reason: string;
}

export interface AcquisitionPlan {
  /** 历史销量较高日：把日销量按星期取平均后最高的两天。这是销量，不是客流。 */
  peakDays: { day: string; index: number; average: number }[];
  peakDaysBasis: string;
  /** 销量合计的单位：在售商品单位一致时用该单位，否则用“件”。 */
  quantityUnit: string;
  /** 经验时段：没有小时级数据，只是经验建议，需要实测。 */
  experienceHours: string[];
  hoursBasis: string;
  segments: CustomerSegment[];
  actions: AcquisitionAction[];
  period: string;
  warnings: string[];
  recommendation: string;
}

export interface ServiceAnswer {
  question: string;
  category: string;
  matched: ServicePolicy[];
  answer: string;
  escalate: boolean;
  /** 需要升级店主时的明确流程，而不是只说“未收录”。 */
  escalationSteps: string[];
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
  return previous7 ? Math.round((last7 / previous7) * 100) / 100 : null;
}

const shelfFactor = (days: number) => days >= 10 ? 1 : days >= 5 ? 0.9 : 0.75;
const lossFactor = (risk: LossRisk) => risk === 'low' ? 1 : risk === 'medium' ? 0.9 : 0.7;
const lossLabel: Record<LossRisk, string> = { low: '低', medium: '中', high: '高' };
/** 试销量的上下限（按销售单位计）。 */
const MIN_TRIAL = 3;
const MAX_TRIAL = 12;

type ScoredCandidate = {
  candidate: CatalogCandidate;
  margin: number;
  marginRatio: number;
  trend: number | null;
  storeScore: number;
  mapped: boolean;
  seasonScore: number | null;
  priorityScore: number | null;
  weatherPoints: number;
  weatherReasons: string[];
  seasonScores: Record<FruitSeason, number> | null;
  source: string;
  sourceUrl: string;
  basis: string;
  rank: number | null;
};

export function recommendAssortment(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: {
  budget?: number;
  category?: string;
  limit?: number;
  seasonEvidence?: SeasonEvidenceMap;
  seasonSource?: 'neon' | 'static';
  weather?: TrialWeather | null;
} = {}): SelectionPlan {
  const budget = Math.max(0, Math.min(100000, options.budget ?? 300));
  const limit = Math.max(1, Math.min(12, options.limit ?? 4));
  const seasonDate = snapshot.store.date;
  const season = seasonForDate(seasonDate);
  const seasonEvidence = options.seasonEvidence ?? staticSeasonEvidence();
  const seasonSource = options.seasonSource ?? 'static';
  const weather = options.weather ?? null;

  const scored: ScoredCandidate[] = config.catalogCandidates
    .filter(candidate => candidate.active === false)
    .filter(candidate => !options.category || candidate.category === options.category)
    .map(candidate => {
      const margin = money(candidate.referencePrice - candidate.purchasePrice);
      const marginRatio = candidate.referencePrice ? margin / candidate.referencePrice : 0;
      const trend = categoryTrend(snapshot, candidate.category);
      const storeRaw = marginRatio * (trend ?? 1) * shelfFactor(candidate.shelfLifeDays) * lossFactor(candidate.lossRisk) * 100;
      // 本店经营分归一到 0–100：毛利、同品类趋势、货架期和损耗共同决定，作为 25% 的店内证据。
      const storeScore = Math.round(Math.min(100, Math.max(0, storeRaw * 2)) * 100) / 100;
      // 店主在底表新增的同名变体（如“苹果（整箱）”）沿用该水果的季节分；完全陌生的品类保持待补映射。
      const supply = seasonEvidence[candidate.id]
        ?? (() => {
          const known = fruitCatalog.find(fruit => candidate.name.startsWith(fruit.name) && seasonEvidence[fruit.id]);
          return known ? seasonEvidence[known.id] : undefined;
        })();
      if (!supply) {
        return {
          candidate, margin, marginRatio, trend, storeScore, mapped: false, seasonScore: null, priorityScore: null,
          weatherPoints: 0, weatherReasons: [], seasonScores: null, source: '', sourceUrl: '', basis: '', rank: null,
        };
      }
      const seasonScore = supply.scores[season];
      const perishable = candidate.lossRisk === 'high' || candidate.shelfLifeDays <= 3;
      const adjustment = trialWeatherAdjustment(candidate.id, perishable, weather, supply.temperatureSensitivity);
      const priorityScore = Math.round((seasonScore * SEASON_WEIGHT + storeScore * (1 - SEASON_WEIGHT) + adjustment.points) * 100) / 100;
      return {
        candidate, margin, marginRatio, trend, storeScore, mapped: true, seasonScore, priorityScore,
        weatherPoints: adjustment.points, weatherReasons: adjustment.reasons, seasonScores: supply.scores,
        source: supply.source, sourceUrl: supply.url, basis: supply.basis, rank: null,
      };
    })
    .sort((a, b) => {
      if (a.mapped !== b.mapped) return a.mapped ? -1 : 1;
      if (a.mapped && b.mapped && a.priorityScore !== b.priorityScore) return (b.priorityScore ?? 0) - (a.priorityScore ?? 0);
      return (b.storeScore - a.storeScore) || a.candidate.id.localeCompare(b.candidate.id);
    });

  let nextRank = 0;
  for (const item of scored) item.rank = item.mapped ? ++nextRank : null;
  const picked = scored.filter(item => item.mapped).slice(0, limit);
  const rows: SelectionRow[] = picked.map(item => ({
    id: item.candidate.id, name: item.candidate.name, category: item.candidate.category, spec: item.candidate.spec,
    margin: item.margin, marginRatio: Math.round(item.marginRatio * 100) / 100, categoryTrend: item.trend,
    shelfLifeDays: item.candidate.shelfLifeDays, lossRisk: item.candidate.lossRisk,
    suggestedTrial: 0, estimatedDailyMargin: 0,
    score: item.priorityScore ?? 0, priorityScore: item.priorityScore ?? 0, rank: item.rank ?? 0,
    seasonScore: item.seasonScore ?? 0, storeScore: item.storeScore, weatherPoints: item.weatherPoints,
    weatherReasons: [...item.weatherReasons], source: item.source, sourceUrl: item.sourceUrl, basis: item.basis,
    reason: '', trial: true,
  } as SelectionRow));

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
    row.suggestedTrial = row.categoryTrend === null
      ? MIN_TRIAL
      : Math.max(MIN_TRIAL, Math.min(MAX_TRIAL, Math.floor(perRow / Math.max(1, candidate.purchasePrice))));
    row.estimatedDailyMargin = money(row.margin * (row.categoryTrend && row.categoryTrend > 1 ? 8 : 5));
    const weatherNote = weather
      ? (row.weatherPoints === 0 ? '天气未调整' : `天气调整 ${row.weatherPoints > 0 ? '+' : ''}${row.weatherPoints} 分`)
      : '实时天气未取到，未做天气调整';
    const trendNote = row.categoryTrend === null ? '同品类缺可比销量' : `同品类近 7 日销量 ${row.categoryTrend}×`;
    row.reason = `优先级第 ${row.rank}：深圳${seasonLabels[season]}供给 ${row.seasonScore} 分 × ${Math.round(SEASON_WEIGHT * 100)}% + 本店经营 ${row.storeScore} 分 × ${Math.round((1 - SEASON_WEIGHT) * 100)}%，${weatherNote}（${trendNote}）${row.weatherReasons.length ? `；${row.weatherReasons.join('；')}` : ''}。季节依据：${row.source}——${row.basis}`;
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
  const warnings = [
    '候选新品本身没有本店销售历史；试销量是建议，毛利按参考售价估算。',
    '同品类趋势来自店内在售商品，只能作旁证，不能当成新品销量。缺可比销量时，预算增加也不自动加量。',
    '季节分是公开产地上市窗口的人工映射，天气调整是经营假设，均不是深圳分品类销量预测。',
  ];
  const unmapped = scored.filter(item => !item.mapped);
  if (unmapped.length) warnings.push(`${unmapped.map(item => item.candidate.name).join('、')}未收录在水果季节分表，暂不参与优先级排序，也不建议下单。`);
  if (seasonSource === 'static') warnings.push('本次使用代码内的深圳季节分静态映射；如 Neon 的 fruit_season_scores 表已迁移，请检查数据库连接。');
  if (!weather) warnings.push('深圳实时天气未取到，本次未做天气调整；季节供给分和本店经营分仍生效。');
  const unknown = kept.filter(row => !row.conversionKnown);
  if (unknown.length) warnings.push(`${names(unknown)}配置了采购单位但没有换算依据，试销量按销售单位估算，未校验起订量。`);
  const short = kept.filter(row => row.conversionKnown && !row.meetsMinOrder);
  if (short.length) warnings.push(`${names(short)}的试销量低于最小起订量（${short.map(row => `${row.name}至少 ${row.minOrderUnits} ${row.unit}`).join('，')}），需要合并起订或提高预算。`);
  if (dropped.length) warnings.push(`预算 ¥${budget} 覆盖不了全部候选的最小起订量，已去掉 ${names(dropped)}。`);
  if (overBudget) warnings.push(`试销成本 ¥${totalTrialCost} 超出预算 ¥${budget}，需要提高预算后再试销。`);

  const keptIds = new Set(kept.map(row => row.id));
  const ranking: SelectionRankingRow[] = scored.map(item => ({
    id: item.candidate.id, name: item.candidate.name, category: item.candidate.category, spec: item.candidate.spec,
    rank: item.rank, selected: keptIds.has(item.candidate.id), mapped: item.mapped,
    priorityScore: item.priorityScore, seasonScore: item.seasonScore, storeScore: item.storeScore,
    weatherPoints: item.weatherPoints, weatherReasons: [...item.weatherReasons],
    margin: item.margin, marginRatio: Math.round(item.marginRatio * 100) / 100,
    shelfLifeDays: item.candidate.shelfLifeDays, lossRisk: item.candidate.lossRisk,
    seasonScores: item.seasonScores, source: item.source, sourceUrl: item.sourceUrl, basis: item.basis,
  }));

  const orderable = kept.filter(row => row.conversionKnown && row.meetsMinOrder);
  const top = summarizeSelection(orderable, orderable.length);
  return {
    budget, rows: kept, ranking, totalTrialCost, warnings,
    season: {
      city: TRIAL_CITY,
      date: seasonDate,
      season,
      seasonLabel: seasonLabels[season],
      seasonWeight: SEASON_WEIGHT,
      storeWeight: Math.round((1 - SEASON_WEIGHT) * 100) / 100,
      weatherMaxPoints: WEATHER_MAX_POINTS,
      weather,
      weatherSource: trialWeatherSource,
      seasonSource,
      retailReference: shenzhenRetailReport,
    },
    recommendation: !kept.length ? '当前没有可试销的候选品类。'
      : overBudget ? `预算 ¥${budget} 不够覆盖最小起订量（需要 ¥${totalTrialCost}），建议提高预算后再试销。`
        : !top ? '这批候选的起订量或单位换算待核对，先别下单。'
          : `先试销 ${top}；到该批可售截止日，核对动销、实收和报损，再决定补不补。`,
  };
}

const weekdayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const objectiveMix: Record<PromotionObjective, Record<string, number>> = {
  traffic: { 'group-buy': 0.3, moments: 0.4, tasting: 0.2, sms: 0.1 },
  revenue: { 'group-buy': 0.4, moments: 0.25, tasting: 0.2, sms: 0.15 },
  clearance: { 'group-buy': 0.5, moments: 0.2, tasting: 0.15, sms: 0.15 },
};
const objectiveLabels: Record<PromotionObjective, string> = { traffic: '拉客流', revenue: '做收入', clearance: '清临期' };
const orderTypeLabels: Record<OrderType, string> = { retail: '零售单', group: '团购大单' };
/**
 * 渠道主要触达的客群和订单类型。订单按该客群在客群配置里的客单价计；获客卡里同一场活动也用同一个客单价，
 * 两张卡对同一场活动才给出相同的数字。不在这里的渠道按零售单、用在售商品的平均客单价。
 */
const channelProfile: Record<string, { segmentId: string; orderType: OrderType }> = {
  'group-buy': { segmentId: 'group', orderType: 'group' },
  moments: { segmentId: 'new', orderType: 'retail' },
  tasting: { segmentId: 'family', orderType: 'retail' },
  sms: { segmentId: 'returning', orderType: 'retail' },
};
/** 投放估算的周期：每份投放（一场、千次曝光、百条）各自带来一批订单，不按天摊薄。 */
export const PROMOTION_PERIOD = '单次投放，按购买的份数累计';
/** 获客估算的周期：每个动作做一次。 */
export const ACQUISITION_PERIOD = '每个动作一次';
/** 经验时段：没有小时级数据，只是经验建议。 */
const experienceHours = ['17:00–19:00', '07:00–09:00', '11:00–13:00'];
const ratio = (value: number, base: number) => base ? Math.round((value / base) * 100) / 100 : 0;
const productName = (snapshot: Snapshot, productId: string) => snapshot.products.find(product => product.id === productId)?.name ?? productId;
const unitOf = (snapshot: Snapshot, productId: string) => snapshot.products.find(product => product.id === productId)?.unit || '件';

/** 历史销量较高日：把日销量按星期取平均，取最高的两天。这是销量，不是客流。 */
function peakSalesDays(snapshot: Snapshot) {
  const byWeekday = Array.from({ length: 7 }, () => [] as number[]);
  const counts = Array.from({ length: 7 }, () => 0);
  for (const sale of snapshot.sales) {
    if (sale.stockout) continue;
    const day = new Date(`${sale.date}T00:00:00Z`).getUTCDay();
    byWeekday[day].push(sale.quantity);
    counts[day] += 1;
  }
  return byWeekday
    .map((values, day) => ({ day, average: Math.round(average(values)), samples: counts[day] }))
    .filter(item => item.samples > 0)
    .sort((a, b) => b.average - a.average)
    .slice(0, 2)
    .map(item => ({ day: weekdayNames[item.day], index: item.day, average: item.average }));
}

/** 快到期的批次：今天或明天就是可售截止日。清临期的说法以它为依据，没有这样的批次就不提。 */
function expiringBatches(snapshot: Snapshot) {
  const today = Date.parse(`${snapshot.store.date}T00:00:00Z`);
  const groups = new Map<string, { productId: string; quantity: number; daysLeft: number }>();
  for (const batch of snapshot.batches) {
    if (batch.quantity <= 0) continue;
    const daysLeft = Math.round((Date.parse(`${batch.sellBy}T00:00:00Z`) - today) / 86400000);
    if (daysLeft > 1) continue;
    const current = groups.get(batch.productId);
    if (current) current.quantity += batch.quantity;
    else groups.set(batch.productId, { productId: batch.productId, quantity: batch.quantity, daysLeft });
  }
  return [...groups.values()];
}
const expiringText = (snapshot: Snapshot) => expiringBatches(snapshot)
  .map(item => `${productName(snapshot, item.productId)} ${item.quantity} ${unitOf(snapshot, item.productId)}${item.daysLeft <= 0 ? '今天' : '明天'}到期`)
  .join('、');

/** 近 7 个营业日的日均销售额，用来对照大额估算是否离谱。 */
function dailyRevenueReference(snapshot: Snapshot): number | null {
  const dates = [...new Set(snapshot.sales.map(sale => sale.date))].filter(date => date < snapshot.store.date).sort().slice(-7);
  if (!dates.length) return null;
  return money(average(dates.map(date => snapshot.sales.filter(sale => sale.date === date).reduce((sum, sale) => sum + sale.quantity * sale.price, 0))));
}

/** 两种订单各自汇总：花费、收入、毛利、净收益只在同一类订单内相加。 */
function totalsByOrderType(rows: PromotionRow[]): PromotionTotals[] {
  return (['group', 'retail'] as OrderType[]).flatMap(orderType => {
    const part = rows.filter(row => row.orderType === orderType);
    if (!part.length) return [];
    const sum = (pick: (row: PromotionRow) => number) => money(part.reduce((total, row) => total + pick(row), 0));
    const spend = sum(row => row.spend), revenue = sum(row => row.revenue), grossProfit = sum(row => row.grossProfit);
    return [{
      orderType, label: orderTypeLabels[orderType], rows: part.length, orders: part.reduce((total, row) => total + row.orders, 0),
      spend, revenue, grossProfit, netReturn: money(grossProfit - spend),
      revenuePerSpend: ratio(revenue, spend), grossPerSpend: ratio(grossProfit, spend), netPerSpend: ratio(grossProfit - spend, spend),
    }];
  });
}

export function planPromotion(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: { budget?: number; objective?: PromotionObjective } = {}): PromotionPlan {
  const budget = Math.max(0, Math.min(100000, options.budget ?? 300));
  const objective = options.objective ?? 'revenue';
  // 毛利率用在售商品的参考价和采购价算，全店一个数；客单价按渠道触达的客群取（见 channelProfile）。
  const storeTicket = average(snapshot.products.map(product => product.referencePrice));
  // 毛利率保留 4 位小数，页面上的毛利按这个数复算，和行里的毛利对得上。
  const marginRatio = storeTicket ? Math.round((average(snapshot.products.map(product => product.referencePrice - product.purchasePrice)) / storeTicket) * 10000) / 10000 : 0;
  const mix = objectiveMix[objective];
  const excluded: { name: string; reason: string }[] = [];
  const candidates: { share: number; row: PromotionRow }[] = [];

  for (const channel of config.promotionChannels) {
    const share = mix[channel.id] ?? 0;
    if (!share) continue;
    if (budget < channel.minBudget) {
      excluded.push({ name: channel.name, reason: `起投 ¥${channel.minBudget}，超过预算上限 ¥${budget}` });
      continue;
    }
    let spend = money(budget * share);
    if (spend < channel.minBudget) spend = channel.minBudget;
    const units = Math.max(1, Math.floor(spend / channel.unitCost));
    spend = money(units * channel.unitCost);
    const reach = units * channel.reachPerUnit;
    const orders = Math.round(reach * channel.conversionRate);
    const profile = channelProfile[channel.id];
    const segment = profile ? config.customerSegments.find(item => item.id === profile.segmentId) : undefined;
    const orderType = profile?.orderType ?? 'retail';
    const ticket = segment?.avgTicket ?? storeTicket;
    const revenue = money(orders * ticket);
    const grossProfit = money(orders * ticket * marginRatio);
    const netReturn = money(grossProfit - spend);
    const netPerSpend = ratio(netReturn, spend);
    candidates.push({ share, row: {
      channelId: channel.id, name: channel.name, units, unit: channel.unit, orderType, orderTypeLabel: orderTypeLabels[orderType],
      ticketSource: segment ? `${segment.name}客单价` : '在售商品平均客单价', avgTicket: money(ticket),
      marginRatio, marginPerOrder: money(ticket * marginRatio),
      spend, reach, orders, revenue, grossProfit, netReturn,
      revenuePerSpend: ratio(revenue, spend), grossPerSpend: ratio(grossProfit, spend), netPerSpend, roi: netPerSpend, reason: '',
    } });
  }

  // 排序依据跟着目标走：拉客流看每花 1 元带来几单；做收入看每花 1 元净赚多少；清临期按目标占比（团购优先）。
  const rankingMetric = objective === 'traffic' ? '预计订单÷投放费' : objective === 'revenue' ? '净收益÷投放费' : '清临期目标占比';
  const merit = (item: { share: number; row: PromotionRow }) => objective === 'traffic' ? ratio(item.row.orders, item.row.spend) : objective === 'revenue' ? item.row.netPerSpend : item.share;
  const expiring = expiringText(snapshot);
  // 做收入时不安排净收益为负的渠道，并写明原因；其他目标保留，但每一行都要说明为什么排进方案。
  const eligible = candidates.filter(item => {
    if (objective !== 'revenue' || item.row.netReturn > 0) return true;
    excluded.push({ name: item.row.name, reason: `净收益为负（毛利 ¥${item.row.grossProfit} − 投放费 ¥${item.row.spend} = −¥${Math.abs(item.row.netReturn)}），做收入时不安排；要清临期或拉客流，请换对应目标` });
    return false;
  });
  const rows: PromotionRow[] = [];
  let allocated = 0;
  for (const item of [...eligible].sort((a, b) => merit(b) - merit(a) || b.share - a.share)) {
    if (allocated + item.row.spend > budget + 0.001) {
      excluded.push({ name: item.row.name, reason: `排到它时预算只剩 ¥${money(budget - allocated)}，不够它的 ¥${item.row.spend}` });
      continue;
    }
    item.row.reason = objective === 'traffic' ? `拉客流：每花 ¥1 预计带来 ${ratio(item.row.orders, item.row.spend)} 单`
      : objective === 'revenue' ? `做收入：每花 ¥1 净赚 ¥${item.row.netPerSpend}`
        : `清临期：按目标占比安排，团购优先${expiring ? `（${expiring}）` : ''}`;
    if (item.row.netReturn < 0) item.row.reason += `；净收益为负（−¥${Math.abs(item.row.netReturn)}），${objective === 'traffic' ? '拉客流只看带来多少单，所以保留' : '清临期是为了消化到期批次，不以投放回报为准'}`;
    rows.push(item.row);
    allocated = money(allocated + item.row.spend);
  }

  // 没花完不是失败：说清钱卡在哪一步。
  const unspent = money(budget - allocated);
  let unspentReason = '';
  if (unspent > 0) {
    if (!rows.length) unspentReason = `预算低于所有渠道的最小起投（最低 ¥${Math.min(...config.promotionChannels.map(channel => channel.minBudget))}）。`;
    else {
      const dropped = excluded.filter(item => item.reason.startsWith('净收益为负')).map(item => item.name);
      const shortage = excluded.filter(item => !item.reason.startsWith('净收益为负')).map(item => item.name);
      unspentReason = [
        ...dropped.length ? [`${dropped.join('、')} 净收益为负，没有安排`] : [],
        ...shortage.length ? [`${shortage.join('、')} 排不进`] : [],
        '其余渠道按“预算 × 目标占比”折成整份，剩下的没有再分给别的渠道（转化率按小额投放估算，加量后未必保持）',
      ].join('；') + '。';
    }
  }

  const daily = dailyRevenueReference(snapshot);
  const group = rows.find(row => row.orderType === 'group');
  const ticketNotes = config.promotionChannels.flatMap(channel => {
    const segmentId = channelProfile[channel.id]?.segmentId;
    const segment = segmentId ? config.customerSegments.find(item => item.id === segmentId) : undefined;
    return segment && mix[channel.id] ? [`${channel.name}按“${segment.name}”¥${segment.avgTicket}/单`] : [];
  });
  const assumptions = [
    `客单价：按渠道触达的客群取自客群配置（${ticketNotes.join('，')}）；没有对应客群的渠道用在售商品平均客单价 ¥${money(storeTicket)}。`,
    `毛利 = 订单 × 客单价 × ${Math.round(marginRatio * 100)}%（在售商品参考价与采购价的平均毛利率）；团购大单按同一毛利率估，实际让价后可能更低。`,
    '订单 = 触达 × 转化率，触达 = 份数 × 每份触达，都来自投放渠道配置；触达不等于到店。',
    `估算周期：${PROMOTION_PERIOD}。`,
    '零售单和团购大单的客单价、履约方式不同，收入分开汇总，不相加。',
    '没有按库存、批次可售日和执行时间做限制；投放不会自动执行，需要店主确认后手动下单。',
  ];
  if (group) {
    const scale = daily ? `，约是近 7 个营业日日均销售额 ¥${daily} 的 ${ratio(group.revenue, daily)} 倍` : '';
    assumptions.push(`${group.name} ${group.units} ${group.unit}预计 ${group.orders} 单团购大单、收入 ¥${group.revenue}${scale}；客单价来自客群配置，需要用一次真实团购核实。`);
  }

  // 推荐从这份方案的结果生成：排进来的、被排除的、没花完的钱，都对得上上面的行。
  const pieces = [`目标“${objectiveLabels[objective]}”，按${rankingMetric}从高到低安排预算。`];
  if (rows.length) pieces.push(rows.map(row => `${row.name} ¥${row.spend}（${row.units} × ${row.unit}，${row.orders} 单${row.orderTypeLabel}）`).join('；') + '。');
  for (const row of rows.filter(item => item.netReturn < 0)) pieces.push(`${row.name} 净收益为负：${row.reason}。`);
  for (const item of excluded) pieces.push(`${item.name} 没排进：${item.reason}。`);
  pieces.push(unspent > 0 ? `预算上限 ¥${budget}，已分配 ¥${allocated}，未使用 ¥${unspent}：${unspentReason}` : `预算上限 ¥${budget} 已全部分配。`);
  if (expiring) pieces.push(`当前${expiring}，适合走团购或试吃优先消化，投放时间不要晚于可售截止日。`);
  const peaks = peakSalesDays(snapshot).map(item => item.day);
  if (rows.some(row => row.channelId === 'tasting') && peaks.length) pieces.push(`试吃安排在历史销量较高的${peaks.join('、')}。`);
  if (group) pieces.push('团购大单和零售单的客单价不同，两类收入分开看，不要相加。');

  return {
    budget, objective, objectiveLabel: objectiveLabels[objective], rows, allocated, unspent, unspentReason,
    byOrderType: totalsByOrderType(rows), totalReach: rows.reduce((sum, row) => sum + row.reach, 0),
    excluded, rankingMetric, period: PROMOTION_PERIOD, assumptions, dailyRevenueReference: daily,
    warnings: ['渠道转化率、客单价和毛利是估算参数，没有真实投放数据。', '投放不会自动执行，需要店主确认后手动下单。'],
    recommendation: pieces.join(''),
  };
}

/**
 * 内置客群的动作。标了 channelId 的动作和投放卡是同一场活动，花费、触达、转化直接取该投放渠道的一份，
 * 两张卡的数字才一致；只标 sameChannelAs 的是同一渠道的另一种活动。
 */
const acquisitionActions: Record<string, { action: string; channel: string; channelId?: string; cost?: number; reach?: number; conversion?: number; reason: string; sameChannelAs?: string }> = {
  new: { action: '新客首单券', channel: '朋友圈 + 社群', cost: 120, reach: 800, conversion: 0.03, reason: '周边 3 公里新客，首单低门槛', sameChannelAs: 'moments' },
  returning: { action: '30 天未复购召回', channel: '会员短信', cost: 25, reach: 85, conversion: 0.06, reason: '老客召回成本低于拉新', sameChannelAs: 'sms' },
  group: { action: '团购专场', channel: '社区团购', channelId: 'group-buy', reason: '团购走量，优先消化临期批次' },
  family: { action: '周末家庭试吃', channel: '店内试吃', channelId: 'tasting', reason: '周末家庭客客单高' },
};

export function suggestAcquisition(snapshot: Snapshot, config: ChainConfig = staticChainConfig(), options: { segment?: string } = {}): AcquisitionPlan {
  const peakDays = peakSalesDays(snapshot);
  const expiring = expiringBatches(snapshot);
  const expiringNames = [...new Set(expiring.map(item => productName(snapshot, item.productId)))].join('、');
  const segments = config.customerSegments.filter(segment => !options.segment || segment.id === options.segment);
  const actions: AcquisitionAction[] = segments.map(segment => {
    // 店主新增的客群没有预设动作：按人数估算触达，转化按新客均值，避免整张获客卡报错。
    const preset = acquisitionActions[segment.id] ?? {
      action: `${segment.name}定向券`, channel: '朋友圈 + 社群', cost: Math.max(20, Math.round(segment.size * 0.5)), reach: segment.size, conversion: 0.03,
      reason: '新增客群：按人数估算触达，转化按新客均值',
    };
    // 和投放卡同一场的活动（团购、试吃）直接用投放渠道配置的一份，两张卡的数字才一致。
    const shared = preset.channelId ? config.promotionChannels.find(channel => channel.id === preset.channelId) : undefined;
    const cost = shared ? shared.unitCost : preset.cost ?? 0;
    const estimatedReach = shared ? shared.reachPerUnit : preset.reach ?? 0;
    const estimatedConversions = Math.round(estimatedReach * (shared ? shared.conversionRate : preset.conversion ?? 0));
    const orderType = shared ? channelProfile[shared.id]?.orderType ?? 'retail' : 'retail';
    const sameChannel = preset.sameChannelAs ? config.promotionChannels.find(channel => channel.id === preset.sameChannelAs) : undefined;
    const relation = shared
      ? `和投放卡“${shared.name}”1 ${shared.unit} 是同一场活动，数字一致；两张卡各自估算，没有合并，不要相加`
      : sameChannel
        ? `和投放卡“${sameChannel.name}”是同一渠道，但这是另一种活动，不是同一次投放`
        : '投放卡里没有对应的活动';
    return {
      segmentId: segment.id, segmentName: segment.name,
      action: segment.id === 'group' && expiringNames ? `临期${expiringNames}团购专场` : preset.action,
      channel: preset.channel, cost, estimatedReach, estimatedConversions,
      avgTicket: segment.avgTicket, orderType, orderTypeLabel: orderTypeLabels[orderType],
      estimatedRevenue: money(estimatedConversions * segment.avgTicket), channelId: shared?.id ?? sameChannel?.id, sameActivity: Boolean(shared), relation,
      relationShort: shared ? `同一场活动（投放卡“${shared.name}”1 ${shared.unit}）` : sameChannel ? `同一渠道的另一种活动（投放卡“${sameChannel.name}”）` : '投放卡里没有对应的活动', reason: preset.reason,
    };
  });
  // 销量合计只在在售商品单位一致时才有意义；单位不同就不写具体单位。
  const units = new Set(snapshot.products.map(product => product.unit).filter(Boolean));
  const quantityUnit = units.size === 1 ? [...units][0] : '件';
  // 推荐从动作的结果生成：销量较高的日子、预计成交最多的动作、确实快到期的批次。经验时段单独标明是经验。
  const top = [...actions].sort((a, b) => b.estimatedConversions - a.estimatedConversions)[0];
  const expiringLine = expiring.map(item => `${productName(snapshot, item.productId)} ${item.quantity} ${unitOf(snapshot, item.productId)}${item.daysLeft <= 0 ? '今天' : '明天'}到期`).join('、');
  const pieces: string[] = [];
  if (peakDays.length) pieces.push(`历史销量较高的是${peakDays.map(item => `${item.day}（日均 ${item.average} ${quantityUnit}）`).join('、')}，大动作尽量放在这几天。`);
  if (top) pieces.push(`按客群估算，预计成交最多的是${top.segmentName}的“${top.action}”（${top.estimatedConversions} 单${top.orderTypeLabel}，客单价 ¥${top.avgTicket}）。`);
  if (expiringLine) pieces.push(`${expiringLine}，先用团购专场消化。`);
  pieces.push(`经验上 ${experienceHours[0]} 适合试吃，但没有小时级数据，需要实测。`);
  pieces.push('获客动作各自估算，没有计入投放卡的预算和收入；同一场活动在两处的数字一致，不要相加。');
  return {
    peakDays, peakDaysBasis: '按 42 天日销量对星期取平均；这是销量，不是客流', quantityUnit, experienceHours,
    hoursBasis: '经验建议：没有小时级数据，需要实测', segments, actions, period: ACQUISITION_PERIOD,
    warnings: ['没有客户级数据，客群规模、触达和转化都是估算。', '“历史销量较高日”来自 42 天日销量按星期取平均，不是客流数据，也未含天气、节假日和周边活动；“经验时段”是经验建议，没有小时级数据。'],
    recommendation: pieces.join(''),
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
    escalationSteps: escalate
      ? ['立即停止食用，保留小票、照片和剩余商品', '联系店主（电话或到店），说明时间、症状和购买批次', '店主记录并协商赔付；涉及人身不适建议就医', '需要时按门店食品安全流程上报']
      : [],
    warnings: ['政策为演示配置，实际以门店公示为准。', '不构成食品安全承诺；涉及人身不适必须升级店主。'],
  };
}

export const chainStageLabels: Record<ChainStage, string> = {
  selection: '选品', promotion: '投放', acquisition: '获客', service: '客服', transaction: '交易', inventory: '库存',
};
