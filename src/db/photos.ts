import { Directory, File, Paths } from 'expo-file-system';

// 扫描照片存在 app 私有目录。数据库只记文件名：iOS 更新 app 后目录的绝对路径会变。

const folder = () => new Directory(Paths.document, 'scans');

/** 把照片从缓存复制到私有目录，返回写进数据库的文件名 */
export async function storePhoto(uri: string): Promise<string> {
  const dir = folder();
  dir.create({ intermediates: true, idempotent: true });
  const name = `${Date.now()}.jpg`;
  await new File(uri).copy(new File(dir, name));
  return name;
}

export function photoUri(name: string): string {
  return new File(folder(), name).uri;
}

export function removeAllPhotos() {
  const dir = folder();
  if (dir.exists) dir.delete();
}

export function removePhoto(name: string) {
  const file = new File(folder(), name);
  if (file.exists) file.delete();
}
