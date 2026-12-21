import './install-storage';

import type { Country } from '@/pricing/marketcheck';

// 不敏感的设置和缓存放在 localStorage（手机上由 expo-sqlite 提供）。Key 不放这里，见 keys.ts。

const REGION_KEY = 'waink.region';

export function getRegion(): Country {
  return globalThis.localStorage?.getItem(REGION_KEY) === 'us' ? 'us' : 'ca';
}

export function setRegion(region: Country) {
  localStorage.setItem(REGION_KEY, region);
}

export const priceCache = {
  get: (key: string) => localStorage.getItem(`waink.${key}`),
  set: (key: string, value: string) => localStorage.setItem(`waink.${key}`, value),
};
