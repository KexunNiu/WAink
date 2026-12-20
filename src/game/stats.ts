import type { RarityId } from '@/theme';

// 卡片字段规则（DESIGN.md 第 6 节）

/** 按估价分稀有度，经典 / 限量车升一档 */
export function rarityFor(valueUsd: number, classicOrLimited: boolean): RarityId {
  const tiers: RarityId[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  let index =
    valueUsd < 15_000 ? 0 : valueUsd < 40_000 ? 1 : valueUsd < 90_000 ? 2 : valueUsd < 250_000 ? 3 : 4;
  if (classicOrLimited) index = Math.min(index + 1, tiers.length - 1);
  return tiers[index];
}

export function formatUsd(value: number): string {
  return `$${Math.round(value).toLocaleString('en-US')}`;
}
