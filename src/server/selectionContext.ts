import { getShenzhenTrialWeather } from './shenzhenWeather.js';
import { readFruitSeasonScores } from './db.js';
import type { SeasonEvidenceMap, TrialWeather } from '../lib/shenzhenSeason.js';

export type SelectionContext = {
  seasonEvidence: SeasonEvidenceMap;
  seasonSource: 'neon' | 'static';
  weather: TrialWeather | null;
};

/** 试销推荐共用的外部输入：Neon 季节分表 + 深圳近 3 天与未来 3 天天气；任一失败都有明确回退。 */
export async function loadSelectionContext(date: string): Promise<SelectionContext> {
  const [scores, weather] = await Promise.all([
    readFruitSeasonScores(),
    getShenzhenTrialWeather(date),
  ]);
  return { seasonEvidence: scores.evidence, seasonSource: scores.source, weather };
}
