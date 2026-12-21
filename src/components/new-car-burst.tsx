import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

import { Colors, Radius, Spacing } from '@/theme';

const PARTICLES = 18;
const BURST_MS = 1100;

/** 第一次收集到某款车：NEW! 弹出来，周围炸开一圈霓虹粒子，播完自动消失 */
export function NewCarBurst({ color }: { color: string }) {
  const burst = useSharedValue(0);
  const badge = useSharedValue(0);
  const fade = useSharedValue(1);

  useEffect(() => {
    burst.value = withTiming(1, { duration: BURST_MS, easing: Easing.out(Easing.cubic) });
    badge.value = withSpring(1, { damping: 9, stiffness: 160 });
    fade.value = withDelay(BURST_MS, withTiming(0, { duration: 350 }));
  }, [burst, badge, fade]);

  const badgeStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ scale: badge.value }, { rotate: '-6deg' }],
  }));

  return (
    <View style={styles.layer} pointerEvents="none">
      {Array.from({ length: PARTICLES }, (_, i) => (
        <Particle key={i} index={i} progress={burst} color={[color, Colors.neonPink, Colors.teal][i % 3]} />
      ))}
      <Animated.View style={[styles.badge, badgeStyle]}>
        <Text style={styles.text}>NEW!</Text>
      </Animated.View>
    </View>
  );
}

function Particle({ index, progress, color }: { index: number; progress: SharedValue<number>; color: string }) {
  const angle = (index / PARTICLES) * 2 * Math.PI;
  // 远近错开，不要排成整齐的圆
  const distance = 95 + ((index * 37) % 60);
  const style = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.1, 0.6, 1], [0, 1, 1, 0]),
    transform: [
      { translateX: Math.cos(angle) * distance * progress.value },
      { translateY: Math.sin(angle) * distance * progress.value },
      { rotate: `${angle}rad` },
      { scaleX: 1.6 - progress.value },
    ],
  }));
  return <Animated.View style={[styles.particle, { backgroundColor: color, shadowColor: color }, style]} />;
}

const styles = StyleSheet.create({
  // 放在画面上部，不挡住下面的结果
  layer: { position: 'absolute', left: 0, right: 0, top: 0, height: '45%', alignItems: 'center', justifyContent: 'center' },
  particle: {
    position: 'absolute',
    width: 16,
    height: 5,
    borderRadius: Radius.pill,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  badge: {
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    backgroundColor: Colors.neonPink,
  },
  text: { color: Colors.text, fontSize: 34, fontWeight: '900', fontStyle: 'italic', letterSpacing: 4 },
});
