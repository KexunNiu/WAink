// 网页预览没有文件系统，直接把图片地址存进数据库，仅供开发调试。

export async function storePhoto(uri: string): Promise<string> {
  return uri;
}

export function photoUri(name: string): string {
  return name;
}

export function removePhoto(_name: string) {}

export function removeAllPhotos() {}
