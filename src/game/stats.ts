import type { Currency } from '@/pricing/marketcheck';
import type { RarityId } from '@/theme';

// 卡片字段规则（DESIGN.md 第 6 节）

// 只用来给稀有度分档和排序，不用于显示价格，所以固定值就够了
const USD_PER: Record<Currency, number> = { USD: 1, CAD: 0.72 };

export function usdValue(value: number, currency: Currency): number {
  return value * USD_PER[currency];
}

/** 按价格分稀有度，经典 / 限量车升一档 */
export function rarityFor(value: number, currency: Currency, classicOrLimited: boolean): RarityId {
  const usd = usdValue(value, currency);
  const tiers: RarityId[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  let index = usd < 15_000 ? 0 : usd < 40_000 ? 1 : usd < 90_000 ? 2 : usd < 250_000 ? 3 : 4;
  if (classicOrLimited) index = Math.min(index + 1, tiers.length - 1);
  return tiers[index];
}

export function formatMoney(value: number, currency: Currency): string {
  return `${currency === 'CAD' ? 'C$' : 'US$'}${Math.round(value).toLocaleString('en-US')}`;
}

/** 上牌费：价格的 4%，取整到 10 */
export function registerCost(value: number): number {
  return Math.round((value * 0.04) / 10) * 10;
}

/** 显示用的车名；AI 偶尔认出是车但说不出型号 */
export function carName({ make, model }: { make: string; model: string }): string {
  return `${make} ${model}`.trim() || '未知车型';
}

export function clampLevel(value: number, max: number): number {
  return Math.min(max, Math.max(1, Math.round(value) || 1));
}

export const SECURITY_LABELS = ['BASIC', 'STANDARD', 'ENHANCED', 'ADVANCED', 'ELITE'] as const;

/** 安保 ≥ 4 一定有追踪器，其余按车型哈希有 20% 概率：同一车型每次结果一致 */
export function hasTracker(make: string, model: string, security: number): boolean {
  return security >= 4 || hash(`${make}|${model}`.toLowerCase()) % 100 < 20;
}

export type Access = 'LOCKED' | 'UNLOCKED';

/** 车门状态每次扫描随机，纯氛围 */
export function rollAccess(): Access {
  return Math.random() < 0.85 ? 'LOCKED' : 'UNLOCKED';
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
