import { describeAnthropicError, recognizeWithAnthropic, RecognitionError } from './anthropic';
import type { ProviderId } from './providers';
import type { Point, RawRecognition } from './schema';

import { getApiKey } from '@/settings/keys';

export interface Recognition {
  raw: RawRecognition;
  provider: ProviderId;
  model: string;
  /** 发给 AI 的图片尺寸，outline / box 都基于它 */
  imageWidth: number;
  imageHeight: number;
  /** 清洗后的车辆轮廓（像素坐标）；AI 没给出可用轮廓时退回成外框矩形 */
  outline: Point[];
}

export class MissingKeyError extends Error {
  constructor() {
    super('还没有设置 API Key，先去设置页填一个');
  }
}

/** 识别入口：取当前厂商的 Key → 调用 → 清洗结果。M3.5 会在这里按设置切换厂商和模型。 */
export async function recognizeVehicle(image: {
  base64: string;
  width: number;
  height: number;
}): Promise<Recognition> {
  const provider: ProviderId = 'anthropic';
  const apiKey = await getApiKey(provider);
  if (!apiKey) throw new MissingKeyError();

  const model = 'claude-opus-5-5';
  const raw = await recognizeWithAnthropic(apiKey, image, model);

  return {
    raw,
    provider,
    model,
    imageWidth: image.width,
    imageHeight: image.height,
    outline: cleanOutline(raw, image.width, image.height),
  };
}

export function describeRecognitionError(error: unknown): string {
  if (error instanceof MissingKeyError || error instanceof RecognitionError) return error.message;
  return describeAnthropicError(error);
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function cleanOutline(raw: RawRecognition, w: number, h: number): Point[] {
  if (!raw.is_vehicle) return [];

  const points = raw.outline
    .filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
    .map((p) => ({ x: clamp(p.x, 0, w), y: clamp(p.y, 0, h) }));

  if (points.length >= 6 && polygonArea(points) > 0.01 * w * h) return points;

  // 轮廓不可用：用外框矩形代替
  const { x1, y1, x2, y2 } = raw.box;
  const left = clamp(Math.min(x1, x2), 0, w);
  const right = clamp(Math.max(x1, x2), 0, w);
  const top = clamp(Math.min(y1, y2), 0, h);
  const bottom = clamp(Math.max(y1, y2), 0, h);
  if (right - left < 4 || bottom - top < 4) return [];
  return [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
}

function polygonArea(points: Point[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) / 2;
}
