import { z } from 'zod';

import { AiError } from './errors';

// AI 返回的固定 JSON 结构（DESIGN.md 7.2）。四家厂商共用，最后都过这个 schema。
// 坐标一律是发送给 AI 的那张图（压缩后）上的像素坐标，原点在左上角。
// 有的厂商只会给 0-1000 的归一化坐标，由 parseRecognition 换算成像素。

const PointSchema = z.object({ x: z.number(), y: z.number() });

export const RecognitionSchema = z.object({
  is_vehicle: z.boolean(),
  confidence: z.number(),
  make: z.string(),
  model: z.string(),
  generation: z.string(),
  year_range: z.string(),
  // 下面四个用来查二手车市场价（DESIGN.md 7.5）
  listing_make: z.string(),
  listing_model: z.string(),
  year_min: z.number(),
  year_max: z.number(),
  body_type: z.string(),
  color: z.string(),
  estimated_value_usd: z.number(),
  security_level: z.number(),
  performance: z.object({
    speed: z.number(),
    acceleration: z.number(),
    handling: z.number(),
    braking: z.number(),
  }),
  is_classic_or_limited: z.boolean(),
  box: z.object({ x1: z.number(), y1: z.number(), x2: z.number(), y2: z.number() }),
  outline: z.array(PointSchema),
});

export type RawRecognition = z.infer<typeof RecognitionSchema>;
export type Point = z.infer<typeof PointSchema>;

export interface CarName {
  make: string;
  model: string;
}

/** 去掉 $schema 标记的 JSON Schema，给不用 zod 的厂商 */
export function recognitionJsonSchema(): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(RecognitionSchema);
  return schema;
}

/** 解析并校验 AI 返回的 JSON 文本。传入图片尺寸表示坐标是 0-1000 归一化的，换算成像素。 */
export function parseRecognition(text: string, normalizedTo?: { width: number; height: number }): RawRecognition {
  let value: unknown;
  try {
    // 个别模型会包一层 ```json
    value = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new AiError('识别结果格式异常，请重试', 'bad-output');
  }
  const result = RecognitionSchema.safeParse(value);
  if (!result.success) throw new AiError('识别结果格式异常，请重试', 'bad-output');
  if (!normalizedTo) return result.data;

  const x = (v: number) => (v / 1000) * normalizedTo.width;
  const y = (v: number) => (v / 1000) * normalizedTo.height;
  const { box, outline } = result.data;
  return {
    ...result.data,
    box: { x1: x(box.x1), y1: y(box.y1), x2: x(box.x2), y2: y(box.y2) },
    outline: outline.map((p) => ({ x: x(p.x), y: y(p.y) })),
  };
}

export function buildPrompt(
  { width, height, confirmed }: { width: number; height: number; confirmed?: CarName },
  coordinates: 'pixels' | 'normalized' = 'pixels',
): string {
  const coordinateRule =
    coordinates === 'pixels'
      ? `The image is ${width}x${height} pixels. Give every coordinate as absolute pixel positions in this image (origin top-left, x to the right, y down).`
      : 'Give every coordinate normalized to 0-1000 (origin top-left): x is 0 at the left edge and 1000 at the right edge, y is 0 at the top edge and 1000 at the bottom edge.';
  const confirmedRule = confirmed
    ? `
- The owner says the main vehicle is ${JSON.stringify(`${confirmed.make} ${confirmed.model}`.trim())}. Trust this over your own identification: set is_vehicle=true and confidence=1, use the official spelling for make and model, and fill every other field for that car. Pick the generation and years that fit the photo best.`
    : '';
  return `You are the vehicle scanner of a car-collecting game. Look at the photo and identify the main vehicle.

${coordinateRule}

Rules:${confirmedRule}
- If several vehicles are visible, describe only the most central and largest one.
- If there is no vehicle (car, SUV, truck, van, motorcycle), set is_vehicle=false, confidence=0, use "" for text fields, 0 for numbers, a zero box and an empty outline.
- make / model / generation / year_range: be as specific as the photo allows; use "" for generation if unsure. year_range like "2019-2024".
- listing_make / listing_model: the names a North American used-car listing site files this car under, for a price search. Use the base model line without trim or engine, e.g. "BMW" + "3 Series" (not "330i"), "Mercedes-Benz" + "C-Class", "Porsche" + "911", "Ford" + "F-150". Keep separate performance models separate, e.g. "M3", "RS Q8". Use "" if you cannot tell the model.
- year_min / year_max: first and last model year of this generation as integers, matching year_range. For a generation still on sale use the current model year as year_max. Use 0 for both if unsure.
- body_type: one of sedan, coupe, hatchback, suv, pickup, van, wagon, convertible, sports, motorcycle, other.
- color: the paint colour in Simplified Chinese, e.g. "白色", "深蓝色".
- confidence: 0-1, how sure you are about make and model.
- estimated_value_usd: typical used-market price in USD for this model and generation, as an integer.
- security_level: integer 1-5 for typical factory anti-theft equipment (economy 1-2, mainstream 2-3, luxury 4, supercar 5).
- performance: integers 1-10 for speed, acceleration, handling, braking relative to all road cars.
- is_classic_or_limited: true for classic, collectible or limited-production cars.
- box: tight bounding box of the vehicle.
- outline: 24 to 40 points tracing the vehicle's visible silhouette clockwise, starting at the top-left of the roof. Follow the body closely: roofline, windshield, hood, bumpers, the bottom of the wheels, the rear. Stay on the vehicle's edge, not the background.`;
}
