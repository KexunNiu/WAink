// 判断当前能不能用实时包车相机。
// 只有安卓开发版里装了 VisionCamera / TFLite 原生模块；Expo Go、iPhone、网页都退回普通相机
// （拍完照后再由 AI 给轮廓，也就是原来的流程）。

import type { ComponentType } from 'react';
import { Platform, TurboModuleRegistry } from 'react-native';

import type { LiveCameraHandle, LiveOutline } from './live-camera';

export type { LiveCameraHandle, LiveOutline };

type LiveCameraComponent = ComponentType<{
  isActive: boolean;
  detect: boolean;
  onReady?: () => void;
  onOutline: (outline: LiveOutline | null) => void;
  onError?: (message: string) => void;
  ref?: React.Ref<LiveCameraHandle>;
}>;

function loadLiveCamera(): LiveCameraComponent | null {
  // 截取预览画面（takeSnapshot）目前只有安卓支持
  if (Platform.OS !== 'android') return null;
  if (TurboModuleRegistry.get('NitroModules') == null) return null;
  try {
    // 用 require 而不是 import：Expo Go 里没有这些原生模块，加载会直接报错
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./live-camera').default as LiveCameraComponent;
  } catch {
    return null;
  }
}

/** 实时包车相机组件；当前环境不支持时为 null */
export const LiveCamera = loadLiveCamera();
