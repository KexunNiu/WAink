import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { describeRecognitionError, MissingKeyError, recognizeVehicle, type Recognition } from '@/ai/recognize';
import type { RawRecognition } from '@/ai/schema';
import { CorrectionDialog } from '@/components/correction-dialog';
import { ScanOverlay } from '@/components/scan-overlay';
import { IconGradientFill, Screen } from '@/components/screen';
import { ScreenHeader } from '@/components/ui';
import { VehicleCard } from '@/components/vehicle-card';
import { VehicleWrap } from '@/components/vehicle-wrap';
import { ZoomSlider } from '@/components/zoom-slider';
import { correctScan, countToday, savePrice, saveScan } from '@/db/collection';
import { feedback, prepareFeedback } from '@/feedback';
import { carName, formatMoney, rarityFor, rollAccess, type Access } from '@/game/stats';
import { priceFor, type PriceQuote } from '@/pricing';
import { compressPhoto, type CompressedPhoto } from '@/scan/capture';
import { useSpringPress } from '@/scan/use-spring-press';
import { pinchZoom, toCameraZoom } from '@/scan/zoom';
import { Colors, Radius, Rarity, Spacing, Type } from '@/theme';

type Phase = 'idle' | 'scanning' | 'done' | 'error';

// 扫描动画至少播放这么久，识别再快也让动画完整走一遍
const MIN_SCAN_MS = 1200;
// 按住这么久才算瞄准，短按不会误拍。和 use-spring-press 的第一下震动对齐
const AIM_DELAY_MS = 250;

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraView>(null);

  const [cameraReady, setCameraReady] = useState(false);
  // 变焦滑杆的位置，0 是不放大
  const [zoom, setZoom] = useState(0);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null);
  const [frozenUri, setFrozenUri] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; needsKey: boolean } | null>(null);
  const [result, setResult] = useState<Recognition | null>(null);
  const [price, setPrice] = useState<PriceQuote | null>(null);
  const [access, setAccess] = useState<Access>('LOCKED');
  const [cardOpen, setCardOpen] = useState(false);
  // 入库结果；null 表示还在存
  const [saved, setSaved] = useState<{ id: number; count: number } | 'failed' | null>(null);
  const [correcting, setCorrecting] = useState(false);
  // 左下角缩略图对应的车，点进去看详情
  const [lastCarId, setLastCarId] = useState<string | null>(null);
  // 每次扫描 / 重置加一，迟到的查价结果据此丢弃
  const scanId = useRef(0);
  const scanStartedAt = useRef(0);
  // 按住扫描按钮、正在对准车
  const [aiming, setAiming] = useState(false);
  const [showHoldTip, setShowHoldTip] = useState(false);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [todayCount, setTodayCount] = useState(0);
  const router = useRouter();

  useEffect(prepareFeedback, []);

  useFocusEffect(
    useCallback(() => {
      // 过了零点、删了车之后数字会变，每次回来都重新数
      countToday().then(setTodayCount, () => {});
      // 离开时相机会卸载，回来要等它重新就绪
      return () => setCameraReady(false);
    }, []),
  );

  // 瞄准框轻微呼吸，按住时跟着按钮的弹簧一起收紧
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(withTiming(1.03, { duration: 1200, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [scale]);
  const { tension, press, release } = useSpringPress();
  const reticleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value * (1 - 0.16 * tension.value) }] }));
  // 外圈压得少、中间压得多，看起来是往里按
  const ringStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.1 * tension.value }] }));
  const coreStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.28 * tension.value }] }));

  function handlePinch(e: GestureResponderEvent) {
    const distance = touchDistance(e);
    if (!distance) {
      pinch.current = null;
      return;
    }
    // 按捏合开始时的位置算，手指来回移动也不会漂
    pinch.current ??= { distance, zoom };
    setZoom(pinchZoom(pinch.current.zoom, pinch.current.distance, distance));
  }

  function handleTap() {
    if (phase === 'idle') {
      setShowHoldTip(true);
      return;
    }
    // 扫描中再按一次是取消；刚按下的瞬间不算，避免连点误触
    if (phase === 'scanning' && Date.now() - scanStartedAt.current < MIN_SCAN_MS) return;
    reset();
  }

  function startAiming() {
    setAiming(true);
    setShowHoldTip(false);
  }

  /** 松手拍照 */
  async function handlePressOut() {
    release();
    if (!aiming) return;
    setAiming(false);
    if (!cameraRef.current || !cameraReady || !isFocused) return;

    const camera = cameraRef.current;
    setPhoto(null);
    await scan(async (id) => {
      const shot = await camera.takePictureAsync({ quality: 0.9, shutterSound: false });
      if (scanId.current === id) setFrozenUri(shot.uri);
      return compressPhoto(shot);
    });
  }

  /** 取一张照片去识别。失败后可以用同一张照片再试。 */
  async function scan(getPhoto: (id: number) => Promise<CompressedPhoto>) {
    const id = ++scanId.current;
    const cancelled = () => scanId.current !== id;
    scanStartedAt.current = Date.now();
    setPhase('scanning');
    setError(null);
    feedback('scan');
    const minDelay = new Promise((r) => setTimeout(r, MIN_SCAN_MS));

    try {
      const compressed = await getPhoto(id);
      if (cancelled()) return;
      setPhoto(compressed);
      setLastCarId(null);
      const recognition = await recognizeVehicle(compressed);
      await minDelay;
      if (cancelled()) return;

      if (!recognition.raw.is_vehicle) {
        setError({ message: '没扫到车辆，对准一辆车再试', needsKey: false });
        setPhase('error');
        feedback('noVehicle');
        return;
      }

      setResult(recognition);
      setPrice(null);
      setSaved(null);
      const door = rollAccess();
      setAccess(door);
      setTodayCount((n) => n + 1);
      setPhase('done');

      // 先亮结果，入库和查价在后台做。用户提前开始下一次扫描也照样存完。
      const saving = saveScan(recognition, compressed.uri, door);
      saving.then(
        ({ id: savedId, carId, count }) => {
          if (cancelled()) return;
          setSaved({ id: savedId, count });
          setLastCarId(carId);
          feedback('found');
        },
        () => {
          if (cancelled()) return;
          setSaved('failed');
          feedback('found');
        },
      );
      priceFor(recognition.raw).then((quote) => {
        if (!cancelled()) setPrice(quote);
        saving.then((s) => savePrice(s.id, recognition.raw, quote)).catch(() => {});
      });
    } catch (e) {
      await minDelay;
      if (cancelled()) return;
      setError({ message: describeRecognitionError(e), needsKey: e instanceof MissingKeyError });
      setPhase('error');
      feedback('error');
    }
  }

  async function applyCorrection(corrected: RawRecognition) {
    if (!result || !saved || saved === 'failed') return;
    const { carId, count } = await correctScan(saved.id, corrected);
    // 换一个编号，按旧车型查的价格回来时会被丢弃
    const id = ++scanId.current;
    setCorrecting(false);
    setResult({ ...result, raw: corrected });
    setSaved({ id: saved.id, count });
    setLastCarId(carId);
    setPrice(null);
    const quote = await priceFor(corrected);
    if (scanId.current === id) setPrice(quote);
    await savePrice(saved.id, corrected, quote).catch(() => {});
  }

  const canPress =
    !!permission?.granted && (phase !== 'idle' || (cameraReady && isFocused));

  function reset() {
    scanId.current++;
    setCardOpen(false);
    setCorrecting(false);
    setPrice(null);
    setPhase('idle');
    setFrozenUri(null);
    setError(null);
    setResult(null);
  }

  const raw = result?.raw;
  const rarity = raw && price ? Rarity[rarityFor(price.median, price.currency, raw.is_classic_or_limited)] : null;
  const accent = rarity?.color ?? Colors.textMuted;
  const priceText = price
    ? `${price.source === 'estimate' ? 'AI 估价 ' : ''}${formatMoney(price.median, price.currency)}`
    : '查价中…';

  return (
    <Screen>
      <ScreenHeader title="车辆扫描" right={<Text style={Type.label}>今日 {todayCount} 辆</Text>} />

      <View
        style={styles.viewport}
        onLayout={(e) => setViewport({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}
        onStartShouldSetResponder={(e) => phase === 'idle' && touchDistance(e) !== null}
        onMoveShouldSetResponder={(e) => phase === 'idle' && touchDistance(e) !== null}
        onResponderMove={handlePinch}
        onResponderRelease={() => {
          pinch.current = null;
        }}
        onResponderTerminate={() => {
          pinch.current = null;
        }}>
        {!permission ? (
          <ActivityIndicator color={Colors.primary} />
        ) : !permission.granted ? (
          <PermissionPrompt
            canAskAgain={permission.canAskAgain}
            onRequest={requestPermission}
          />
        ) : (
          <>
            {isFocused && (
              <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFill}
                facing="back"
                zoom={toCameraZoom(zoom)}
                animateShutter={false}
                onCameraReady={() => setCameraReady(true)}
              />
            )}
            {frozenUri && <Image source={{ uri: frozenUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}

            {phase === 'idle' && (
              <View style={styles.center} pointerEvents="none">
                <Animated.View style={[styles.reticle, reticleStyle]}>
                  {[styles.tl, styles.tr, styles.bl, styles.br].map((position, i) => (
                    <View key={i} style={[styles.corner, position, aiming && styles.cornerAiming]} />
                  ))}
                </Animated.View>
                <Text style={styles.hint}>
                  WA<Text style={{ color: Colors.primary }}>i</Text>NK it
                </Text>
                {(aiming || showHoldTip) && (
                  <Text style={styles.holdTip}>{aiming ? '对准车，松开扫描' : '按住按钮对准车，松开扫描'}</Text>
                )}
              </View>
            )}

            {phase === 'idle' && <ZoomSlider value={zoom} onChange={setZoom} />}

            <ScanOverlay active={phase === 'scanning'} />

            {phase === 'done' && result && raw && (
              <>
                <VehicleWrap
                  outline={result.outline}
                  imageWidth={result.imageWidth}
                  imageHeight={result.imageHeight}
                  width={viewport.width}
                  height={viewport.height}
                  title={carName(raw)}
                  subtitle={rarity ? `${priceText} · ${rarity.label}` : priceText}
                  accent={accent}
                />
                <View style={[styles.resultChip, { borderColor: accent }]}>
                  <View style={styles.resultHead}>
                    <Text style={[styles.resultTitle, { color: accent }]}>
                      {raw.confidence < 0.5 ? 'UNVERIFIED' : 'VEHICLE IDENTIFIED'}
                    </Text>
                    {saved === 'failed' ? (
                      <Text style={[styles.resultSaved, { color: Colors.danger }]}>没存进图鉴</Text>
                    ) : saved?.count === 1 ? (
                      <Text style={[styles.resultSaved, styles.resultNew]}>NEW!</Text>
                    ) : saved ? (
                      <Text style={styles.resultSaved}>已收集 ×{saved.count}</Text>
                    ) : null}
                  </View>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {carName(raw)}
                  </Text>
                  <Text style={styles.resultMeta} numberOfLines={1}>
                    {[raw.year_range, raw.body_type, raw.color].filter(Boolean).join(' · ')}
                  </Text>
                  {result.notice && <Text style={styles.resultNote}>{result.notice}</Text>}
                  <View style={styles.chipButtons}>
                    <Pressable style={styles.chipButton} onPress={() => setCardOpen(true)} accessibilityRole="button">
                      <Text style={styles.chipButtonText}>查看车辆卡片</Text>
                    </Pressable>
                    {saved && saved !== 'failed' && (
                      <Pressable
                        style={[styles.chipButton, styles.chipButtonQuiet, raw.confidence < 0.5 && styles.chipButtonWarn]}
                        onPress={() => setCorrecting(true)}
                        accessibilityRole="button">
                        <Text style={styles.chipButtonText}>车型不对？</Text>
                      </Pressable>
                    )}
                  </View>
                </View>
                {correcting && photo && (
                  <CorrectionDialog
                    raw={raw}
                    photo={() => Promise.resolve(photo)}
                    onCancel={() => setCorrecting(false)}
                    onSave={applyCorrection}
                  />
                )}
                <VehicleCard
                  visible={cardOpen}
                  raw={raw}
                  photoUri={photo?.uri ?? null}
                  price={price}
                  access={access}
                  isNew={saved !== 'failed' && saved?.count === 1}
                  onClose={() => setCardOpen(false)}
                />
              </>
            )}

            {phase === 'error' && error && (
              <View style={[styles.resultChip, { borderColor: Colors.danger }]}>
                <Text style={[styles.resultTitle, { color: Colors.danger }]}>扫描失败</Text>
                <Text style={styles.resultNote} numberOfLines={3}>
                  {error.message}
                </Text>
                <View style={styles.chipButtons}>
                  {error.needsKey && (
                    <Pressable
                      style={styles.chipButton}
                      onPress={() => router.navigate('/settings')}
                      accessibilityRole="button">
                      <Text style={styles.chipButtonText}>去设置 API Key</Text>
                    </Pressable>
                  )}
                  {photo && (
                    <Pressable
                      style={[styles.chipButton, error.needsKey && styles.chipButtonQuiet]}
                      onPress={() => scan(() => Promise.resolve(photo))}
                      accessibilityRole="button">
                      <Text style={styles.chipButtonText}>用这张再试</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            )}
          </>
        )}
      </View>

      <View style={styles.controls}>
        {photo ? (
          <Pressable
            disabled={!lastCarId || phase === 'scanning'}
            onPress={() => lastCarId && router.push({ pathname: '/car/[id]', params: { id: lastCarId } })}
            accessibilityRole="button"
            accessibilityLabel="查看最近扫描的车">
            <Image source={{ uri: photo.uri }} style={styles.thumb} />
          </Pressable>
        ) : (
          <View style={styles.thumb} />
        )}
        <Pressable
          onPress={handleTap}
          // 其他状态下按久一点也要当普通点击，所以只在取景时响应长按
          onLongPress={phase === 'idle' ? startAiming : undefined}
          delayLongPress={AIM_DELAY_MS}
          onPressIn={() => press(phase === 'idle')}
          onPressOut={handlePressOut}
          // 对准时手指难免滑开按钮，不算松手
          pressRetentionOffset={400}
          disabled={!canPress}
          accessibilityRole="button"
          accessibilityLabel={phase === 'idle' ? '按住对准，松开扫描' : phase === 'scanning' ? '取消扫描' : '继续扫描'}>
          <Animated.View
            style={[
              styles.scanButton,
              !canPress && { opacity: 0.35 },
              phase === 'scanning' && { borderColor: Colors.sky, shadowColor: Colors.sky },
              ringStyle,
            ]}>
            {phase === 'scanning' ? (
              <ActivityIndicator color={Colors.sky} size="large" />
            ) : (
              <Animated.View style={[styles.scanButtonInner, phase !== 'idle' && styles.scanButtonReset, coreStyle]}>
                <IconGradientFill />
              </Animated.View>
            )}
          </Animated.View>
        </Pressable>
        <View style={styles.thumbSpacer} />
      </View>
    </Screen>
  );
}

/** 两根手指的距离；不是两指时返回 null */
function touchDistance(e: GestureResponderEvent): number | null {
  const [a, b, c] = e.nativeEvent.touches;
  return a && b && !c ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : null;
}

function PermissionPrompt({ canAskAgain, onRequest }: { canAskAgain: boolean; onRequest: () => void }) {
  return (
    <View style={styles.permission}>
      <Text style={Type.heading}>需要相机权限</Text>
      <Text style={styles.permissionText}>WAink 用相机拍下车辆，再交给 AI 识别车型。</Text>
      <Pressable
        style={styles.permissionButton}
        onPress={canAskAgain ? onRequest : () => Linking.openSettings()}
        accessibilityRole="button">
        <Text style={styles.permissionButtonText}>{canAskAgain ? '允许使用相机' : '去系统设置开启'}</Text>
      </Pressable>
    </View>
  );
}

const CORNER = 36;
const BORDER = 4;

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
    marginHorizontal: Spacing.lg,
    borderRadius: Radius.lg,
    backgroundColor: '#0B0A1C',
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  reticle: { width: '75%', aspectRatio: 1.4 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: Colors.sky },
  cornerAiming: { borderColor: Colors.primary },
  tl: { top: 0, left: 0, borderTopWidth: BORDER, borderLeftWidth: BORDER },
  tr: { top: 0, right: 0, borderTopWidth: BORDER, borderRightWidth: BORDER },
  bl: { bottom: 0, left: 0, borderBottomWidth: BORDER, borderLeftWidth: BORDER },
  br: { bottom: 0, right: 0, borderBottomWidth: BORDER, borderRightWidth: BORDER },
  hint: {
    ...Type.heading,
    marginTop: Spacing.xl,
    textShadowColor: '#000',
    textShadowRadius: 6,
  },
  holdTip: { color: Colors.text, fontSize: 13, marginTop: Spacing.xs, textShadowColor: '#000', textShadowRadius: 6 },
  resultChip: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: Spacing.lg,
    backgroundColor: 'rgba(18, 16, 42, 0.88)',
    borderColor: Colors.sky,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
  resultTitle: { color: Colors.sky, fontSize: 16, fontWeight: '900', letterSpacing: 3 },
  resultHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  resultSaved: { color: Colors.textMuted, fontSize: 12, fontWeight: '800' },
  resultNew: {
    color: Colors.text,
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    letterSpacing: 1,
  },
  resultName: { ...Type.heading, marginTop: Spacing.xs, textTransform: 'uppercase' },
  resultMeta: { ...Type.mono, fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  chipButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.md },
  chipButtonQuiet: { backgroundColor: Colors.cardBorder },
  chipButtonWarn: { backgroundColor: 'rgba(255, 197, 61, 0.35)' },
  chipButton: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primary,
  },
  chipButtonText: { color: Colors.text, fontWeight: '800' },
  resultNote: { color: Colors.textMuted, fontSize: 12, marginTop: Spacing.sm },
  permission: { alignItems: 'center', padding: Spacing.xl, gap: Spacing.md },
  permissionText: { color: Colors.textMuted, textAlign: 'center', lineHeight: 20 },
  permissionButton: {
    marginTop: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: Radius.pill,
    backgroundColor: Colors.primary,
  },
  permissionButtonText: { color: Colors.text, fontWeight: '800', letterSpacing: 1 },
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
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.primary,
    shadowOpacity: 0.8,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  scanButtonInner: {
    width: 58,
    height: 58,
    borderRadius: Radius.pill,
    overflow: 'hidden',
  },
  scanButtonReset: { width: 30, height: 30, borderRadius: Radius.sm },
});
