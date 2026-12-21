import type { CollectedCar } from './collection';
import { carBlock, exportFileName, PAGE_END, pageStart } from './export-page';

// 网页预览直接下载，仅供开发调试。

export async function exportCollection(cars: CollectedCar[]): Promise<void> {
  const now = Date.now();
  const parts = [pageStart(cars.length, now), ...cars.map((c) => carBlock(c, c.latest.photoUri)), PAGE_END];
  const url = URL.createObjectURL(new Blob(parts, { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(now);
  link.click();
  URL.revokeObjectURL(url);
}
