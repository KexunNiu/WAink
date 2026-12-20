import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScreenHeader } from '@/components/ui';
import { Colors, Radius, Spacing, Type } from '@/theme';

// M1：扫描页布局占位。M2 会把中间区域换成实时相机画面。
export default function ScanScreen() {
  // 瞄准框轻微呼吸
  const scale = useSharedValue(1);

  useEffect(() => {
    scale.value = withRepeat(
      withTiming(1.03, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [scale]);

  const reticleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="车辆扫描" right={<Text style={Type.label}>今日 0 辆</Text>} />

      <View style={styles.viewport}>
        <Animated.View style={[styles.reticle, reticleStyle]}>
          <View style={[styles.corner, styles.tl]} />
          <View style={[styles.corner, styles.tr]} />
          <View style={[styles.corner, styles.bl]} />
          <View style={[styles.corner, styles.br]} />
        </Animated.View>
        <Text style={styles.hint}>对准一辆车</Text>
        <Text style={styles.subHint}>相机将在 M2 接入</Text>
      </View>

      <View style={styles.controls}>
        <View style={styles.thumb} />
        <Pressable
          style={({ pressed }) => [styles.scanButton, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="扫描">
          <View style={styles.scanButtonInner} />
        </Pressable>
        <View style={styles.thumbSpacer} />
      </View>
    </SafeAreaView>
  );
}

const CORNER = 36;
const BORDER = 4;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  viewport: {
    flex: 1,
    marginHorizontal: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: '#07070B',
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  reticle: { width: '75%', aspectRatio: 1.4 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: Colors.scanGreen },
  tl: { top: 0, left: 0, borderTopWidth: BORDER, borderLeftWidth: BORDER },
  tr: { top: 0, right: 0, borderTopWidth: BORDER, borderRightWidth: BORDER },
  bl: { bottom: 0, left: 0, borderBottomWidth: BORDER, borderLeftWidth: BORDER },
  br: { bottom: 0, right: 0, borderBottomWidth: BORDER, borderRightWidth: BORDER },
  hint: { ...Type.heading, marginTop: Spacing.xl },
  subHint: { ...Type.label, marginTop: Spacing.xs },
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.xl,
  },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: Radius.sm,
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  thumbSpacer: { width: 48 },
  scanButton: {
    width: 78,
    height: 78,
    borderRadius: Radius.pill,
    borderWidth: 4,
    borderColor: Colors.neonPink,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.neonPink,
    shadowOpacity: 0.8,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  scanButtonInner: {
    width: 58,
    height: 58,
    borderRadius: Radius.pill,
    backgroundColor: Colors.neonPink,
  },
});
