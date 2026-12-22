import { offsetDate } from '../lib/demo.js';
import type { TrialWeather, WeatherDay } from '../lib/shenzhenSeason.js';

export const SHENZHEN_WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=22.5431&longitude=114.0579&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Asia%2FShanghai&past_days=3&forecast_days=3';
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const number = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export function parseShenzhenWeather(payload: unknown, date: string, fetchedAt: string): TrialWeather | null {
  if (!datePattern.test(date) || !Number.isFinite(Date.parse(date)) || !payload || typeof payload !== 'object' || !('daily' in payload)) return null;
  const daily = payload.daily as Record<string, unknown> | null;
  if (!daily) return null;
  const [dates, highs, lows, rain] = [daily.time, daily.temperature_2m_max, daily.temperature_2m_min, daily.precipitation_sum];
  if (!Array.isArray(dates) || !Array.isArray(highs) || !Array.isArray(lows) || !Array.isArray(rain)) return null;
  const window: WeatherDay[] = [];
  for (let offset = -3; offset < 3; offset++) {
    const day = offsetDate(date, offset);
    const i = dates.indexOf(day);
    const [maxC, minC, precipitationMm] = [highs[i], lows[i], rain[i]];
    if (i < 0 || !number(maxC) || !number(minC) || !number(precipitationMm) || maxC < minC || precipitationMm < 0) return null;
    window.push({ date: day, maxC, minC, precipitationMm });
  }
  return { date, fetchedAt, recent: window.slice(0, 3), forecast: window.slice(3) };
}

let cached: { date: string; expiresAt: number; promise: Promise<TrialWeather | null> } | undefined;

export function getShenzhenTrialWeather(date: string): Promise<TrialWeather | null> {
  if (cached?.date === date && cached.expiresAt > Date.now()) return cached.promise;
  const request = { date, expiresAt: Date.now() + 15 * 60_000, promise: Promise.resolve<TrialWeather | null>(null) };
  request.promise = (async () => {
    try {
      const response = await fetch(SHENZHEN_WEATHER_URL, { signal: AbortSignal.timeout(2500) });
      return response.ok ? parseShenzhenWeather(await response.json(), date, new Date().toISOString()) : null;
    } catch {
      return null;
    }
  })().then(value => {
    if (!value) request.expiresAt = Date.now() + 30_000;
    return value;
  });
  cached = request;
  return request.promise;
}
