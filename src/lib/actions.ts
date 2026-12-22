import type { AcquisitionPlan, OrderType, PromotionPlan, SelectionPlan } from './chain.js';
import type { DailyPlan, Snapshot } from './types.js';

/**
 * 统一经营行动单：把选品试销、投放、获客、补货放到一张表里。
 * 同一场活动只出现一次（团购、试吃在投放和获卡里各有一份，成本只在推广预算里算一次）；
 * 三笔预算（推广、试销、次日采购）各自独立，页面不相加；获客动作是独立估算，明确标“未计入主方案”。
 */
export type ActionNode = '选品' | '投放' | '获客' | '库存';
export type ActionPool = 'promotion-budget' | 'selection-budget' | 'restock-budget' | 'independent';

export interface BusinessAction {
  /** 稳定标识：promo:<渠道> / acq:<客群> / selection / restock。同一场活动在两张卡里用同一个渠道标识。 */
  id: string;
  /** 动作名：渠道名、获客动作名或“试销”“次日补货”。 */
  name: string;
  node: ActionNode;
  /** 目标 */
  goal: string;
  /** 商品或批次 */
  products: string;
  /** 时间 */
  when: string;
  /** 成本（元）。同一场活动只在这里算一次。 */
  cost: number;
  /** 估算结果（一句话，含订单类型） */
  estimate: string;
  pool: ActionPool;
  poolLabel: string;
  /** 结果计入了什么 */
  counted: string;
  /** 执行状态 */
  status: string;
  /** 在哪里执行、在哪里回填 */
  where: string;
  /** 与另一张卡的关系 */
  note: string;
}

export interface ActionPoolTotal {
  pool: ActionPool;
  label: string;
  cost: number;
  note: string;
}

export interface FeasibilityNote {
  level: 'info' | 'warn';
  text: string;
}

export interface ActionPlan {
  actions: BusinessAction[];
  pools: ActionPoolTotal[];
  /** 同一场活动在两张卡里各出现一次的情况，说明成本只算了一次。 */
  duplicates: { id: string; text: string }[];
  feasibility: FeasibilityNote[];
  summary: string;
  notes: string[];
  promotionCost: number;
  independentCost: number;
  selectionCost: number;
  restockCost: number;
}

const money = (value: number) => Math.round(value * 100) / 100;

function productMap(snapshot: Snapshot) {
  return new Map(snapshot.products.map(product => [product.id, product]));
}

/** 当前在库货值：批次数量 × 商品参考价。用来对照大额投放估算是否超出库存。 */
function stockValue(snapshot: Snapshot): number {
  const products = productMap(snapshot);
  return snapshot.batches.reduce((sum, batch) => sum + batch.quantity * (products.get(batch.productId)?.referencePrice ?? 0), 0);
}

function earliestExpiry(snapshot: Snapshot) {
  const products = productMap(snapshot);
  const today = Date.parse(`${snapshot.store.date}T00:00:00Z`);
  const rows = snapshot.batches
    .filter(batch => batch.quantity > 0)
    .map(batch => ({ ...batch, daysLeft: Math.round((Date.parse(`${batch.sellBy}T00:00:00Z`) - today) / 86400000) }))
    .sort((a, b) => a.daysLeft - b.daysLeft);
  if (!rows.length) return null;
  const earliest = rows[0].daysLeft;
  const same = rows.filter(row => row.daysLeft === earliest);
  return {
    date: rows[0].sellBy,
    daysLeft: earliest,
    quantity: same.reduce((sum, row) => sum + row.quantity, 0),
    items: same.map(row => {
      const product = products.get(row.productId);
      return `${product?.name ?? row.productId} ${row.quantity} ${product?.unit ?? '件'}`;
    }).join('、'),
  };
}

