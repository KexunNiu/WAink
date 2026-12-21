import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Mask, Rect, Stop } from 'react-native-svg';

import { Colors, Spacing } from '@/theme';

const GLOW_HEIGHT = 48;

/** 扫描中：蓝粉渐变的扫描线上下扫过画面 + "SCANNING..." 闪烁 */
export function ScanOverlay({ active }: { active: boolean }) {
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(0);
  const blink = useSharedValue(1);

  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      cancelAnimation(blink);
      progress.value = 0;
      return;
    }
    progress.value = 0;
    progress.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
    blink.value = withRepeat(
      withSequence(withTiming(0.25, { duration: 400 }), withTiming(1, { duration: 400 })),
      -1,
    );
  }, [active, progress, blink]);

  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateY: progress.value * height }] }));
  const textStyle = useAnimatedStyle(() => ({ opacity: blink.value }));

  if (!active) return null;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e: LayoutChangeEvent) => setHeight(e.nativeEvent.layout.height)}>
      <View style={styles.tint} />
      <Animated.View style={[styles.line, lineStyle]}>
        <ScanLine />
      </Animated.View>
      <View style={styles.labelWrap}>
        <Animated.Text style={[styles.label, textStyle]}>SCANNING...</Animated.Text>
        <Text style={styles.sub}>正在分析车辆 · 再按一次取消</Text>
      </View>
    </View>
  );
}

/** 横向蓝 → 紫 → 粉，中间一条亮线，光晕向上下淡出 */
function ScanLine() {
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id="scanLine" x1="0%" y1="0%" x2="100%" y2="0%">
          <Stop offset="0" stopColor={Colors.sky} />
          <Stop offset="0.5" stopColor={Colors.lavender} />
          <Stop offset="1" stopColor={Colors.primary} />
        </LinearGradient>
        <LinearGradient id="scanFade" x1="0%" y1="0%" x2="0%" y2="100%">
          <Stop offset="0" stopColor="#fff" stopOpacity={0} />
          <Stop offset="0.5" stopColor="#fff" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#fff" stopOpacity={0} />
        </LinearGradient>
        <Mask id="scanMask" x="0" y="0" width="100%" height="100%">
          <Rect width="100%" height="100%" fill="url(#scanFade)" />
        </Mask>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#scanLine)" mask="url(#scanMask)" />
      <Rect y={GLOW_HEIGHT / 2 - 1.5} width="100%" height={3} fill="url(#scanLine)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  tint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(75, 189, 228, 0.06)' },
  line: { position: 'absolute', left: 0, right: 0, top: -GLOW_HEIGHT / 2, height: GLOW_HEIGHT },
  labelWrap: { position: 'absolute', left: 0, right: 0, bottom: Spacing.xl, alignItems: 'center' },
  label: {
    color: Colors.sky,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 4,
    fontFamily: 'monospace',
  },
  sub: { color: Colors.text, fontSize: 12, letterSpacing: 2, marginTop: Spacing.xs },
});
