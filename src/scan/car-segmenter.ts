// 手机端车辆分割的后处理：DeepLabV3（PASCAL VOC 21 类）输出 → 车的轮廓。
// 这些函数在相机的帧处理线程（worklet）里跑，所以只用纯计算、不碰 React。

/** 模型输入边长（deeplabv3_257_mv_gpu.tflite：[1, 257, 257, 3] float32，取值 [-1, 1]） */
export const SEG_SIZE = 257;
const NUM_CLASSES = 21;
/** PASCAL VOC 里算作“车”的类别：6 = bus，7 = car */
const VEHICLE_CLASSES = [6, 7];

/** 在 257×257 上每隔几个像素取一个点，做成粗网格，后面的连通域和轮廓都在网格上算 */
const STRIDE = 4;
const GRID = Math.floor((SEG_SIZE - 1) / STRIDE) + 1; // 65

/** 轮廓射线数：从车的中心向外打这么多条射线，每条找车身最外沿 */
export const RAY_COUNT = 40;

/** 车至少占画面这么大比例才算（太小的多半是误检或很远的车） */
const MIN_AREA_RATIO = 0.015;

/**
 * 把相机给的 0~1 RGB 浮点数原地变换成模型要的 [-1, 1]。
 */
export function normalizeInput(pixels: Float32Array): void {
  'worklet';
  for (let i = 0; i < pixels.length; i++) pixels[i] = pixels[i] * 2 - 1;
}

/**
 * 从分割结果里找出画面中最大的那辆车，返回它的轮廓。
 * 轮廓点是 [0, 1] 的归一化坐标（相对于模型输入的正方形），按顺时针排列；
 * 没有车时返回 null。
 *
 * @param logits 模型输出，形状 [1, 257, 257, 21]
 */
export function extractVehicleOutline(logits: Float32Array): number[] | null {
  'worklet';
  const cells = GRID * GRID;
  const mask = new Uint8Array(cells);

  // 1. 网格上每个点做 argmax，看是不是车
  let any = false;
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const base = (gy * STRIDE * SEG_SIZE + gx * STRIDE) * NUM_CLASSES;
      let best = 0;
      let bestScore = logits[base];
      for (let c = 1; c < NUM_CLASSES; c++) {
        const score = logits[base + c];
        if (score > bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (best === VEHICLE_CLASSES[0] || best === VEHICLE_CLASSES[1]) {
        mask[gy * GRID + gx] = 1;
        any = true;
      }
    }
  }
  if (!any) return null;

  // 2. 找最大的连通块（画面里有好几辆车时，只包最大的那辆）
  const label = new Int32Array(cells);
  const queue = new Int32Array(cells);
  let bestLabel = 0;
  let bestSize = 0;
  let next = 1;
  for (let start = 0; start < cells; start++) {
    if (mask[start] === 0 || label[start] !== 0) continue;
    const id = next++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    label[start] = id;
    while (head < tail) {
      const cell = queue[head++];
      const x = cell % GRID;
      const y = (cell - x) / GRID;
      if (x > 0 && mask[cell - 1] === 1 && label[cell - 1] === 0) {
        label[cell - 1] = id;
        queue[tail++] = cell - 1;
      }
      if (x < GRID - 1 && mask[cell + 1] === 1 && label[cell + 1] === 0) {
        label[cell + 1] = id;
        queue[tail++] = cell + 1;
      }
      if (y > 0 && mask[cell - GRID] === 1 && label[cell - GRID] === 0) {
        label[cell - GRID] = id;
        queue[tail++] = cell - GRID;
      }
      if (y < GRID - 1 && mask[cell + GRID] === 1 && label[cell + GRID] === 0) {
        label[cell + GRID] = id;
        queue[tail++] = cell + GRID;
      }
    }
    if (tail > bestSize) {
      bestSize = tail;
      bestLabel = id;
    }
  }
  if (bestSize < cells * MIN_AREA_RATIO) return null;

  // 3. 这辆车的中心
  let sumX = 0;
  let sumY = 0;
  for (let cell = 0; cell < cells; cell++) {
    if (label[cell] !== bestLabel) continue;
    const x = cell % GRID;
    sumX += x;
    sumY += (cell - x) / GRID;
  }
  const cx = sumX / bestSize;
  const cy = sumY / bestSize;

  // 4. 从中心向外打射线，每条记下最远的车身格子 → 星形轮廓
  //    车身基本是“从中心看得到所有边缘”的形状，射线法够用，也让前后帧的点一一对应，方便平滑
  const out: number[] = new Array(RAY_COUNT * 2);
  const maxR = GRID * 1.5;
  for (let i = 0; i < RAY_COUNT; i++) {
    // 从正左方开始顺时针（屏幕坐标 y 向下）
    const angle = Math.PI + (i / RAY_COUNT) * Math.PI * 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let far = 0;
    for (let r = 0; r < maxR; r += 0.5) {
      const x = Math.round(cx + dx * r);
      const y = Math.round(cy + dy * r);
      if (x < 0 || y < 0 || x >= GRID || y >= GRID) break;
      if (label[y * GRID + x] === bestLabel) far = r;
    }
    // 往外放半格，让光边落在车身边缘而不是压在车身上
    const reach = far + 0.5;
    // 不调用其他辅助函数：worklet 插件会把函数声明改成不会提升的常量，写在后面的函数在帧线程里是 undefined
    out[i * 2] = Math.min(1, Math.max(0, (cx + dx * reach + 0.5) / GRID));
    out[i * 2 + 1] = Math.min(1, Math.max(0, (cy + dy * reach + 0.5) / GRID));
  }
  return out;
}
