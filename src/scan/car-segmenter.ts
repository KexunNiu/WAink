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
 * 两档阈值（softmax 后 bus+car 的概率）：
 * - 种子：模型很确定是车的格子，决定“车在哪”；
 * - 边缘：模型有点觉得是车的格子，只有挨着种子、且离种子不远时才并进来。
 * 单用低阈值会把屏幕摩尔纹、暗处整片背景都当成车；单用高阈值夜里只剩车身中间一块。
 */
const SEED_PROB = 0.5;
const EDGE_PROB = 0.25;
/** 边缘最多从种子往外长几格（1 格 = 模型输入的 4 像素，约画面 1.6%，5 格约 8%） */
const MAX_GROW = 5;
/** 种子之间隔着不超过这么多格就算同一辆车（车牌、车灯、反光会把车身切开） */
const SEED_GAP = 2;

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
 * 注意：不要拆出辅助函数。worklet 插件会把函数声明改成不会提升的常量，
 * 写在后面的函数在帧线程里是 undefined。
 *
 * @param logits 模型输出，形状 [1, 257, 257, 21]
 */
export function extractVehicleOutline(logits: Float32Array): number[] | null {
  'worklet';
  const cells = GRID * GRID;

  // 1. 每个格子“是车”的概率
  const prob = new Float32Array(cells);
  let anySeed = false;
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const base = (gy * STRIDE * SEG_SIZE + gx * STRIDE) * NUM_CLASSES;
      let top = logits[base];
      for (let c = 1; c < NUM_CLASSES; c++) if (logits[base + c] > top) top = logits[base + c];
      let total = 0;
      for (let c = 0; c < NUM_CLASSES; c++) total += Math.exp(logits[base + c] - top);
      const p =
        (Math.exp(logits[base + VEHICLE_CLASSES[0]] - top) + Math.exp(logits[base + VEHICLE_CLASSES[1]] - top)) /
        total;
      prob[gy * GRID + gx] = p;
      if (p >= SEED_PROB) anySeed = true;
    }
  }
  if (!anySeed) return null;

  // 2. 种子膨胀 SEED_GAP 格，只用来判断哪些种子属于同一辆车
  const bridged = new Uint8Array(cells);
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      if (prob[gy * GRID + gx] < SEED_PROB) continue;
      const y0 = Math.max(0, gy - SEED_GAP);
      const y1 = Math.min(GRID - 1, gy + SEED_GAP);
      const x0 = Math.max(0, gx - SEED_GAP);
      const x1 = Math.min(GRID - 1, gx + SEED_GAP);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) bridged[y * GRID + x] = 1;
    }
  }

  // 3. 连通块，按里面真正的种子格数挑最大的那辆车
  const label = new Int32Array(cells);
  const queue = new Int32Array(cells);
  let bestLabel = 0;
  let bestSeeds = 0;
  let next = 1;
  for (let start = 0; start < cells; start++) {
    if (bridged[start] === 0 || label[start] !== 0) continue;
    const id = next++;
    let head = 0;
    let tail = 0;
    let seeds = 0;
    queue[tail++] = start;
    label[start] = id;
    while (head < tail) {
      const cell = queue[head++];
      if (prob[cell] >= SEED_PROB) seeds++;
      const x = cell % GRID;
      const y = (cell - x) / GRID;
      if (x > 0 && bridged[cell - 1] === 1 && label[cell - 1] === 0) {
        label[cell - 1] = id;
        queue[tail++] = cell - 1;
      }
      if (x < GRID - 1 && bridged[cell + 1] === 1 && label[cell + 1] === 0) {
        label[cell + 1] = id;
        queue[tail++] = cell + 1;
      }
      if (y > 0 && bridged[cell - GRID] === 1 && label[cell - GRID] === 0) {
        label[cell - GRID] = id;
        queue[tail++] = cell - GRID;
      }
      if (y < GRID - 1 && bridged[cell + GRID] === 1 && label[cell + GRID] === 0) {
        label[cell + GRID] = id;
        queue[tail++] = cell + GRID;
      }
    }
    if (seeds > bestSeeds) {
      bestSeeds = seeds;
      bestLabel = id;
    }
  }
  if (bestSeeds < cells * MIN_AREA_RATIO) return null;

  // 4. 车身 = 这辆车的种子 + 从种子往外最多长 MAX_GROW 格的边缘格子
  const body = new Uint8Array(cells);
  const dist = new Int32Array(cells);
  let head = 0;
  let tail = 0;
  for (let cell = 0; cell < cells; cell++) {
    if (label[cell] === bestLabel && prob[cell] >= SEED_PROB) {
      body[cell] = 1;
      queue[tail++] = cell;
    }
  }
  while (head < tail) {
    const cell = queue[head++];
    if (dist[cell] >= MAX_GROW) continue;
    const x = cell % GRID;
    const y = (cell - x) / GRID;
    for (let k = 0; k < 4; k++) {
      const n = k === 0 ? (x > 0 ? cell - 1 : -1) : k === 1 ? (x < GRID - 1 ? cell + 1 : -1) : k === 2 ? (y > 0 ? cell - GRID : -1) : y < GRID - 1 ? cell + GRID : -1;
      if (n < 0 || body[n] === 1 || prob[n] < EDGE_PROB) continue;
      body[n] = 1;
      dist[n] = dist[cell] + 1;
      queue[tail++] = n;
    }
  }

  // 5. 车身中心
  let sumX = 0;
  let sumY = 0;
  let size = 0;
  for (let cell = 0; cell < cells; cell++) {
    if (body[cell] === 0) continue;
    const x = cell % GRID;
    sumX += x;
    sumY += (cell - x) / GRID;
    size++;
  }
  const cx = sumX / size;
  const cy = sumY / size;

  // 6. 从中心向外打射线，每条记下最远的车身格子 → 星形轮廓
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
      if (body[y * GRID + x] === 1) far = r;
    }
    // 往外放半格，让光边落在车身边缘而不是压在车身上
    const reach = far + 0.5;
    out[i * 2] = Math.min(1, Math.max(0, (cx + dx * reach + 0.5) / GRID));
    out[i * 2 + 1] = Math.min(1, Math.max(0, (cy + dy * reach + 0.5) / GRID));
  }
  return out;
}
