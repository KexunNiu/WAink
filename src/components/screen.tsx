import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Colors, IconGradient } from '@/theme';

/** 页面容器：深靛蓝底，四角透出图标的蓝、紫、粉 */
export function Screen({ children, edges = ['top'] }: { children: ReactNode; edges?: Edge[] }) {
  return (
    <View style={styles.screen}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%">
          <Defs>
            <Glow id="glowBlue" cx="0%" cy="0%" color={Colors.sky} opacity={0.38} />
            <Glow id="glowPurple" cx="0%" cy="85%" color={Colors.lavender} opacity={0.22} />
            <Glow id="glowPink" cx="100%" cy="100%" color={Colors.primary} opacity={0.38} />
          </Defs>
          <Rect width="100%" height="100%" fill="url(#glowBlue)" />
          <Rect width="100%" height="100%" fill="url(#glowPurple)" />
          <Rect width="100%" height="100%" fill="url(#glowPink)" />
        </Svg>
      </View>
      <SafeAreaView style={styles.content} edges={edges}>
        {children}
      </SafeAreaView>
    </View>
  );
}

function Glow({ id, cx, cy, color, opacity }: { id: string; cx: string; cy: string; color: string; opacity: number }) {
  return (
    <RadialGradient id={id} cx={cx} cy={cy} r="75%">
      <Stop offset="0" stopColor={color} stopOpacity={opacity} />
      <Stop offset="1" stopColor={color} stopOpacity={0} />
    </RadialGradient>
  );
}

/** 铺满父容器的图标渐变（左上蓝 → 左下紫 → 右下粉），父容器负责圆角裁切 */
export function IconGradientFill() {
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs>
        <LinearGradient id="iconFill" x1="0%" y1="0%" x2="100%" y2="100%">
          {IconGradient.map((color, i) => (
            <Stop key={color} offset={i / (IconGradient.length - 1)} stopColor={color} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#iconFill)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { flex: 1 },
});