export function buildActionPlan(options: {
  snapshot: Snapshot;
  promotion: PromotionPlan;
  acquisition: AcquisitionPlan;
  selection?: SelectionPlan;
  plan?: DailyPlan;
}): ActionPlan {
  const { snapshot, promotion, acquisition, selection, plan } = options;
  const actions: BusinessAction[] = [];
  const duplicates: { id: string; text: string }[] = [];

  // 投放：每条渠道一个动作，成本只在这里算一次。
  for (const row of promotion.rows) {
    const sameActivity = acquisition.actions.find(action => action.sameActivity && action.channelId === row.channelId);
    const sameChannel = acquisition.actions.find(action => !action.sameActivity && action.channelId === row.channelId);
    actions.push({
      id: `promo:${row.channelId}`,
      name: row.name,
      node: '投放',
      goal: `投放 · ${promotion.objectiveLabel}`,
      products: row.orderType === 'group' ? '临期批次（按到期先后）' : '在售商品（按客群客单价估）',
      when: '本次投放，按购买的份数',
      cost: row.spend,
      estimate: `${row.orders} 单${row.orderTypeLabel}，预计收入 ¥${money(row.revenue)}，净收益 ¥${money(row.netReturn)}`,
      pool: 'promotion-budget',
      poolLabel: '推广预算',
      counted: '推广预算（已分配）与推荐文案',
      status: '计划（需店主手动执行）',
      where: '执行：手动下单投放；回填：今日经营采用方案后回填实际结果',
      note: sameActivity
        ? `获客卡同名活动：${sameActivity.action}（${sameActivity.segmentName}）。同一场活动，成本不再重复计。`
        : sameChannel
          ? `获客卡里“${sameChannel.action}”是同一渠道的另一种活动，成本另算，未计入推广预算。`
          : '获客卡里没有同场活动。',
    });
  }

  // 获客：与投放同一场活动的只记一次；独立的动作标“未计入主方案”。
  for (const action of acquisition.actions) {
    // 只有“同一场活动”才去重；同一渠道的另一种活动（发券、召回）是独立动作。
    const linked = action.sameActivity && action.channelId ? promotion.rows.find(row => row.channelId === action.channelId) : undefined;
    if (linked) {
      duplicates.push({
        id: `acq:${action.segmentId}`,
        text: `${action.action}（${action.segmentName}）与投放卡“${linked.name}”1 ${linked.unit} 是同一场活动：成本 ¥${money(linked.spend)} 已在推广预算里算过一次，这里不再计费、不重复算结果。`,
      });
      continue;
    }
    actions.push({
      id: `acq:${action.segmentId}`,
      name: action.action,
      node: '获客',
      goal: `获客 · ${action.orderTypeLabel}`,
      products: action.channel,
      when: '每个动作一次',
      cost: action.cost,
      estimate: `${action.estimatedConversions} 单${action.orderTypeLabel}，客单价 ¥${money(action.avgTicket)}，预计收入 ¥${money(action.estimatedRevenue)}`,
      pool: 'independent',
      poolLabel: '独立估算',
      counted: '未计入主方案，未计入任何预算',
      status: '独立估算（未计入主方案）',
      where: '执行：店主确认后手动做；回填：暂无独立回填入口',
      note: action.sameActivity && action.channelId
        ? `投放卡这次没排“${action.channel}”；如果做，就是同一场活动（成本 ¥${money(action.cost)}），不要与推广预算重复计。`
        : action.relation,
    });
  }

  if (selection) {
    const trialReady = selection.rows.filter(row => row.conversionKnown && row.meetsMinOrder);
    const needsCheck = selection.totalTrialCost > selection.budget || trialReady.length !== selection.rows.length;
    actions.push({
      id: 'selection',
      name: '试销',
      node: '选品',
      goal: '试销 · 下一批进什么',
      products: selection.rows.slice(0, 3).map(row => row.name).join('、') || '暂无候选',
      when: '本批到货后试销',
      cost: selection.totalTrialCost,
      estimate: `${selection.rows.length} 个候选，试销成本 ¥${money(selection.totalTrialCost)}`,
      pool: 'selection-budget',
      poolLabel: '试销预算',
      counted: '试销预算（独立）',
      status: !selection.rows.length ? '暂无候选' : needsCheck ? '先核对选品卡' : '计划',
      where: needsCheck ? '执行：先核对预算、起订量与单位；回填：暂无独立回填入口' : '执行：按选品卡小批试销；回填：暂无独立回填入口',
      note: '试销采购是独立预算，不与推广、次日采购相加。',
    });
  }

  if (plan) {
    const totalQuantity = plan.restock.reduce((sum, row) => sum + row.suggestedQuantity, 0);
    const confirmed = plan.restock.reduce((sum, row) => sum + row.confirmedOrders, 0);
    actions.push({
      id: 'restock',
      name: '次日补货',
      node: '库存',
      goal: '补货 · 次日采购',
      products: plan.restock.map(row => row.name).join('、') || '无补货',
      when: `${plan.nextDate} 到货`,
      cost: plan.purchaseAmount,
      estimate: `补货 ${totalQuantity} 盒，含已确认订单 ${confirmed} 单`,
      pool: 'restock-budget',
      poolLabel: '次日采购预算',
      counted: '次日采购预算（独立）',
      status: '计划（采用方案后执行）',
      where: '执行：采用方案后按采购量下单；回填：今日经营回填实际销售额与报损',
      note: '补货需求 = 自然需求 + 已确认订单；预计投放/获客订单不计入。',
    });
  }

  const promotionCost = promotion.allocated;
  const selectionCost = selection?.totalTrialCost ?? 0;
  const restockCost = plan?.purchaseAmount ?? 0;
  const independentCost = money(actions.filter(action => action.pool === 'independent').reduce((sum, action) => sum + action.cost, 0));

  const pools: ActionPoolTotal[] = [
    { pool: 'promotion-budget', label: '推广预算', cost: promotionCost, note: `上限 ¥${promotion.budget}，未使用 ¥${promotion.unspent}。独立预算，不与试销、采购相加。` },
    { pool: 'selection-budget', label: '试销预算', cost: selectionCost, note: selection ? `试销预算 ¥${selection.budget}。独立预算。` : '本次没有试销计划。' },
    { pool: 'restock-budget', label: '次日采购预算', cost: restockCost, note: plan ? `采购预算 ¥${plan.budget}。独立预算。` : '本次没有补货计划。' },
    { pool: 'independent', label: '获客独立估算', cost: independentCost, note: '独立估算，未计入主方案和任何预算；同一场活动（团购、试吃）已在推广预算里算过，不再计。' },
  ];

  const feasibility: FeasibilityNote[] = [];
  const revenueTotal = promotion.byOrderType.reduce((sum, totals) => sum + totals.revenue, 0);
  const value = stockValue(snapshot);
  if (promotion.rows.length && value > 0 && revenueTotal > value) {
    feasibility.push({ level: 'warn', text: `预计投放收入 ¥${money(revenueTotal)} 超过当前在库货值 ¥${money(value)}；库存可能不够，先核对可售批次再投。` });
  }
  const expiry = earliestExpiry(snapshot);
  if (expiry && expiry.daysLeft <= 1 && promotion.rows.some(row => row.orderType === 'group')) {
    feasibility.push({
      level: 'warn',
      text: `${expiry.items}${expiry.daysLeft <= 0 ? '今天' : '明天'}到期（${expiry.date}）；团购一般要提前一天下单，今天下单可能来不及在到期前消化，先用试吃或降价处理。`,
    });
  }
  const orderText = promotion.byOrderType.map(totals => `${totals.label} ${totals.orders} 单`).join(' + ') || '0 单';
  const confirmed = plan ? plan.restock.reduce((sum, row) => sum + row.confirmedOrders, 0) : 0;
  feasibility.push({
    level: 'info',
    text: `预计投放订单（${orderText}）没有计入次日补货需求；补货只用自然需求 + 已确认订单（${confirmed} 单）。要按活动备货，请店主确认后手动调整采购量。`,
  });
  feasibility.push({
    level: 'info',
    text: `已确认订单 ${confirmed} 单在三种需求情景下都不减少；预计投放/获客订单不是已确认订单，不参与补货计算。`,
  });
  if (!promotion.rows.length) {
    feasibility.push({ level: 'info', text: '本次没有渠道排进推广预算，未使用的预算不会自动改投其他渠道。' });
  }

  const independentActions = actions.filter(action => action.pool === 'independent').length;
  const summary = `本次计划：推广 ¥${money(promotionCost)}（上限 ¥${promotion.budget}）＋ 试销 ¥${money(selectionCost)} ＋ 次日补货 ¥${money(restockCost)}；三笔预算各自独立，不相加。获客另有 ${independentActions} 个动作独立估算 ¥${independentCost}，未计入主方案。同一场活动（团购、试吃）只在推广预算里算一次。`;

  return {
    actions, pools, duplicates, feasibility, summary,
    notes: [
      '推广预算、试销预算、次日采购预算是三个独立预算池，页面不相加。',
      '预计活动订单不进入补货需求；补货只含自然需求和已确认订单。',
      '动作的估算结果不构成承诺，执行后回填实际结果。',
    ],
    promotionCost, independentCost, selectionCost, restockCost,
  };
}

/** 给行动单用的订单类型标签（避免页面各自写一套）。 */
export const orderTypeText: Record<OrderType, string> = { retail: '零售单', group: '团购大单' };
