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
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Stop } from 'react-native-svg';

import type { Point } from '@/ai/schema';
import { Colors, Radius, Spacing } from '@/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** 同时在车身上扩散的波纹圈数 */
const RIPPLES = 3;
/** 一圈波纹从中心扩到车身边缘用多久 */
const RIPPLE_MS = 2600;

/** 第 k 圈波纹此刻的半径和透明度：错开 1/RIPPLES 个周期，越往外越淡，刚冒头时也淡入 */
function rippleRing(progress: number, k: number, reach: number, maxOpacity: number) {
  'worklet';
  const t = (progress + k / RIPPLES) % 1;
  return { r: Math.max(0.1, reach * t), strokeOpacity: maxOpacity * (1 - t) * Math.min(1, t * 6) };
}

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
 * 包车特效：车外变暗，车身沿轮廓画出一圈淡淡的霓虹光边，波纹从车身中心一圈圈向外扩散到边缘。
 * 轮廓来自 AI（方案 A），所以是近似形状，先平滑再绘制。
 */
export function VehicleWrap({ outline, imageWidth, imageHeight, width, height, title, subtitle, accent }: Props) {
  const geometry = useMemo(() => {
    if (outline.length < 3 || width === 0 || height === 0) return null;
    // 图片按 cover 铺满容器：等比放大到盖住容器，多出来的部分居中裁掉
    const scale = Math.max(width / imageWidth, height / imageHeight);
    const offsetX = (width - imageWidth * scale) / 2;
    const offsetY = (height - imageHeight * scale) / 2;
    const screen = outline.map((p) => ({
      x: p.x * scale + offsetX,
      y: p.y * scale + offsetY,
    }));
    const smooth = outline.length > 4 ? smoothClosed(screen, 8) : screen;
    // 波纹的中心和半径：中心取轮廓点的平均，半径到最远的轮廓点为止
    let cx = 0;
    let cy = 0;
    for (const p of smooth) {
      cx += p.x;
      cy += p.y;
    }
    cx /= smooth.length;
    cy /= smooth.length;
    let reach = 1;
    for (const p of smooth) reach = Math.max(reach, Math.hypot(p.x - cx, p.y - cy));
    return {
      d: toPath(smooth),
      length: perimeter(smooth),
      bounds: bounds(smooth),
      center: { x: cx, y: cy, reach },
    };
  }, [outline, imageWidth, imageHeight, width, height]);

  const draw = useSharedValue(0);
  const flow = useSharedValue(0);
  const pulse = useSharedValue(0);
  const ripple = useSharedValue(0);

  useEffect(() => {
    if (!geometry) return;
    draw.value = 0;
    flow.value = 0;
    pulse.value = 0;
    ripple.value = 0;
    draw.value = withTiming(1, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    });
    flow.value = withDelay(700, withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1));
    pulse.value = withDelay(
      700,
      withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0.35, { duration: 900 })), -1),
    );
    ripple.value = withDelay(400, withRepeat(withTiming(1, { duration: RIPPLE_MS, easing: Easing.linear }), -1));
  }, [geometry, draw, flow, pulse, ripple]);

  const length = geometry?.length ?? 1;

  // 光边从起点沿轮廓画一圈
  const drawProps = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - draw.value),
  }));
  // 一段亮光沿轮廓不停流动
  const flowProps = useAnimatedProps(() => ({
    strokeDashoffset: -length * flow.value,
    strokeOpacity: 0.6 * draw.value,
  }));
  const fillProps = useAnimatedProps(() => ({
    fillOpacity: 0.04 + 0.06 * pulse.value,
  }));
  const dimProps = useAnimatedProps(() => ({ fillOpacity: 0.45 * draw.value }));

  // 波纹：RIPPLES 圈错开相位，半径从 0 扩到车身最远处，越往外越淡（刚冒头时也淡入）
  const reach = geometry?.center.reach ?? 1;
  // 注意：ripple.value 要直接写在每个回调里，动画库才会跟踪它
  const ring0 = useAnimatedProps(() => rippleRing(ripple.value, 0, reach, 0.55));
  const ring1 = useAnimatedProps(() => rippleRing(ripple.value, 1, reach, 0.55));
  const ring2 = useAnimatedProps(() => rippleRing(ripple.value, 2, reach, 0.55));
  const glow0 = useAnimatedProps(() => rippleRing(ripple.value, 0, reach, 0.18));
  const glow1 = useAnimatedProps(() => rippleRing(ripple.value, 1, reach, 0.18));
  const glow2 = useAnimatedProps(() => rippleRing(ripple.value, 2, reach, 0.18));
  const rings = [
    [ring0, glow0],
    [ring1, glow1],
    [ring2, glow2],
  ];

  if (!geometry) return null;

  const { d, bounds: b, center } = geometry;
  const fullRect = `M0 0 H${width} V${height} H0 Z`;
  const tagTop = Math.max(Spacing.sm, b.minY - 58);
  const tagLeft = Math.min(Math.max(Spacing.sm, b.minX), Math.max(Spacing.sm, width - 220));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="wrapStroke" x1="0" y1="0" x2={width} y2={height} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={Colors.glowPink} />
            <Stop offset="0.5" stopColor={Colors.glowLilac} />
            <Stop offset="1" stopColor={Colors.glowCyan} />
          </LinearGradient>
          <LinearGradient id="wrapFill" x1={b.minX} y1={b.minY} x2={b.maxX} y2={b.maxY} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor={Colors.glowPink} />
            <Stop offset="1" stopColor={Colors.glowCyan} />
          </LinearGradient>
          <ClipPath id="wrapClip">
            <Path d={d} />
          </ClipPath>
        </Defs>

        {/* 车外变暗，让车“跳”出来 */}
        <AnimatedPath d={`${fullRect} ${d}`} fill="#000" fillRule="evenodd" animatedProps={dimProps} />
        {/* 车身内部渐变微光 */}
        <AnimatedPath d={d} fill="url(#wrapFill)" animatedProps={fillProps} />

        {/* 从车身中心向外扩散的波纹，只在车身范围内显示 */}
        <G clipPath="url(#wrapClip)">
          {rings.map(([line, glow], k) => (
            <G key={k}>
              <AnimatedCircle
                cx={center.x}
                cy={center.y}
                r={0.1}
                fill="none"
                stroke="url(#wrapStroke)"
                strokeWidth={10}
                animatedProps={glow}
              />
              <AnimatedCircle
                cx={center.x}
                cy={center.y}
                r={0.1}
                fill="none"
                stroke="url(#wrapStroke)"
                strokeWidth={2}
                animatedProps={line}
              />
            </G>
          ))}
        </G>

        {/* 三层描边模拟霓虹光晕：外层宽而淡，内层细而亮 */}
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={12}
          strokeOpacity={0.1}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={5}
          strokeOpacity={0.22}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />
        <AnimatedPath
          d={d}
          fill="none"
          stroke="url(#wrapStroke)"
          strokeWidth={1.5}
          strokeOpacity={0.75}
          strokeLinejoin="round"
          strokeDasharray={[length, length]}
          animatedProps={drawProps}
        />

        {/* 流动的亮光 */}
        <AnimatedPath
          d={d}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeDasharray={[length * 0.08, length * 0.42]}
          animatedProps={flowProps}
        />
      </Svg>

      {title ? (
        <View
          style={[
            styles.tag,
            {
              top: tagTop,
              left: tagLeft,
              borderColor: accent ?? Colors.neonPink,
            },
          ]}
        >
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

// ---- 几何工具 ----

type P = { x: number; y: number };

/** 闭合 Catmull-Rom 平滑：把 AI 给的折线变成顺滑曲线（采样成密集折线，方便算周长） */
function smoothClosed(points: P[], samples: number): P[] {
  const n = points.length;
  const out: P[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let s = 0; s < samples; s++) {
      const t = s / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

function toPath(points: P[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' Z';
}

function perimeter(points: P[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return Math.max(sum, 1);
}

function bounds(points: P[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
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
  tagTitle: {
    color: Colors.text,
    fontWeight: '900',
    fontSize: 15,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  tagSub: {
    fontFamily: 'monospace',
    fontWeight: '700',
    fontSize: 13,
    marginTop: 2,
  },
});
