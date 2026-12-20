// 网页版没有原生相机模块：不提供实时包车相机
import type { ComponentType } from 'react';

export type LiveOutline = { points: number[] };
export type LiveCameraHandle = { capture(): Promise<{ uri: string; width: number; height: number }> };

export const LiveCamera: ComponentType<{
  isActive: boolean;
  detect: boolean;
  onReady?: () => void;
  onOutline: (outline: LiveOutline | null) => void;
  onError?: (message: string) => void;
  ref?: React.Ref<LiveCameraHandle>;
}> | null = null;
