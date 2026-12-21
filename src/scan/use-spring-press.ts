import { useEffect, useRef } from 'react';
import { Easing, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { tensionTick } from '@/feedback';

/** 弹簧压到底要多久 */
const FULL_MS = 950;
// 压紧途中的震动：间隔越来越短、力度越来越重，像一格格上弦。第一下正好是进入瞄准的时刻
const TICKS = [
  { at: 250, strength: 0 },
  { at: 430, strength: 0 },
  { at: 590, strength: 1 },
  { at: 730, strength: 1 },
  { at: 850, strength: 2 },
  { at: FULL_MS, strength: 3 },
] as const;

/**
 * 按钮的弹簧手感。tension 是压紧程度：0 松开，1 压到底，松手回弹时会短暂小于 0。
 */
export function useSpringPress() {
  const tension = useSharedValue(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  function clearTicks() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  useEffect(() => clearTicks, []);

  function press(withTicks: boolean) {
    clearTicks();
    tension.set(
      withSequence(
        // 先快后慢：越往下压阻力越大
        withTiming(1, { duration: FULL_MS, easing: Easing.out(Easing.quad) }),
        // 压到底后微微发颤，像绷着劲
        withRepeat(withTiming(0.95, { duration: 60 }), -1, true),
      ),
    );
    if (withTicks) timers.current = TICKS.map(({ at, strength }) => setTimeout(() => tensionTick(strength), at));
  }

  function release() {
    clearTicks();
    tension.set(withSpring(0, { mass: 0.6, stiffness: 320, damping: 8 }));
  }

  return { tension, press, release };
}
