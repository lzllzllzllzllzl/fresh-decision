import type { ActionRecord } from './types.js';

const money = (value: number) => value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface ActualFields {
  revenue: number | null;
  waste: number | null;
  /** 执行偏差：实际做了什么、和方案哪里不同。 */
  actions: string;
  /** 外部因素：天气、活动、施工等。 */
  external: string;
  /** 旧记录只有一段备注。 */
  legacyNote: string;
}

/** 回填内容：新记录分“执行偏差”和“外部因素”，旧记录只有一段备注，兼容显示。 */
export function actualFields(record: ActionRecord): ActualFields {
  const actuals = record.actuals;
  return {
    revenue: actuals?.revenue ?? null,
    waste: actuals?.waste ?? null,
    actions: actuals?.actions ?? '',
    external: actuals?.external ?? '',
    legacyNote: actuals?.note ?? '',
  };
}

/**
 * 待核对项：只回填总收入时，单品销量、库存和因果都不能自动推断。
 * 页面把“还缺什么”列出来，而不是用一段复盘文字盖过去。
 */
export function pendingItems(record: ActionRecord): string[] {
  if (!record.actuals) return ['还没有回填实际结果'];
  const fields = actualFields(record);
  const items = ['单品销量：当前只回填了总额，不能拆到品类或批次'];
  if (!fields.actions && !fields.legacyNote) items.push('执行偏差：没有记录实际做了什么');
  if (!fields.external) items.push('外部因素：没有记录天气、活动、施工等');
  if ((fields.waste ?? 0) > 0) items.push('报损批次：需要现场核对是哪些批次');
  return items;
}

export interface NextRound {
  /** 将采用哪些实际数据。 */
  uses: string[];
  scenario: ActionRecord['scenario'];
  demandLevel: ActionRecord['plan']['demandLevel'];
  budget: number;
  bufferPct: number;
  note: string;
}

/** 下一轮确认：将采用哪些实际数据、哪些情景参数；不改动历史记录，也不从总额推断单品结果。 */
export function nextRound(record: ActionRecord): NextRound {
  const fields = actualFields(record);
  return {
    uses: [
      `实际销售额 ¥${money(fields.revenue ?? 0)}`,
      `实际报损 ${fields.waste ?? 0} 盒`,
      `执行偏差：${fields.actions || fields.legacyNote || '未填写'}`,
      `外部因素：${fields.external || '未填写'}`,
    ],
    scenario: record.scenario,
    demandLevel: record.plan.demandLevel,
    budget: record.plan.budget,
    bufferPct: record.plan.bufferPct ?? 0.08,
    note: '不会改动这条历史记录，也不会从总额推断单品销量、库存或因果。',
  };
}
