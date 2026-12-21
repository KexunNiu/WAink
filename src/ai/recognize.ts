import { AiError } from './errors';
import { ADAPTERS, providerLabel, type InputImage, type ProviderId } from './providers';
import { getModelChoice, getProvider, markDead, markVerified, takeModelNotice } from './registry';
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
  /** 模型自动切换或即将停用的提示 */
  notice?: string;
}

export class MissingKeyError extends Error {}

/** 识别入口：按设置里选的厂商和模型识别。模型已下线时自动换一个重试一次。 */
export async function recognizeVehicle(image: InputImage): Promise<Recognition> {
  const provider = getProvider();
  const label = providerLabel(provider);
  const apiKey = await getApiKey(provider);
  if (!apiKey) throw new MissingKeyError(`还没有设置 ${label} API Key，先去设置页填一个`);

  let notice = takeModelNotice(provider);
  let model = getModelChoice(provider).selected;
  if (!model) throw new AiError(`${label} 没有能看图的模型，去设置页刷新一下`);

  let raw: RawRecognition;
  try {
    raw = await recognizeOnce(provider, apiKey, model, image);
  } catch (e) {
    if (!(e instanceof AiError) || e.kind !== 'model-gone') throw e;
    const next = markDead(provider, model);
    if (!next) throw e;
    notice = `${model} 已不可用，换成 ${next}`;
    model = next;
    raw = await recognizeOnce(provider, apiKey, model, image);
  }
  markVerified(provider, model);

  return {
    raw,
    provider,
    model,
    imageWidth: image.width,
    imageHeight: image.height,
    outline: cleanOutline(raw, image.width, image.height),
    ...(notice && { notice }),
  };
}

/** 返回格式不对时重试一次 */
async function recognizeOnce(provider: ProviderId, apiKey: string, model: string, image: InputImage) {
  const run = () => ADAPTERS[provider].recognize(apiKey, model, image);
  try {
    return await run();
  } catch (e) {
    if (e instanceof AiError && e.kind === 'bad-output') return run();
    throw e;
  }
}

export function describeRecognitionError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
