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

import { Colors, Spacing } from '@/theme';

/** 扫描中：绿色扫描线上下扫过画面 + "SCANNING..." 闪烁 */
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
        <View style={styles.glow} />
      </Animated.View>
      <View style={styles.labelWrap}>
        <Animated.Text style={[styles.label, textStyle]}>SCANNING...</Animated.Text>
        <Text style={styles.sub}>正在分析车辆 · 再按一次取消</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tint: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(61, 255, 138, 0.06)' },
  line: { position: 'absolute', left: 0, right: 0, top: -1, height: 2, backgroundColor: Colors.scanGreen },
  glow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: -18,
    height: 36,
    backgroundColor: 'rgba(61, 255, 138, 0.18)',
  },
  labelWrap: { position: 'absolute', left: 0, right: 0, bottom: Spacing.xl, alignItems: 'center' },
  label: {
    color: Colors.scanGreen,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 4,
    fontFamily: 'monospace',
  },
  sub: { color: Colors.text, fontSize: 12, letterSpacing: 2, marginTop: Spacing.xs },
});
