import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { CollectedCar } from './collection';
import { carBlock, exportFileName, PAGE_END, pageStart } from './export-page';

/** 把图鉴写成一个网页文件，再打开系统分享面板让用户决定存到哪 */
export async function exportCollection(cars: CollectedCar[]): Promise<void> {
  const now = Date.now();
  // 放缓存目录，每次先清掉上次导出的
  const dir = new Directory(Paths.cache, 'export');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });

  const file = new File(dir, exportFileName(now));
  file.create();
  await file.write(pageStart(cars.length, now));
  for (const car of cars) {
    const photo = await new File(car.latest.photoUri).base64().catch(() => null);
    await file.write(carBlock(car, photo && `data:image/jpeg;base64,${photo}`), { append: true });
  }
  await file.write(PAGE_END, { append: true });
  await Sharing.shareAsync(file.uri, { mimeType: 'text/html', UTI: 'public.html', dialogTitle: '导出图鉴' });
}
