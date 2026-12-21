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
import Svg, { ClipPath, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import type { Point } from '@/ai/schema';
import { Colors, Radius, Spacing } from '@/theme';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

/** 刚扫出来时那道波浪从车中心推到车身边缘用多久（只播一次） */
const WAVE_MS = 1700;
/** 波浪到边时亮起的内侧光晕：多层不同宽度的描边叠出由边缘向内变淡的效果 */
const EDGE_WIDTHS = [44, 36, 28, 20, 13, 7];

/** 波浪此刻的大小和透明度：一开始淡入，推到车身边缘附近才淡出 */
function waveState(progress: number, rx: number, ry: number, maxOpacity: number) {
  'worklet';
  return {
    rx: Math.max(0.1, rx * progress),
    ry: Math.max(0.1, ry * progress),
    opacity: maxOpacity * Math.min(1, progress * 5) * Math.min(1, Math.max(0, 1 - progress) / 0.3),
  };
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
 * 包车特效：车外变暗，车身沿轮廓画出一圈淡淡的霓虹光边。
 * 刚扫出来时，一道很淡的波浪在车身内部从中心推到边缘，沿轮廓亮一圈把车包住，然后消失。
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
    // 波浪是和车身同比例的椭圆，中心在车身正中，最后刚好盖住离中心最远的轮廓点
    const box = bounds(smooth);
    const cx = (box.minX + box.maxX) / 2;
    const cy = (box.minY + box.maxY) / 2;
    const halfW = Math.max(1, (box.maxX - box.minX) / 2);
    const halfH = Math.max(1, (box.maxY - box.minY) / 2);
    let cover = 1;
    for (const p of smooth) cover = Math.max(cover, Math.hypot((p.x - cx) / halfW, (p.y - cy) / halfH));
    return {
      d: toPath(smooth),
      length: perimeter(smooth),
      bounds: box,
      wave: { cx, cy, rx: halfW * cover, ry: halfH * cover },
    };
  }, [outline, imageWidth, imageHeight, width, height]);

  const draw = useSharedValue(0);
  const flow = useSharedValue(0);
  const pulse = useSharedValue(0);
  const wave = useSharedValue(0);

  useEffect(() => {
    if (!geometry) return;
    draw.value = 0;
    flow.value = 0;
    pulse.value = 0;
    wave.value = 0;
    draw.value = withTiming(1, {
      duration: 900,
      easing: Easing.out(Easing.cubic),
    });
    flow.value = withDelay(700, withRepeat(withTiming(1, { duration: 2400, easing: Easing.linear }), -1));
    pulse.value = withDelay(
      700,
      withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0.35, { duration: 900 })), -1),
    );
    wave.value = withDelay(250, withTiming(1, { duration: WAVE_MS, easing: Easing.out(Easing.quad) }));
  }, [geometry, draw, flow, pulse, wave]);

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

  // 波浪：一道主浪，后面跟一道更淡的余波（wave.value 要直接写在回调里，动画库才会跟踪）
  const rx = geometry?.wave.rx ?? 1;
  const ry = geometry?.wave.ry ?? 1;
  const waveProps = useAnimatedProps(() => waveState(wave.value, rx, ry, 1));
  const echoProps = useAnimatedProps(() => waveState(Math.max(0, wave.value - 0.18) / 0.82, rx, ry, 0.5));
  // 波浪推到边缘时，轮廓内侧亮一圈再淡掉
  const edgeProps = useAnimatedProps(() => ({
    strokeOpacity: 0.13 * Math.max(0, Math.min((wave.value - 0.66) / 0.2, (1 - wave.value) / 0.14)),
  }));

  if (!geometry) return null;

  const { d, bounds: b, wave: w } = geometry;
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
          {/* 波浪是一条柔和的光带：圆心透明，靠外一圈淡淡发光，边缘再淡出 */}
          <RadialGradient id="waveFill" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={Colors.glowLilac} stopOpacity={0} />
            <Stop offset="0.55" stopColor={Colors.glowPink} stopOpacity={0} />
            <Stop offset="0.8" stopColor={Colors.glowPink} stopOpacity={0.12} />
            <Stop offset="0.9" stopColor={Colors.glowLilac} stopOpacity={0.22} />
            <Stop offset="0.96" stopColor={Colors.glowCyan} stopOpacity={0.14} />
            <Stop offset="1" stopColor={Colors.glowCyan} stopOpacity={0} />
          </RadialGradient>
          <ClipPath id="wrapClip">
            <Path d={d} />
          </ClipPath>
        </Defs>

        {/* 车外变暗，让车“跳”出来 */}
        <AnimatedPath d={`${fullRect} ${d}`} fill="#000" fillRule="evenodd" animatedProps={dimProps} />
        {/* 车身内部渐变微光 */}
        <AnimatedPath d={d} fill="url(#wrapFill)" animatedProps={fillProps} />

        {/* 刚扫出来时的波浪：只在车身内部，推到边缘时沿轮廓亮一圈 */}
        <G clipPath="url(#wrapClip)">
          <AnimatedEllipse cx={w.cx} cy={w.cy} rx={0.1} ry={0.1} fill="url(#waveFill)" animatedProps={echoProps} />
          <AnimatedEllipse cx={w.cx} cy={w.cy} rx={0.1} ry={0.1} fill="url(#waveFill)" animatedProps={waveProps} />
          {EDGE_WIDTHS.map((strokeWidth) => (
            <AnimatedPath
              key={strokeWidth}
              d={d}
              fill="none"
              stroke="url(#wrapStroke)"
              strokeWidth={strokeWidth}
              strokeLinejoin="round"
              strokeOpacity={0}
              animatedProps={edgeProps}
            />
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
