import { fruitCatalog } from './fruitCatalog.js';

/** 深圳零售首轮试销：产地上市与供应窗口的人工映射，不是销量、概率或门店实测。 */
export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type FruitSeason = typeof SEASONS[number];
export const seasonLabels: Record<FruitSeason, string> = { spring: '春季', summer: '夏季', autumn: '秋季', winter: '冬季' };
export const TRIAL_CITY = '深圳';
export const SEASON_WEIGHT = 0.75;
export const WEATHER_MAX_POINTS = 8;

export function seasonForDate(date: string): FruitSeason {
  const month = Number(date.slice(5, 7));
  if (!Number.isInteger(month) || month < 1 || month > 12) return 'winter';
  return month >= 3 && month <= 11 ? SEASONS[Math.floor((month - 3) / 3)] : 'winter';
}

export const shenzhenRetailReport = {
  title: '深圳市发改委｜2026 年 11 月重要食品价格监测月报',
  url: 'https://fgw.sz.gov.cn/zwgk/zdlyxxgkzl/zyspjgjcyb/content/post_13117772.html',
  period: '2026-11',
  // 元/500 克；都是监测品类均价，不能直接与包装规格的定价对比，也不参与打分。
  fruit: {
    orange: { category: '橙子', pricePer500g: 5.68 },
    apple: { category: '苹果', pricePer500g: 7.85 },
    banana: { category: '香蕉', pricePer500g: 4.27 },
    grape: { category: '葡萄', pricePer500g: 12.37 },
    pear: { category: '梨', pricePer500g: 5.61 },
    watermelon: { category: '西瓜', pricePer500g: 4.13 },
  },
};

export type SupplyEvidence = {
  scores: Record<FruitSeason, number>;
  source: string;
  url: string;
  basis: string;
  /** 冷凉、炎热时按经营规则调整的分数幅度，属于假设，并非实测需求弹性。 */
  temperatureSensitivity: number;
};

export type SeasonEvidenceMap = Record<string, SupplyEvidence>;

/** 数据底表与 Neon 表的一行；四个分数是深圳当季供给优先级，不是销量或概率。 */
export type SeasonScoreRow = {
  id: string;
  name: string;
  category: string;
  trialCandidate: boolean;
  spring: number;
  summer: number;
  autumn: number;
  winter: number;
  temperatureSensitivity: number;
  source: string;
  sourceUrl: string;
  basis: string;
};

const entry = (spring: number, summer: number, autumn: number, winter: number, source: string, url: string, basis: string, temperatureSensitivity = 0): SupplyEvidence =>
  ({ scores: { spring, summer, autumn, winter }, source, url, basis, temperatureSensitivity });

