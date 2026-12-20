// 实时包车相机（仅安卓开发版）：VisionCamera 逐帧把画面交给手机本地的 DeepLabV3 分割模型，
// 找到车就把轮廓交给界面画光边。拍照时截取预览画面（和屏幕上看到的完全一致）。
//
// 这个文件引用了原生模块，Expo Go 里没有，所以只能通过 live-support.ts 按需 require。

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { StyleSheet } from 'react-native';
import { loadTensorflowModel, type TensorflowModel } from 'react-native-fast-tflite';
import { Camera, useFrameOutput, type CameraRef } from 'react-native-vision-camera';
import { useResizer } from 'react-native-vision-camera-resizer';
import { scheduleOnRN } from 'react-native-worklets';

import { extractVehicleOutline, normalizeInput, SEG_SIZE } from './car-segmenter';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- .tflite 模型作为资源文件打包
const MODEL = require('../../assets/models/deeplabv3_257_mv_gpu.tflite');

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

/** 相邻两帧轮廓的平滑系数：越小越稳，越大越跟手 */
const SMOOTHING = 0.45;
/** 连续这么多帧没看到车才熄灭光边，避免一闪一闪 */
const MISS_FRAMES_TO_CLEAR = 3;

export default function LiveCamera({ isActive, detect, onReady, onOutline, onError, ref }: Props) {
  const cameraRef = useRef<CameraRef>(null);
  const model = useSegmentationModel(onError);
  const resizer = useResizer({
    width: SEG_SIZE,
    height: SEG_SIZE,
    channelOrder: 'rgb',
    dataType: 'float32',
    scaleMode: 'cover',
    pixelLayout: 'interleaved',
  });

  // ---- JS 线程：前后帧平滑 + 去抖 ----
  const previous = useRef<number[] | null>(null);
  const misses = useRef(0);
  const onOutlineRef = useRef(onOutline);
  useEffect(() => {
    onOutlineRef.current = onOutline;
  }, [onOutline]);

  const handleResult = useCallback((cameraPoints: number[] | null) => {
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
    const prev = previous.current;
    const smoothed =
      prev && prev.length === view.length ? view.map((v, i) => prev[i] + (v - prev[i]) * SMOOTHING) : view;
    previous.current = smoothed;
    onOutlineRef.current({ points: smoothed });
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
    enablePhysicalBufferRotation: true,
    dropFramesWhileBusy: true,
    onFrameDropped: () => {},
    onFrame: useMemo(
      () => (frame) => {
        'worklet';
        if (!detect || segModel == null || frameResizer == null) {
          frame.dispose();
          return;
        }
        const resized = frameResizer.resize(frame);
        const input = new Float32Array(resized.getPixelBuffer().slice(0));
        resized.dispose();
        normalizeInput(input);
        const outputs = segModel.runSync([input.buffer]);
        const square = extractVehicleOutline(new Float32Array(outputs[0]));

        let cameraPoints: number[] | null = null;
        if (square) {
          // 模型看的是帧中间的正方形（cover 裁剪）：正方形 [0,1] → 帧像素 → 相机坐标
          const side = Math.min(frame.width, frame.height);
          const offX = (frame.width - side) / 2;
          const offY = (frame.height - side) / 2;
          cameraPoints = new Array(square.length);
          for (let i = 0; i < square.length; i += 2) {
            const p = frame.convertFramePointToCameraPoint({ x: offX + square[i] * side, y: offY + square[i + 1] * side });
            cameraPoints[i] = p.x;
            cameraPoints[i + 1] = p.y;
          }
        }
        frame.dispose();
        scheduleOnRN(handleResult, cameraPoints);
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

/** 加载分割模型：优先用 GPU，不支持的手机退回 CPU */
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
        let m: TensorflowModel;
        try {
          m = await loadTensorflowModel(MODEL, ['android-gpu']);
        } catch {
          m = await loadTensorflowModel(MODEL, []);
        }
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
