import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** 压缩后发给 AI 的图片（DESIGN.md 第 2 节：长边 1024px、JPEG 0.7） */
export interface CompressedPhoto {
  uri: string;
  base64: string;
  width: number;
  height: number;
  /** base64 解码后的大约字节数 */
  bytes: number;
}

const MAX_EDGE = 1024;
const JPEG_QUALITY = 0.7;

export async function compressPhoto(photo: { uri: string; width: number; height: number }): Promise<CompressedPhoto> {
  const landscape = photo.width >= photo.height;
  const longEdge = landscape ? photo.width : photo.height;

  const context = ImageManipulator.manipulate(photo.uri);
  if (longEdge > MAX_EDGE) {
    context.resize(landscape ? { width: MAX_EDGE } : { height: MAX_EDGE });
  }
  const image = await context.renderAsync();
  const result = await image.saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG, base64: true });

  const base64 = result.base64 ?? '';
  return {
    uri: result.uri,
    base64,
    width: result.width,
    height: result.height,
    bytes: Math.floor((base64.length * 3) / 4),
  };
}
