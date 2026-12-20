import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import type { Point } from '@/ai/schema';
import { Colors, Radius, Spacing } from '@/theme';

import { bounds, coverTransform, perimeter, smoothClosed, toPath } from './wrap-geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Props {
  /** 车辆轮廓，单位是原图像素 */
  outline: Point[];
  imageWidth: number;
  imageHeight: number;
  /** 画面容器尺寸（图片以 cover 方式铺满） */
  width: number;
  height: number;
  /** 车辆上方的标签 */
  title?: string;
  subtitle?: string;
  accent?: string;
}

/**
 * 包车特效：车外变暗，车身沿轮廓画出一圈流动的霓虹渐变光边，车身内部轻微发光。
 * 轮廓来自 AI（方案 A），所以是近似形状，先平滑再绘制。
 */
export function VehicleWrap({ outline, imageWidth, imageHeight, width, height, title, subtitle, accent }: Props) {
  const geometry = useMemo(() => {
    if (outline.length < 3 || width === 0 || height === 0) return null;
    // 图片按 cover 铺满容器：等比放大到盖住容器，多出来的部分居中裁掉
    const screen = outline.map(coverTransform(imageWidth, imageHeight, width, height));
    const smooth = outline.length > 4 ? smoothClosed(screen, 8) : screen;
    return {
      d: toPath(smooth),
      length: perimeter(smooth),
      bounds: bounds(smooth),
    };
  }, [outline, imageWidth, imageHeight, width, height]);

  const draw = useSharedValue(0);
  const flow = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!geometry) return;
    draw.value = 0;
    flow.value = 0;
    pulse.value = 0;
    draw.value = withTiming(1, { duration: 900, easing: Easing.out(Easing.cubic) });
    flow.value = withDelay(700, withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1));
    pulse.value = withDelay(
      700,
      withRepeat(
        withSequence(withTiming(1, { duration: 900 }), withTiming(0.35, { duration: 900 })),
        -1,
      ),
    );
  }, [geometry, draw, flow, pulse]);

  const length = geometry?.length ?? 1;

  // 光边从起点沿轮廓画一圈
  const drawProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - draw.value),
  }));
  // 一段亮光沿轮廓不停流动
  const flowProps = useAnimatedProps(() => ({
    strokeDashoffset: -length * flow.value,
    strokeOpacity: draw.value,
  }));
  const fillProps = useAnimatedProps(() => ({ fillOpacity: 0.08 + 0.12 * pulse.value }));
  const dimProps = useAnimatedProps(() => ({ fillOpacity: 0.5 * draw.value }));

  if (!geometry) return null;

  const { d, bounds: b } = geometry;
  const fullRect = `M0 0 H${width} V${height} H0 Z`;
  const tagTop = Math.max(Spacing.sm, b.minY - 58);
  const tagLeft = Math.min(Math.max(Spacing.sm, b.minX), Math.max(Spacing.sm, width - 220));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="wrapStroke" x1="0" y1="0" x2={width} y2={height} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={Colors.neonPink} />
            <Stop offset="0.5" stopColor={Colors.sunsetOrange} />
            <Stop offset="1" stopColor={Colors.teal} />
          </LinearGradient>
          <LinearGradient id="wrapFill" x1={b.minX} y1={b.minY} x2={b.maxX} y2={b.maxY} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={Colors.neonPink} />
            <Stop offset="1" stopColor={Colors.teal} />
          </LinearGradient>
        </Defs>

        {/* 车外变暗，让车“跳”出来 */}
        <AnimatedPath d={`${fullRect} ${d}`} fill="#000" fillRule="evenodd" animatedProps={dimProps} />
        {/* 车身内部渐变微光 */}
        <AnimatedPath d={d} fill="url(#wrapFill)" animatedProps={fillProps} />

        {/* 三层描边模拟霓虹光晕：外层宽而淡，内层细而亮 */}
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={16}
          strokeOpacity={0.18}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={7}
          strokeOpacity={0.4}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />

        {/* 流动的亮光 */}
        <AnimatedPath
          d={d}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={3.5}
          strokeLinecap="round"
          strokeDasharray={[length * 0.08, length * 0.42]}
          animatedProps={flowProps}
        />
      </Svg>

      {title ? (
        <View style={[styles.tag, { top: tagTop, left: tagLeft, borderColor: accent ?? Colors.neonPink }]}>
          <Text style={styles.tagTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.tagSub, { color: accent ?? Colors.neonPink }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    position: 'absolute',
    maxWidth: 220,
    backgroundColor: 'rgba(11, 11, 16, 0.85)',
    borderLeftWidth: 3,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.sm,
  },
  tagTitle: { color: Colors.text, fontWeight: '900', fontSize: 15, letterSpacing: 1, textTransform: 'uppercase' },
  tagSub: { fontFamily: 'monospace', fontWeight: '700', fontSize: 13, marginTop: 2 },
});
