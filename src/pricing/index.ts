import { lookupPrice, type PriceQuote } from './lookup';

import type { RawRecognition } from '@/ai/schema';
import { getApiKey } from '@/settings/keys';
import { getRegion, priceCache } from '@/settings/preferences';

export type { PriceQuote } from './lookup';

/** 给识别结果查价。不会抛错，查不到就退回 AI 估价。 */
export async function priceFor(raw: RawRecognition): Promise<PriceQuote> {
  const validYears = raw.year_min > 1900 && raw.year_max >= raw.year_min;
  return lookupPrice(
    {
      make: raw.listing_make.trim(),
      model: raw.listing_model.trim(),
      ...(validYears && { yearMin: Math.round(raw.year_min), yearMax: Math.round(raw.year_max) }),
    },
    raw.estimated_value_usd,
    { apiKey: await getApiKey('marketcheck').catch(() => null), region: getRegion(), cache: priceCache },
  );
}