export const shenzhenFruitSeason = {
  blueberry: entry(92, 66, 68, 94, '云南省农业农村厅', 'https://nync.yn.gov.cn/ynkx/202610/t20261019_4351440.html', '云南 2026–27 新产季 10 月启动，常见错峰上市窗口为 11 月至次年 6 月。'),
  cherry: entry(54, 75, 62, 96, '南方+｜车厘子抵深', 'https://www.nfnews.com/content/5yppgL0Oyp.html', '2026–27 产季首批空运智利车厘子 11 月抵深；进口旺季作为冬季供给依据。夏季分包含国产樱桃替代货源的保守假设。'),
  tomato: entry(88, 58, 63, 92, '东莞市农业农村局', 'https://nyncj.dg.gov.cn/zixun/snkd/content/post_4620471.html', '东莞沙田冬季已有圣女果供应，报道中的基地预计可采至次年 4 月。'),
  mango: entry(83, 94, 61, 43, '雷州市人民政府', 'https://www.leizhou.gov.cn/zjlztd/gkmlpt/content/1/1114/mpost_1114401.html', '广东雷州覃斗芒果 5 月可出售，春末至夏季作为华南货源窗口；其余季节可能有异地供应。', 3),
  banana: entry(74, 87, 88, 79, '央广网｜采访香蕉产业专家', 'https://food.cnr.cn/gstj/20260203/t20260203_527514340.shtml', '广东主供 7–10 月，海南、广西、云南等产区错峰接续，冬季仍有异地供应。'),
  apple: entry(72, 66, 97, 87, '陕西省农业农村厅', 'https://nynct.shaanxi.gov.cn/xxgk/gknr/zc/twj/202211/t20221130_2756679.html', '陕西红富士主要在 10 月采收，技术规范区分冷库、气调贮藏和鲜食采收，入冬可参考存储供应。'),
  grape: entry(65, 94, 89, 76, '东莞市地方标准 DB4419/T 14—2024', 'https://dbba.sacinfo.org.cn/portal/download/5bb64eac259c74d513643a0daf6f93fcec9d4fb69c16ab6f06a788e6d4632e34', '东莞设施生产规程列出 6 月下旬至 7 月及 12 月中下旬的成熟窗口；冬季为设施补充供给。', 2),
  orange: entry(70, 49, 82, 98, '江西省农业农村厅', 'https://nync.jiangxi.gov.cn/jxsnynct/qsxxlb/content/content_2108819986475188224.html', '2026 产季赣南脐橙（纽荷尔）11 月 6 日开摘；深圳 11 月月报同时确认柑橘集中上市、到货量增加。'),
  pear: entry(60, 52, 96, 77, '青岛市农业农村局', 'https://nw.qingdao.gov.cn/zfxxgk_zfbm/fdzdgknr_zfbm/gzdt_zfbm/202609/t20260924_10740690.shtml', '2026 年 9 月平度秋月梨集中采收；冬季按外埠及储运供货保守给分，核对实际到货。'),
  kiwi: entry(57, 54, 95, 78, '周至县人民政府', 'https://www.zhouzhi.gov.cn/xwzx/gsgg/1954721056022913026.html', '周至徐香等中晚熟猕猴桃在 9 月底至 10 月中旬陆续采收；冬季是采后货源参考。'),
  strawberry: entry(85, 43, 58, 97, '东莞市农业农村局｜2026-12-16', 'https://nyncj.dg.gov.cn/zixun/snkd/content/post_4620471.html', '东莞沙田草莓 11 月底上市，采摘延续至次年 3 月中旬。近产区在季；短保仍需少进。'),
  dragonfruit: entry(49, 88, 93, 68, '清远市清新区人民政府', 'https://www.qingxin.gov.cn/qyqxjt/gkmlpt/content/2/2175/mpost_2175939.html', '广东清远红心火龙果 6 月底陆续上市，报道中的基地采摘可延至次年 1 月；冬季按尾季处理。', 3),
  lemon: entry(90, 91, 72, 70, '梅州市梅县区人民政府', 'https://www.gdmx.gov.cn/zwgk/gzdt/xzdt/content/post_2642248.html', '梅县香水柠檬可四季结果，报道中的基地丰产期是 4–7 月；冬季仍可供货。', 4),
  pineapple: entry(95, 73, 57, 55, '海南省农业农村厅', 'https://agri.hainan.gov.cn/hnsnyt/ywdt/zwdt/202404/t20240418_3649201.html', '海南临高金钻凤梨主要在 3–5 月上市；作为店内凤梨的品类参考。', 3),
  watermelon: entry(77, 98, 63, 43, '广东省农业农村厅', 'https://dara.gd.gov.cn/ywdt/snxxlb/content/mpost_4935333.html', '广东河源 7 月有大棚麒麟小西瓜集中上市；春季有珠三角错峰种植，冬季无同等近产区依据。', 6),
} satisfies Record<string, SupplyEvidence>;

export function fruitSupplyEvidence(id: string): SupplyEvidence | undefined {
  return Object.hasOwn(shenzhenFruitSeason, id) ? shenzhenFruitSeason[id as keyof typeof shenzhenFruitSeason] : undefined;
}

export function staticSeasonEvidence(): SeasonEvidenceMap {
  return shenzhenFruitSeason;
}

