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

/** 读写一个 JSON 设置项；没有或内容损坏时返回 null */
export function readJson<T>(key: string): T | null {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(`waink.${key}`) ?? 'null') as T | null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown) {
  localStorage.setItem(`waink.${key}`, JSON.stringify(value));
}
