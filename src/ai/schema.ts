import { z } from 'zod';

// AI 返回的固定 JSON 结构（DESIGN.md 7.2）。四家厂商共用，最后都过这个 schema。
// 坐标一律是发送给 AI 的那张图（压缩后）上的像素坐标，原点在左上角。

const PointSchema = z.object({ x: z.number(), y: z.number() });

export const RecognitionSchema = z.object({
  is_vehicle: z.boolean(),
  confidence: z.number(),
  make: z.string(),
  model: z.string(),
  generation: z.string(),
  year_range: z.string(),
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

export function buildPrompt(width: number, height: number): string {
  return `You are the vehicle scanner of a car-collecting game. Look at the photo and identify the main vehicle.

The image is ${width}x${height} pixels. Give every coordinate as absolute pixel positions in this image (origin top-left, x to the right, y down).

Rules:
- If several vehicles are visible, describe only the most central and largest one.
- If there is no vehicle (car, SUV, truck, van, motorcycle), set is_vehicle=false, confidence=0, use "" for text fields, 0 for numbers, a zero box and an empty outline.
- make / model / generation / year_range: be as specific as the photo allows; use "" for generation if unsure. year_range like "2019-2024".
- body_type: one of sedan, coupe, hatchback, suv, pickup, van, wagon, convertible, sports, motorcycle, other.
- color: the paint colour in Simplified Chinese, e.g. "白色", "深蓝色".
- confidence: 0-1, how sure you are about make and model.
- estimated_value_usd: typical used-market price in USD for this model and generation, as an integer.
- security_level: integer 1-5 for typical factory anti-theft equipment (economy 1-2, mainstream 2-3, luxury 4, supercar 5).
- performance: integers 1-10 for speed, acceleration, handling, braking relative to all road cars.
- is_classic_or_limited: true for classic, collectible or limited-production cars.
- box: tight bounding box of the vehicle, in pixels.
- outline: 24 to 40 points tracing the vehicle's visible silhouette clockwise, starting at the top-left of the roof. Follow the body closely: roofline, windshield, hood, bumpers, the bottom of the wheels, the rear. Stay on the vehicle's edge, not the background.`;
}
