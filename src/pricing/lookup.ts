import { CURRENCY_OF, PriceApiError, searchMarket } from './marketcheck';
import type { CarQuery, Country, Currency, MarketStats } from './marketcheck';

// 价格工具（DESIGN.md 第 7.5 节）：给一辆车，返回卡片上要显示的价格。
// 顺序：缓存 → 所选地区的在售车源 → 另一个国家的在售车源 → AI 估价兜底。

export interface MarketQuote extends MarketStats {
  source: 'market';
  country: Country;
  currency: Currency;
  fetchedAt: number;
}

export interface EstimateQuote {
  source: 'estimate';
  currency: 'USD';
  median: number;
  /** 为什么没有市场价，显示给用户 */
  message: string;
}

export type PriceQuote = MarketQuote | EstimateQuote;

export interface PriceDeps {
  apiKey: string | null;
  region: Country;
  cache: { get(key: string): string | null; set(key: string, value: string): void };
  now?: () => number;
}

/** 少于这个数量的车源，中位数没有参考意义 */
const MIN_LISTINGS = 3;
const CACHE_MS = 24 * 60 * 60 * 1000;

export function estimateQuote(aiEstimateUsd: number, message: string): EstimateQuote {
  return { source: 'estimate', currency: 'USD', median: Math.max(0, aiEstimateUsd), message };
}

export async function lookupPrice(car: CarQuery, aiEstimateUsd: number, deps: PriceDeps): Promise<PriceQuote> {
  const now = deps.now ?? Date.now;
  const estimate = (message: string) => estimateQuote(aiEstimateUsd, message);

  if (!deps.apiKey) return estimate('在设置里填 MarketCheck Key 后可查市场价');
  if (!car.make || !car.model) return estimate('车型不够明确，查不了市场价');

  const years = `${car.yearMin ?? ''}-${car.yearMax ?? ''}`;
  const cacheKey = `price:${deps.region}:${car.make}|${car.model}|${years}`.toLowerCase();

  try {
    const cached = readCache(deps.cache.get(cacheKey), now());
    const quote = cached ? cached.quote : await queryMarkets(deps.apiKey, car, deps.region, now());
    // 没查到也缓存，免得同一辆冷门车反复消耗额度
    if (!cached) deps.cache.set(cacheKey, JSON.stringify({ at: now(), quote }));
    return quote ?? estimate('在售车源太少，没有市场价');
  } catch (e) {
    return estimate(e instanceof PriceApiError ? e.message : '查价失败');
  }
}

async function queryMarkets(apiKey: string, car: CarQuery, region: Country, fetchedAt: number) {
  const countries: Country[] = region === 'ca' ? ['ca', 'us'] : ['us', 'ca'];
  for (const country of countries) {
    const stats = await searchMarket(apiKey, car, country);
    if (stats && stats.count >= MIN_LISTINGS) {
      const quote: MarketQuote = { ...stats, source: 'market', country, currency: CURRENCY_OF[country], fetchedAt };
      return quote;
    }
  }
  return null;
}

function readCache(text: string | null, now: number): { quote: MarketQuote | null } | null {
  if (!text) return null;
  try {
    const entry = JSON.parse(text) as { at: number; quote: MarketQuote | null };
    return now - entry.at < CACHE_MS ? { quote: entry.quote } : null;
  } catch {
    return null;
  }
}
