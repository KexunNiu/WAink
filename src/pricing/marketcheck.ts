// MarketCheck 在售车源接口（DESIGN.md 第 7.5 节）。
// 汇总加拿大 / 美国车商网站上的二手车挂牌，价格是要价，不是成交价。
// 文档：https://docs.marketcheck.com/docs/api/cars/inventory/inventory-search

const ENDPOINT = 'https://api.marketcheck.com/v2/search/car/active';
const TIMEOUT_MS = 10_000;
const LISTING_ROWS = 5;

export type Country = 'ca' | 'us';
export type Currency = 'CAD' | 'USD';

export const CURRENCY_OF: Record<Country, Currency> = { ca: 'CAD', us: 'USD' };

export interface CarQuery {
  make: string;
  model: string;
  yearMin?: number;
  yearMax?: number;
}

export interface MarketListing {
  title: string;
  price: number;
  miles?: number;
  place?: string;
  url?: string;
}

export interface MarketStats {
  /** 有标价的车源数量，中位数就是按这些算的 */
  count: number;
  median: number;
  /** 25% / 75% 分位，去掉两头的离谱价 */
  low: number;
  high: number;
  listings: MarketListing[];
}

export class PriceApiError extends Error {}

interface RawListing {
  heading?: string;
  price?: number;
  miles?: number;
  vdp_url?: string;
  dealer?: { city?: string; state?: string };
}

interface RawResponse {
  num_found?: number;
  listings?: RawListing[];
  stats?: {
    price?: {
      count?: number;
      min?: number;
      max?: number;
      median?: number;
      percentiles?: Record<string, number>;
    };
  };
}

async function request(apiKey: string, params: Record<string, string>): Promise<RawResponse> {
  const query = Object.entries({ api_key: apiKey, ...params })
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${ENDPOINT}?${query}`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new PriceApiError(describeStatus(response.status));
    return (await response.json()) as RawResponse;
  } catch (e) {
    if (e instanceof PriceApiError) throw e;
    // 不带出原始错误：里面可能有完整网址，而 Key 在网址参数里
    throw new PriceApiError(controller.signal.aborted ? '查价超时' : '连不上 MarketCheck');
  } finally {
    clearTimeout(timer);
  }
}

function describeStatus(status: number): string {
  if (status === 401) return 'MarketCheck Key 无效';
  if (status === 403) return '这个 MarketCheck Key 没有查询权限';
  if (status === 429) return '查价太频繁，或本月免费次数已用完';
  return `MarketCheck 返回错误 ${status}`;
}

/** 查一个国家的在售二手车价格；没有带标价的车源时返回 null。消耗 1 次额度。 */
export async function searchMarket(apiKey: string, car: CarQuery, country: Country): Promise<MarketStats | null> {
  const params: Record<string, string> = {
    country,
    car_type: 'used',
    make: car.make,
    model: car.model,
    dedup: 'true',
    stats: 'price',
    rows: String(LISTING_ROWS),
  };
  if (car.yearMin && car.yearMax) params.year_range = `${car.yearMin}-${car.yearMax}`;

  const data = await request(apiKey, params);
  const price = data.stats?.price;
  const count = price?.count ?? 0;
  const median = price?.median ?? percentile(price?.percentiles, 50);
  if (!price || count < 1 || !isPrice(median)) return null;

  return {
    count,
    median,
    low: percentile(price.percentiles, 25) ?? price.min ?? median,
    high: percentile(price.percentiles, 75) ?? price.max ?? median,
    listings: (data.listings ?? []).flatMap(toListing),
  };
}

/** 测试 Key：查一次最常见的车，成功返回车源数量。消耗 1 次额度。 */
export async function testMarketKey(apiKey: string, country: Country): Promise<number> {
  const data = await request(apiKey, { country, car_type: 'used', make: 'Toyota', rows: '0' });
  return data.num_found ?? 0;
}

function isPrice(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** 分位的键可能是 "25" 也可能是 "25.0"，按数值找 */
function percentile(table: Record<string, number> | undefined, p: number): number | undefined {
  const hit = Object.entries(table ?? {}).find(([key]) => Number(key) === p)?.[1];
  return isPrice(hit) ? hit : undefined;
}

function toListing(raw: RawListing): MarketListing[] {
  if (!isPrice(raw.price)) return [];
  const place = [raw.dealer?.city, raw.dealer?.state].filter(Boolean).join(', ');
  return [
    {
      title: raw.heading ?? '',
      price: raw.price,
      miles: typeof raw.miles === 'number' ? raw.miles : undefined,
      place: place || undefined,
      url: raw.vdp_url && /^https?:\/\//i.test(raw.vdp_url) ? raw.vdp_url : undefined,
    },
  ];
}
