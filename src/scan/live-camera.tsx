// 实时包车相机（仅安卓开发版）：VisionCamera 逐帧把画面交给手机本地的 YOLO11n-seg 实例分割模型，
// 找到车就把轮廓交给界面画光边。拍照时截取预览画面（和屏幕上看到的完全一致）。
//
// 这个文件引用了原生模块，Expo Go 里没有，所以只能通过 live-support.ts 按需 require。

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { loadTensorflowModel, type TensorflowModel } from 'react-native-fast-tflite';
import { Camera, useFrameOutput, type CameraRef } from 'react-native-vision-camera';
import { useResizer } from 'react-native-vision-camera-resizer';
import { scheduleOnRN } from 'react-native-worklets';

import { DET_LENGTH, extractVehicleOutline, PROTO_LENGTH, SEG_SIZE } from './yolo-segmenter';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- .tflite 模型作为资源文件打包
const MODEL = require('../../assets/models/yolo11n-seg_320.tflite');

/** 车的轮廓，已换算成相机画面（Camera 视图）里的坐标：[x0, y0, x1, y1, ...] */
export interface LiveOutline {
  points: number[];
}

export interface LiveCameraHandle {
  /** 截取当前预览画面，返回 JPEG 文件 */
  capture(): Promise<{ uri: string; width: number; height: number }>;
}

interface Props {
  isActive: boolean;
  /** 识别中/看结果时暂停检测，省电 */
  detect: boolean;
  onReady?: () => void;
  onOutline: (outline: LiveOutline | null) => void;
  onError?: (message: string) => void;
  ref?: Ref<LiveCameraHandle>;
}

/** 车的位置（中心）每帧跟上多少：手一晃车就在画面里挪，这个要跟得快 */
const CENTER_FOLLOW = 0.75;
/** 车的形状（各方向离中心多远）每帧跟上多少：模型每帧给的边缘都在抖，这个要慢 */
const SHAPE_FOLLOW = 0.55;
/** 每个点移动不到这么多像素就当没动，消掉静止时的细碎抖动 */
const DEAD_ZONE = 2.5;

/**
 * 把轮廓拆成“中心 + 每个点相对中心的偏移”，并沿轮廓做一次邻点平均，压掉单条射线的跳变。
 */
function splitOutline(view: number[]): { cx: number; cy: number; offsets: number[] } {
  const n = view.length / 2;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    cx += view[i * 2];
    cy += view[i * 2 + 1];
  }
  cx /= n;
  cy /= n;
  let offsets = view.map((v, i) => v - (i % 2 === 0 ? cx : cy));
  for (let pass = 0; pass < 2; pass++) {
    const src = offsets;
    offsets = src.map((v, i) => {
      const k = i % 2;
      const p = Math.floor(i / 2);
      const prev = src[((p - 1 + n) % n) * 2 + k];
      const next = src[((p + 1) % n) * 2 + k];
      return (prev + v * 2 + next) / 4;
    });
  }
  return { cx, cy, offsets };
}
/** 连续这么多帧没看到车才熄灭光边，避免一闪一闪 */
const MISS_FRAMES_TO_CLEAR = 3;

// worklet 辅助函数必须写在使用它们的代码前面（worklet 插件会去掉函数提升）
function orientationDegrees(orientation: string): number {
  'worklet';
  switch (orientation) {
    case 'right':
      return 90;
    case 'down':
      return 180;
    case 'left':
      return 270;
    default:
      return 0;
  }
}

/**
 * 缩放器输出正方形上的点 (u, v) → 原始帧缓冲区里的归一化坐标。
 * 和 react-native-vision-camera-resizer 的 Resizer.comp 着色器（contain 模式，即上下或左右留黑边）完全同一套换算。
 */
function squareToBuffer(u: number, v: number, fw: number, fh: number, rotation: number, mirrored: boolean): number[] {
  'worklet';
  const sideways = rotation === 90 || rotation === 270;
  const sw = sideways ? fh : fw;
  const sh = sideways ? fw : fh;
  const out = SEG_SIZE;
  const scale = Math.min(out / sw, out / sh);
  const rw = sw * scale;
  const rh = sh * scale;
  let x = (u * out - (out - rw) / 2) / rw;
  let y = (v * out - (out - rh) / 2) / rh;
  const inverse = (360 - rotation) % 360;
  if (inverse === 90) {
    const t = x;
    x = 1 - y;
    y = t;
  } else if (inverse === 180) {
    x = 1 - x;
    y = 1 - y;
  } else if (inverse === 270) {
    const t = x;
    x = y;
    y = 1 - t;
  }
  if (mirrored) x = 1 - x;
  return [x, y];
}

