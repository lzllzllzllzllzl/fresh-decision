import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoSnapshot, offsetDate } from '../src/lib/demo';
import { recommendAssortment, staticChainConfig } from '../src/lib/chain';
import {
  evidenceFromScoreRows,
  mergeSeasonEvidence,
  seasonForDate,
  seasonScoreRows,
  staticSeasonEvidence,
  trialWeatherAdjustment,
  type TrialWeather,
} from '../src/lib/shenzhenSeason';
import { parseShenzhenWeather } from '../src/server/shenzhenWeather';

const snapshot = createDemoSnapshot();
const winterSnapshot = { ...snapshot, store: { ...snapshot.store, date: '2026-12-22' } };
const config = staticChainConfig();

function weatherFixture(maxC: number, minC = 10, precipitationMm = 0): TrialWeather {
  const days = Array.from({ length: 6 }, (_, index) => ({
    date: offsetDate('2026-12-22', index - 3),
    maxC,
    minC,
    precipitationMm,
  }));
  return { date: '2026-12-22', fetchedAt: '2026-12-22T02:00:00.000Z', recent: days.slice(0, 3), forecast: days.slice(3) };
}

test('15 种水果都有四季映射，其中 12 种参与试销排序', () => {
  const rows = seasonScoreRows();
  assert.equal(rows.length, 15);
  assert.equal(rows.filter(row => row.trialCandidate).length, 12);
  assert.deepEqual(rows.filter(row => !row.trialCandidate).map(row => row.id).sort(), ['blueberry', 'cherry', 'tomato']);
  for (const row of rows) {
    for (const score of [row.spring, row.summer, row.autumn, row.winter]) assert.ok(score >= 0 && score <= 100, row.name);
    assert.ok(row.source && row.sourceUrl.startsWith('https://') && row.basis, row.name);
  }
});

test('季节按月份划分，边界月份不会落错季', () => {
  assert.equal(seasonForDate('2026-01-01'), 'winter');
  assert.equal(seasonForDate('2026-02-28'), 'winter');
  assert.equal(seasonForDate('2026-03-01'), 'spring');
  assert.equal(seasonForDate('2026-05-31'), 'spring');
  assert.equal(seasonForDate('2026-06-01'), 'summer');
  assert.equal(seasonForDate('2026-08-31'), 'summer');
  assert.equal(seasonForDate('2026-09-01'), 'autumn');
  assert.equal(seasonForDate('2026-11-30'), 'autumn');
  assert.equal(seasonForDate('2026-12-01'), 'winter');
});

test('冬季试销按季节 75% + 本店经营 25% + 天气调整排序，完整排名和公式一致', () => {
  const cold = weatherFixture(18);
  const plan = recommendAssortment(winterSnapshot, config, {
    budget: 800, limit: 12, seasonEvidence: staticSeasonEvidence(), seasonSource: 'neon', weather: cold,
  });
  assert.equal(plan.season.season, 'winter');
  assert.equal(plan.season.seasonSource, 'neon');
  assert.equal(plan.season.weather?.date, '2026-12-22');
  assert.equal(plan.ranking.length, 12);
  assert.ok(plan.ranking.every((row, index) => row.rank === index + 1 && row.mapped));
  assert.equal(plan.ranking[0].id, 'orange');
  for (const item of plan.ranking) {
    const expected = Math.round(((item.seasonScore ?? 0) * 0.75 + item.storeScore * 0.25 + item.weatherPoints) * 100) / 100;
    assert.equal(item.priorityScore, expected, item.name);
    assert.ok(item.priorityScore !== null && item.priorityScore <= 100 && item.priorityScore >= 0, item.name);
  }
  // 偏凉天气只下调有温度敏感度的品类，短保品在没有高温/降雨时不额外扣分。
  const lemon = plan.ranking.find(row => row.id === 'lemon')!;
  const strawberry = plan.ranking.find(row => row.id === 'strawberry')!;
  assert.equal(lemon.weatherPoints, -4);
  assert.equal(strawberry.weatherPoints, 0);
  assert.ok(plan.rows.every(row => row.rank >= 1 && row.reason.includes('优先级第')));
});

