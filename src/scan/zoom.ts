import { Platform } from 'react-native';

// 变焦滑杆 0–1 换算成 expo-camera 的 zoom。两个平台对 zoom 的解释不同，也都不告诉我们最大倍数：
// - iOS：倍数 = 最大倍数 ^ zoom，最大常在 100 倍以上，所以只用前一半，到约 10 倍为止
// - Android：倍数 = zoom × 最大倍数，低于 1 倍按 1 倍算。用指数换算，让每一段滑动放大的比例一样
const ANDROID_START = 0.07;

export function toCameraZoom(slider: number, os: string = Platform.OS): number {
  const s = clampZoom(slider);
  if (s === 0) return 0;
  if (os === 'ios') return s * 0.5;
  if (os === 'android') return ANDROID_START ** (1 - s);
  return s;
}

export function clampZoom(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** 双指捏合：手指距离变成 10 倍相当于滑杆从头滑到尾 */
export function pinchZoom(start: number, startDistance: number, distance: number): number {
  if (startDistance <= 0 || distance <= 0) return start;
  return clampZoom(start + Math.log10(distance / startDistance));
}