export default function LiveCamera({ isActive, detect, onReady, onOutline, onError, ref }: Props) {
  const cameraRef = useRef<CameraRef>(null);
  const model = useSegmentationModel(onError);
  const resizer = useResizer({
    width: SEG_SIZE,
    height: SEG_SIZE,
    channelOrder: 'rgb',
    dataType: 'float32',
    // 整幅画面缩进正方形（留黑边），取景框里任何位置的车都看得到；YOLO 训练时也是这样喂图的
    scaleMode: 'contain',
    pixelLayout: 'interleaved',
  });

  // ---- JS 线程：前后帧平滑 + 去抖 ----
  const previous = useRef<{ cx: number; cy: number; offsets: number[] } | null>(null);
  const misses = useRef(0);
  // 每 5 秒在 Metro 终端里打印一次实际检测速度，方便调性能
  const stats = useRef({ since: 0, frames: 0, found: 0, inferMs: 0, topScore: 0, outputs: '' });
  const onOutlineRef = useRef(onOutline);
  useEffect(() => {
    onOutlineRef.current = onOutline;
  }, [onOutline]);

  const handleResult = useCallback((cameraPoints: number[] | null, inferMs = 0, topScore = 0, outputs = '', thumb = '') => {
    if (thumb) console.log(`[WAink] 模型输入：${thumb}`);
    const now = Date.now();
    const st = stats.current;
    if (st.since === 0) st.since = now;
    st.frames += 1;
    st.inferMs += inferMs;
    if (topScore > st.topScore) st.topScore = topScore;
    if (cameraPoints) st.found += 1;
    st.outputs = outputs;
    if (now - st.since >= 5000) {
      console.log(
        `[WAink] 检测 ${((st.frames * 1000) / (now - st.since)).toFixed(1)} 帧/秒，推理 ${(st.inferMs / st.frames).toFixed(0)} ms/帧，` +
          `找到车 ${st.found}/${st.frames} 帧，最高车辆分数 ${st.topScore.toFixed(2)}，输出 ${st.outputs}`,
      );
      st.found = 0;
      st.inferMs = 0;
      st.topScore = 0;
      st.since = now;
      st.frames = 0;
    }
    if (!cameraPoints) {
      misses.current += 1;
      if (misses.current >= MISS_FRAMES_TO_CLEAR && previous.current) {
        previous.current = null;
        onOutlineRef.current(null);
      }
      return;
    }
    const camera = cameraRef.current;
    if (!camera) return;
    // 相机坐标 → 预览视图坐标（预览和分析帧的裁剪比例可能不同，交给 VisionCamera 换算最准）
    const view: number[] = new Array(cameraPoints.length);
    try {
      for (let i = 0; i < cameraPoints.length; i += 2) {
        const p = camera.convertCameraPointToViewPoint({ x: cameraPoints[i], y: cameraPoints[i + 1] });
        view[i] = p.x;
        view[i + 1] = p.y;
      }
    } catch {
      return; // 预览还没就绪
    }
    misses.current = 0;
    const next = splitOutline(view);
    const prev = previous.current;
    let state = next;
    if (prev && prev.offsets.length === next.offsets.length) {
      const follow = (from: number, to: number, rate: number) =>
        Math.abs(to - from) < DEAD_ZONE ? from : from + (to - from) * rate;
      state = {
        cx: follow(prev.cx, next.cx, CENTER_FOLLOW),
        cy: follow(prev.cy, next.cy, CENTER_FOLLOW),
        offsets: prev.offsets.map((o, i) => follow(o, next.offsets[i], SHAPE_FOLLOW)),
      };
    }
    previous.current = state;
    onOutlineRef.current({
      points: state.offsets.map((o, i) => o + (i % 2 === 0 ? state.cx : state.cy)),
    });
  }, []);

  useEffect(() => {
    if (!detect) {
      previous.current = null;
      misses.current = 0;
      onOutlineRef.current(null);
    }
  }, [detect]);

  // ---- 帧处理线程 ----
  const segModel = model ?? undefined;
  const frameResizer = resizer.state === 'ready' ? resizer.resizer : undefined;
  const frameOutput = useFrameOutput({
    targetResolution: { width: 640, height: 480 },
    pixelFormat: 'native',
    // 安卓默认开着 GPU 缓冲，不能物理旋转画面；缩放器会按 frame.orientation 自己转正
    enablePhysicalBufferRotation: false,
    dropFramesWhileBusy: true,
    onFrameDropped: () => {},
    onFrame: useMemo(
      () => (frame) => {
        'worklet';
        if (!detect || segModel == null || frameResizer == null) {
          frame.dispose();
          return;
        }
        // 先把这一帧需要的东西全拿到手，马上还给相机：
        // 模型跑一帧要几十毫秒（第一次在 GPU 上编译还要好几秒），一直占着帧，安卓相机会整条管线卡住、预览黑屏
        const resized = frameResizer.resize(frame);
        const input = resized.getPixelBuffer().slice(0);
        resized.dispose();
        const rotation = orientationDegrees(frame.orientation);
        const mirrored = frame.isMirrored;
        const fw = frame.width;
        const fh = frame.height;
        // 帧像素 → 相机坐标是仿射变换（缩放/旋转/镜像），记下三个角就能换算任意点
        const o = frame.convertFramePointToCameraPoint({ x: 0, y: 0 });
        const ox = frame.convertFramePointToCameraPoint({ x: fw, y: 0 });
        const oy = frame.convertFramePointToCameraPoint({ x: 0, y: fh });
        frame.dispose();

        // 诊断：大约每 5 秒抽一帧，把模型实际看到的画面缩成 24×24 灰度字符画打到日志里
        let thumb = '';
        if (Date.now() % 5000 < 160) {
          const px = new Float32Array(input);
          let mn = 1e9;
          let mx = -1e9;
          let sum = 0;
          for (let i = 0; i < px.length; i++) {
            const v = px[i];
            if (v < mn) mn = v;
            if (v > mx) mx = v;
            sum += v;
          }
          // 64×64 RGB，每个通道两位十六进制
          const G = 64;
          const hex = '0123456789abcdef';
          let dump = '';
          for (let gy = 0; gy < G; gy++) {
            for (let gx = 0; gx < G; gx++) {
              const x = Math.floor(((gx + 0.5) / G) * SEG_SIZE);
              const y = Math.floor(((gy + 0.5) / G) * SEG_SIZE);
              const i = (y * SEG_SIZE + x) * 3;
              for (let c = 0; c < 3; c++) {
                const v = Math.min(255, Math.max(0, Math.round(px[i + c] * (mx > 1.5 ? 1 : 255))));
                dump += hex[v >> 4] + hex[v & 15];
              }
            }
          }
          thumb = `长度 ${px.length}，最小 ${mn.toFixed(2)}，最大 ${mx.toFixed(2)}，平均 ${(sum / px.length).toFixed(2)} IMG64:${dump}`;
        }

        const started = Date.now();
        const outputs = segModel.runSync([input]);
        const elapsed = Date.now() - started;
        // 两个输出（检测头、掩码原型）在 TFLite 里的顺序不固定，按大小认
        let det: Float32Array | null = null;
        let proto: Float32Array | null = null;
        for (let i = 0; i < outputs.length; i++) {
          const arr = new Float32Array(outputs[i]);
          if (arr.length === DET_LENGTH) det = arr;
          else if (arr.length === PROTO_LENGTH) proto = arr;
        }
        const square = det && proto ? extractVehicleOutline(det, proto) : null;
        // 诊断：这一帧所有候选框里最高的车辆分数（car / bus / truck）
        let topScore = 0;
        if (det) {
          const n = det.length / 116;
          for (let a = 0; a < n; a++) {
            const sc = Math.max(det[6 * n + a], det[9 * n + a], det[11 * n + a]);
            if (sc > topScore) topScore = sc;
          }
        }
        let shapes = '';
        for (let i = 0; i < outputs.length; i++) shapes += (i ? '+' : '') + outputs[i].byteLength / 4;

        let cameraPoints: number[] | null = null;
        if (square) {
          // 模型输入是缩放器转正、contain 缩放后的正方形：正方形 [0,1] → 原始帧归一化坐标 → 相机坐标
          cameraPoints = new Array(square.length);
          for (let i = 0; i < square.length; i += 2) {
            const p = squareToBuffer(square[i], square[i + 1], fw, fh, rotation, mirrored);
            cameraPoints[i] = o.x + (ox.x - o.x) * p[0] + (oy.x - o.x) * p[1];
            cameraPoints[i + 1] = o.y + (ox.y - o.y) * p[0] + (oy.y - o.y) * p[1];
          }
        }
        scheduleOnRN(handleResult, cameraPoints, elapsed, topScore, shapes, thumb);
      },
      [detect, segModel, frameResizer, handleResult],
    ),
  });

  useImperativeHandle(
    ref,
    () => ({
      async capture() {
        const preview = cameraRef.current?.preview;
        if (!preview) throw new Error('相机还没准备好');
        const image = await preview.takeSnapshot();
        const path = await image.saveToTemporaryFileAsync('jpg', 90);
        return {
          uri: path.startsWith('file://') ? path : `file://${path}`,
          width: image.width,
          height: image.height,
        };
      },
    }),
    [],
  );

  return (
    <Camera
      ref={cameraRef}
      style={StyleSheet.absoluteFill}
      device="back"
      isActive={isActive}
      outputs={[frameOutput]}
      resizeMode="cover"
      onPreviewStarted={onReady}
      onError={(e) => onError?.(e.message)}
    />
  );
}

/** 加载分割模型（CPU） */
function useSegmentationModel(onError?: (message: string) => void) {
  const [model, setModel] = useState<TensorflowModel | null>(null);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const started = Date.now();
        // 用 CPU（XNNPACK）跑：YOLO 在部分安卓 GPU 上初始化会卡死整个界面（相机黑屏）
        console.log('[WAink] 开始加载车辆检测模型（CPU）');
        const m = await loadTensorflowModel(MODEL, []);
        const delegate = 'CPU';
        console.log(`[WAink] 车辆检测模型已加载（${delegate}，${Date.now() - started} ms）`);
        if (!cancelled) setModel(m);
      } catch (e) {
        if (!cancelled) onErrorRef.current?.(`车辆检测模型加载失败：${(e as Error).message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return model;
}