test('修改季节分表的一行会改变优先级，证明推荐读的是表里的数值', () => {
  const base = staticSeasonEvidence();
  const changed = { ...base, orange: { ...base.orange, scores: { ...base.orange.scores, winter: 10 } } };
  const cold = weatherFixture(18);
  const before = recommendAssortment(winterSnapshot, config, { budget: 800, limit: 4, seasonEvidence: base, seasonSource: 'neon', weather: cold });
  const after = recommendAssortment(winterSnapshot, config, { budget: 800, limit: 4, seasonEvidence: changed, seasonSource: 'neon', weather: cold });
  assert.equal(before.ranking[0].id, 'orange');
  assert.notEqual(after.ranking[0].id, 'orange');
  const orangeAfter = after.ranking.find(row => row.id === 'orange')!;
  assert.equal(orangeAfter.seasonScore, 10);
  assert.ok(orangeAfter.rank! > 1);
});

test('连续高温或明显降雨会下调短保品，天气缺失时不编造调整', () => {
  const hotWet = weatherFixture(31, 24, 6);
  const adjusted = trialWeatherAdjustment('strawberry', true, hotWet);
  assert.equal(adjusted.points, -5);
  assert.ok(adjusted.reasons.some(reason => reason.includes('短保')));
  assert.equal(trialWeatherAdjustment('strawberry', true, null).points, 0);

  const plan = recommendAssortment(winterSnapshot, config, { budget: 300, seasonEvidence: staticSeasonEvidence(), seasonSource: 'neon', weather: null });
  assert.ok(plan.ranking.every(row => row.weatherPoints === 0));
  assert.ok(plan.warnings.some(warning => warning.includes('实时天气未取到')));
});

test('表行校验：坏分数或空来源不会覆盖静态映射，部分行可以覆盖', () => {
  const rows = seasonScoreRows();
  const broken = rows.map(row => row.id === 'orange' ? { ...row, winter: 150 } : row);
  const merged = mergeSeasonEvidence(broken);
  assert.equal(merged.loaded, 14);
  assert.equal(merged.evidence.orange.scores.winter, 98);
  assert.equal(evidenceFromScoreRows([{ ...rows.find(row => row.id === 'apple')!, source: '' }]).apple, undefined);
});

test('天气响应按日期取近 3 天和未来 3 天，缺日期或数值非法时返回空', () => {
  const dates = Array.from({ length: 6 }, (_, index) => offsetDate('2026-12-22', index - 3));
  const payload = {
    daily: {
      time: dates,
      temperature_2m_max: [16.7, 13.1, 14.5, 19.9, 24.6, 23.7],
      temperature_2m_min: [10.1, 6.7, 5.9, 10.3, 16.2, 16],
      precipitation_sum: [3.1, 4.1, 0, 0, 0, 0],
    },
  };
  const parsed = parseShenzhenWeather(payload, '2026-12-22', '2026-12-22T02:00:00.000Z');
  assert.ok(parsed);
  assert.deepEqual(parsed.recent.map(day => day.date), ['2026-12-19', '2026-12-20', '2026-12-21']);
  assert.deepEqual(parsed.forecast.map(day => day.date), ['2026-12-22', '2026-12-23', '2026-12-24']);
  assert.equal(parsed.forecast[1].maxC, 24.6);
  assert.equal(parseShenzhenWeather({ daily: { ...payload.daily, time: dates.slice(1) } }, '2026-12-22', 'x'), null);
  assert.equal(parseShenzhenWeather({ daily: { ...payload.daily, temperature_2m_max: [16, 13, 14, 19, 20] } }, '2026-12-22', 'x'), null);
  assert.equal(parseShenzhenWeather({}, '2026-12-22', 'x'), null);
});
