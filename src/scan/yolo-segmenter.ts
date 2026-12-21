// 手机端车辆实例分割的后处理：YOLO11n-seg（COCO 80 类）输出 → 画面里最大那辆车的轮廓。
// 这些函数在相机的帧处理线程（worklet）里跑，所以只用纯计算、不碰 React。
//
// 注意：不要拆出辅助函数。worklet 插件会把函数声明改成不会提升的常量，
// 写在后面的函数在帧线程里是 undefined。

/** 模型输入边长：[1, 320, 320, 3] float32 RGB，取值 [0, 1]（手机 CPU 单线程跑 480 太慢） */
export const SEG_SIZE = 320;

/** 检测头：每个候选框 4（cx, cy, w, h，单位是模型输入的像素）+ 80 类分数（已过 sigmoid）+ 32 个掩码系数 */
const NUM_CLASSES = 80;
const NUM_COEFFS = 32;
const CHANNELS = 4 + NUM_CLASSES + NUM_COEFFS; // 116
/** 候选框数：边长/8、/16、/32 三个尺度的格子数之和 */
export const NUM_ANCHORS = (SEG_SIZE / 8) ** 2 + (SEG_SIZE / 16) ** 2 + (SEG_SIZE / 32) ** 2; // 2100
/** 掩码原型：[1, 80, 80, 32]（输入的 1/4） */
export const PROTO_SIZE = SEG_SIZE / 4;

/** COCO 里算作“车”的类别：2 car，5 bus，7 truck */
const VEHICLE_CLASSES = [2, 5, 7];
/** 候选框分数至少这么高才算车（拍屏幕、远处的小车分数常在 0.2~0.35） */
const MIN_SCORE = 0.25;
/** 车至少占画面这么大比例才算（太小的多半是远处的车） */
const MIN_AREA_RATIO = 0.01;

/** 轮廓射线数：从车的中心向外打这么多条射线，每条找车身最外沿 */
export const RAY_COUNT = 64;

/**
 * 找画面里最大的那辆车，返回它的轮廓。
 * 轮廓点是 [0, 1] 的归一化坐标（相对于模型输入的正方形），按顺时针排列；没有车时返回 null。
 *
 * @param det 检测头输出，[1, 116, 2100]（通道在前）
 * @param proto 掩码原型，[1, 80, 80, 32]
 */
export function extractVehicleOutline(det: Float32Array, proto: Float32Array): number[] | null {
  'worklet';
  // 1. 挑车：分数够高的候选框里，面积最大的那个（就是离得最近、最显眼的那辆）
  let best = -1;
  let bestArea = 0;
  for (let a = 0; a < NUM_ANCHORS; a++) {
    let score = 0;
    for (let k = 0; k < VEHICLE_CLASSES.length; k++) {
      const s = det[(4 + VEHICLE_CLASSES[k]) * NUM_ANCHORS + a];
      if (s > score) score = s;
    }
    if (score < MIN_SCORE) continue;
    const area = (det[2 * NUM_ANCHORS + a] / SEG_SIZE) * (det[3 * NUM_ANCHORS + a] / SEG_SIZE);
    if (area > bestArea) {
      bestArea = area;
      best = a;
    }
  }
  if (best < 0 || bestArea < MIN_AREA_RATIO) return null;

  // 2. 这个框在掩码原型上的范围（稍微放宽 1 格，避免切掉车身边缘）
  const bcx = det[best] / SEG_SIZE;
  const bcy = det[NUM_ANCHORS + best] / SEG_SIZE;
  const bw = det[2 * NUM_ANCHORS + best] / SEG_SIZE;
  const bh = det[3 * NUM_ANCHORS + best] / SEG_SIZE;
  const x0 = Math.max(0, Math.floor((bcx - bw / 2) * PROTO_SIZE) - 1);
  const x1 = Math.min(PROTO_SIZE - 1, Math.ceil((bcx + bw / 2) * PROTO_SIZE) + 1);
  const y0 = Math.max(0, Math.floor((bcy - bh / 2) * PROTO_SIZE) - 1);
  const y1 = Math.min(PROTO_SIZE - 1, Math.ceil((bcy + bh / 2) * PROTO_SIZE) + 1);

  // 3. 掩码 = 系数 · 原型，大于 0（即 sigmoid > 0.5）就是车身
  const coeffs = new Float32Array(NUM_COEFFS);
  for (let c = 0; c < NUM_COEFFS; c++) coeffs[c] = det[(4 + NUM_CLASSES + c) * NUM_ANCHORS + best];
  const mask = new Uint8Array(PROTO_SIZE * PROTO_SIZE);
  let sumX = 0;
  let sumY = 0;
  let size = 0;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const base = (y * PROTO_SIZE + x) * NUM_COEFFS;
      let v = 0;
      for (let c = 0; c < NUM_COEFFS; c++) v += coeffs[c] * proto[base + c];
      if (v > 0) {
        mask[y * PROTO_SIZE + x] = 1;
        sumX += x;
        sumY += y;
        size++;
      }
    }
  }
  if (size < 8) return null;
  const cx = sumX / size;
  const cy = sumY / size;

  // 4. 从中心向外打射线，每条记下最远的车身格子 → 星形轮廓
  //    车身从中心基本看得到所有边缘，射线法够用，也让前后帧的点一一对应，方便平滑
  const out: number[] = new Array(RAY_COUNT * 2);
  const maxR = PROTO_SIZE * 1.5;
  for (let i = 0; i < RAY_COUNT; i++) {
    // 从正左方开始顺时针（屏幕坐标 y 向下）
    const angle = Math.PI + (i / RAY_COUNT) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let far = 0;
    for (let r = 0; r < maxR; r += 0.5) {
      const x = Math.round(cx + dx * r);
      const y = Math.round(cy + dy * r);
      if (x < x0 || y < y0 || x > x1 || y > y1) break;
      if (mask[y * PROTO_SIZE + x] === 1) far = r;
    }
    // 往外放半格，让光边落在车身边缘而不是压在车身上
    const reach = far + 0.5;
    out[i * 2] = Math.min(1, Math.max(0, (cx + dx * reach + 0.5) / PROTO_SIZE));
    out[i * 2 + 1] = Math.min(1, Math.max(0, (cy + dy * reach + 0.5) / PROTO_SIZE));
  }
  return out;
}

/** 两个输出的元素个数，用来分出检测头和掩码原型（两者在 TFLite 里的顺序不固定） */
export const DET_LENGTH = CHANNELS * NUM_ANCHORS;
export const PROTO_LENGTH = PROTO_SIZE * PROTO_SIZE * NUM_COEFFS;
