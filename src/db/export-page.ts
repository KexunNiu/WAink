import type { CollectedCar } from './collection';

import { carName, formatMoney } from '@/game/stats';
import { Colors, Rarity } from '@/theme';

// 导出的网页。分段生成，照片多时不用一次全放进内存。

/** 车名来自 AI 或手动输入，写进网页前要转义 */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

const date = (time: number) => new Date(time).toLocaleDateString('zh-CN');

export function pageStart(count: number, now: number): string {
  return `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>WAink 图鉴</title><style>
body{margin:0;padding:24px;background:${Colors.background};color:${Colors.text};font-family:system-ui,sans-serif}
h1{margin:0;font-style:italic;letter-spacing:3px}h1 b{color:${Colors.neonPink}}p{margin:4px 0;color:${Colors.textMuted};font-size:13px}
main{display:grid;gap:16px;margin-top:24px;grid-template-columns:repeat(auto-fill,minmax(240px,1fr))}
article{background:${Colors.card};border:1px solid ${Colors.cardBorder};border-top:4px solid;border-radius:12px;overflow:hidden}
img{display:block;width:100%;aspect-ratio:4/3;object-fit:cover}div{padding:12px}h2{margin:0;font-size:17px}strong{color:${Colors.scanGreen}}
</style></head><body><h1>WA<b>i</b>NK</h1><p>${count} 款车型 · 导出于 ${date(now)}</p><main>
`;
}

export function carBlock(car: CollectedCar, photo: string | null): string {
  const { raw, price, rarity } = car.latest;
  const { label, color } = Rarity[rarity];
  const meta = [label, raw.year_range, raw.body_type, raw.color].filter(Boolean).join(' · ');
  const priceNote = price.source === 'estimate' ? 'AI 估价' : '市场价';
  return `<article style="border-top-color:${color}">${photo ? `<img alt="" src="${escapeHtml(photo)}">` : ''}<div>
<h2>${escapeHtml(carName(raw))}</h2><p>${escapeHtml(meta)}</p>
<p>${priceNote} <strong>${formatMoney(price.median, price.currency)}</strong></p>
<p>扫描 ${car.scanCount} 次 · 首次 ${date(car.firstScannedAt)}</p></div></article>
`;
}

export const PAGE_END = '</main></body></html>\n';

export function exportFileName(now: number): string {
  return `waink-${new Date(now).toLocaleDateString('sv-SE')}.html`;
}