/** 按折纸品类库生成 15 行映射；在售 3 种标为不参与试销排序，迁移和测试共用这一份。 */
export function seasonScoreRows(): SeasonScoreRow[] {
  return fruitCatalog.map(fruit => {
    const evidence = fruitSupplyEvidence(fruit.id);
    if (!evidence) throw new Error(`水果 ${fruit.name}（${fruit.id}）缺少季节映射`);
    return {
      id: fruit.id,
      name: fruit.name,
      category: fruit.category,
      trialCandidate: !fruit.active,
      spring: evidence.scores.spring,
      summer: evidence.scores.summer,
      autumn: evidence.scores.autumn,
      winter: evidence.scores.winter,
      temperatureSensitivity: evidence.temperatureSensitivity,
      source: evidence.source,
      sourceUrl: evidence.url,
      basis: evidence.basis,
    };
  });
}

const validScore = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
const nonEmpty = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** 只接受字段完整的行；坏行跳过，由调用方保留静态回退值并在警告里说明。 */
export function evidenceFromScoreRows(rows: SeasonScoreRow[]): SeasonEvidenceMap {
  const evidence: SeasonEvidenceMap = {};
  for (const row of rows) {
    if (!nonEmpty(row.id) || !nonEmpty(row.source) || !nonEmpty(row.sourceUrl) || !nonEmpty(row.basis)) continue;
    if (![row.spring, row.summer, row.autumn, row.winter].every(validScore)) continue;
    if (typeof row.temperatureSensitivity !== 'number' || !Number.isFinite(row.temperatureSensitivity)) continue;
    evidence[row.id] = {
      scores: { spring: row.spring, summer: row.summer, autumn: row.autumn, winter: row.winter },
      source: row.source.trim(),
      url: row.sourceUrl.trim(),
      basis: row.basis.trim(),
      temperatureSensitivity: Math.max(0, Math.min(20, Math.round(row.temperatureSensitivity))),
    };
  }
  return evidence;
}

/** 表里的有效行覆盖静态映射；表缺行时仍保留静态值，不会让某个候选凭空消失。 */
export function mergeSeasonEvidence(rows: SeasonScoreRow[]): { evidence: SeasonEvidenceMap; loaded: number } {
  const fromTable = evidenceFromScoreRows(rows);
  return { evidence: { ...shenzhenFruitSeason, ...fromTable }, loaded: Object.keys(fromTable).length };
}

export type WeatherDay = { date: string; maxC: number; minC: number; precipitationMm: number };
export type TrialWeather = { date: string; fetchedAt: string; recent: WeatherDay[]; forecast: WeatherDay[] };
export const trialWeatherSource = { title: 'Open-Meteo｜深圳市区天气', url: 'https://open-meteo.com/en/docs' };

export function trialWeatherAdjustment(id: string, perishable: boolean, weather: TrialWeather | null, tableSensitivity?: number): { points: number; reasons: string[] } {
  if (!weather) return { points: 0, reasons: [] };
  const window = [...weather.recent, ...weather.forecast];
  const avgMax = window.reduce((sum, day) => sum + day.maxC, 0) / Math.max(1, window.length);
  const sensitivity = tableSensitivity ?? fruitSupplyEvidence(id)?.temperatureSensitivity ?? 0;
  const temperature = avgMax >= 28 ? sensitivity : avgMax <= 22 && sensitivity > 0 ? -sensitivity : 0;
  const stressesShortShelfLife = perishable && weather.forecast.filter(day => day.maxC >= 30 || day.precipitationMm >= 5).length >= 2;
  const reasons = [
    temperature > 0 ? '连续偏暖，切果或冷饮搭配适度加分' : temperature < 0 ? '近期偏凉，切果或冷饮搭配往后排' : '',
    stressesShortShelfLife ? '未来三天有至少两天高温或明显降雨，短保品谨慎' : '',
  ].filter(Boolean);
  return { points: Math.max(-WEATHER_MAX_POINTS, Math.min(WEATHER_MAX_POINTS, temperature - (stressesShortShelfLife ? 5 : 0))), reasons };
}
