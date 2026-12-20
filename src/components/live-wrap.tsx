import { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { Colors } from '@/theme';

import { bounds, perimeter, smoothClosed, toPath, type P } from './wrap-geometry';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface Props {
  /** 车的轮廓，视图坐标 [x0, y0, x1, y1, ...]；null 表示画面里没车 */
  points: number[] | null;
  width: number;
  height: number;
}

/**
 * 取景时的实时包车滤镜：轮廓每帧更新，光边跟着车走。
 * 和拍照后的 VehicleWrap 同一套霓虹配色，但不做“描边画出”动画（每帧都在变）。
 */
export function LiveWrap({ points, width, height }: Props) {
  const geometry = useMemo(() => {
    if (!points || points.length < 6 || width === 0 || height === 0) return null;
    const pts: P[] = [];
    for (let i = 0; i < points.length; i += 2) pts.push({ x: points[i], y: points[i + 1] });
    const smooth = smoothClosed(pts, 4);
    return { d: toPath(smooth), length: perimeter(smooth), bounds: bounds(smooth) };
  }, [points, width, height]);

  // 有车时淡入、没车时淡出
  const visible = useSharedValue(0);
  const hasCar = geometry != null;
  useEffect(() => {
    visible.value = withTiming(hasCar ? 1 : 0, { duration: hasCar ? 180 : 350 });
  }, [hasCar, visible]);
  const containerStyle = useAnimatedStyle(() => ({ opacity: visible.value }));

  // 流光一直在走，跟轮廓更新无关
  const flow = useSharedValue(0);
  useEffect(() => {
    flow.value = withRepeat(withTiming(1, { duration: 2000, easing: Easing.linear }), -1);
  }, [flow]);
  const length = geometry?.length ?? 1;
  const flowProps = useAnimatedProps(() => ({ strokeDashoffset: -length * flow.value }));

  if (!geometry) return <Animated.View style={[StyleSheet.absoluteFill, containerStyle]} pointerEvents="none" />;

  const { d, bounds: b } = geometry;
  const fullRect = `M0 0 H${width} V${height} H0 Z`;

  return (
    <Animated.View style={[StyleSheet.absoluteFill, containerStyle]} pointerEvents="none">
      <View style={StyleSheet.absoluteFill}>
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="liveStroke" x1="0" y1="0" x2={width} y2={height} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={Colors.neonPink} />
              <Stop offset="0.5" stopColor={Colors.sunsetOrange} />
              <Stop offset="1" stopColor={Colors.teal} />
            </LinearGradient>
            <LinearGradient id="liveFill" x1={b.minX} y1={b.minY} x2={b.maxX} y2={b.maxY} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={Colors.neonPink} />
              <Stop offset="1" stopColor={Colors.teal} />
            </LinearGradient>
          </Defs>

          {/* 车外压暗，车身罩一层彩色滤镜 */}
          <Path d={`${fullRect} ${d}`} fill="#000" fillOpacity={0.35} fillRule="evenodd" />
          <Path d={d} fill="url(#liveFill)" fillOpacity={0.22} />

          {/* 霓虹光边：外层宽而淡，内层细而亮 */}
          <Path d={d} fill="none" stroke="url(#liveStroke)" strokeWidth={14} strokeOpacity={0.18} strokeLinejoin="round" />
          <Path d={d} fill="none" stroke="url(#liveStroke)" strokeWidth={6} strokeOpacity={0.4} strokeLinejoin="round" />
          <Path d={d} fill="none" stroke="url(#liveStroke)" strokeWidth={2.5} strokeLinejoin="round" />
          <AnimatedPath
            d={d}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={[length * 0.08, length * 0.42]}
            animatedProps={flowProps}
          />
        </Svg>
      </View>
    </Animated.View>
  );
}
