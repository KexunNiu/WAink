import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeRecognitionError, MissingKeyError, recognizeVehicle, type Recognition } from '@/ai/recognize';
import { ScanOverlay } from '@/components/scan-overlay';
import { ScreenHeader } from '@/components/ui';
import { VehicleCard } from '@/components/vehicle-card';
import { VehicleWrap } from '@/components/vehicle-wrap';
import { countToday, savePrice, saveScan } from '@/db/collection';
import { formatMoney, rarityFor, rollAccess, type Access } from '@/game/stats';
import { priceFor, type PriceQuote } from '@/pricing';
import { compressPhoto, type CompressedPhoto } from '@/scan/capture';
import { Colors, Radius, Rarity, Spacing, Type } from '@/theme';

type Phase = 'idle' | 'scanning' | 'done' | 'error';

// 扫描动画至少播放这么久，识别再快也让动画完整走一遍
const MIN_SCAN_MS = 1200;

function haptic(fn: () => Promise<void>) {
  if (Platform.OS !== 'web') fn().catch(() => {});
}

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const isFocused = useIsFocused();
  const cameraRef = useRef<CameraView>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [photo, setPhoto] = useState<CompressedPhoto | null>(null);
  const [frozenUri, setFrozenUri] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; needsKey: boolean } | null>(null);
  const [result, setResult] = useState<Recognition | null>(null);
  const [price, setPrice] = useState<PriceQuote | null>(null);
  const [access, setAccess] = useState<Access>('LOCKED');
  const [cardOpen, setCardOpen] = useState(false);
  // 入库结果；null 表示还在存
  const [saved, setSaved] = useState<{ count: number } | 'failed' | null>(null);
  // 左下角缩略图对应的车，点进去看详情
  const [lastCarId, setLastCarId] = useState<string | null>(null);
  // 每次扫描 / 重置加一，迟到的查价结果据此丢弃
  const scanId = useRef(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [todayCount, setTodayCount] = useState(0);
  const router = useRouter();

  useEffect(() => {
    countToday().then(setTodayCount, () => {});
  }, []);

  // 瞄准框轻微呼吸
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.value = withRepeat(withTiming(1.03, { duration: 1200, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [scale]);
  const reticleStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  async function handleScan() {
    if (phase === 'scanning') return;
    if (phase === 'done' || phase === 'error') {
      reset();
      return;
    }
    if (!cameraRef.current || !cameraReady || !isFocused) return;

    const id = ++scanId.current;
    setPhase('scanning');
    setError(null);
    haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    const minDelay = new Promise((r) => setTimeout(r, MIN_SCAN_MS));

    try {
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.9, shutterSound: false });
      setFrozenUri(shot.uri);
      const compressed = await compressPhoto(shot);
      setPhoto(compressed);
      setLastCarId(null);
      const recognition = await recognizeVehicle(compressed);
      await minDelay;

      if (!recognition.raw.is_vehicle) {
        setError({ message: '没扫到车辆，对准一辆车再试', needsKey: false });
        setPhase('error');
        haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
        return;
      }

      setResult(recognition);
      setPrice(null);
      setSaved(null);
      const door = rollAccess();
      setAccess(door);
      setTodayCount((n) => n + 1);
      setPhase('done');
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));

      // 先亮结果，入库和查价在后台做。用户提前开始下一次扫描也照样存完。
      const saving = saveScan(recognition, compressed.uri, door);
      saving.then(
        ({ carId, count }) => {
          if (scanId.current === id) setSaved({ count });
          setLastCarId(carId);
          if (count === 1) haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
        },
        () => {
          if (scanId.current === id) setSaved('failed');
        },
      );
      priceFor(recognition.raw).then((quote) => {
        if (scanId.current === id) setPrice(quote);
        saving.then((scan) => savePrice(scan.id, quote)).catch(() => {});
      });
    } catch (e) {
      await minDelay;
      setError({ message: describeRecognitionError(e), needsKey: e instanceof MissingKeyError });
      setPhase('error');
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
    }
  }

  const canPress =
    !!permission?.granted && phase !== 'scanning' && (phase !== 'idle' || (cameraReady && isFocused));

  function reset() {
    scanId.current++;
    setCardOpen(false);
    setPrice(null);
    setPhase('idle');
    setFrozenUri(null);
    setError(null);
    setResult(null);
  }

  const raw = result?.raw;
  const rarity = raw && price ? Rarity[rarityFor(price.median, price.currency, raw.is_classic_or_limited)] : null;
  const accent = rarity?.color ?? Colors.neonPink;
  const priceText = price
    ? `${price.source === 'estimate' ? 'AI 估价 ' : ''}${formatMoney(price.median, price.currency)}`
    : '查价中…';

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="车辆扫描" right={<Text style={Type.label}>今日 {todayCount} 辆</Text>} />

      <View
        style={styles.viewport}
        onLayout={(e) => setViewport({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {!permission ? (
          <ActivityIndicator color={Colors.neonPink} />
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
                animateShutter={false}
                onCameraReady={() => setCameraReady(true)}
              />
            )}
            {frozenUri && <Image source={{ uri: frozenUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />}

            {phase === 'idle' && (
              <View style={styles.center} pointerEvents="none">
                <Animated.View style={[styles.reticle, reticleStyle]}>
                  <View style={[styles.corner, styles.tl]} />
                  <View style={[styles.corner, styles.tr]} />
                  <View style={[styles.corner, styles.bl]} />
                  <View style={[styles.corner, styles.br]} />
                </Animated.View>
                <Text style={styles.hint}>对准一辆车</Text>
              </View>
            )}

            <ScanOverlay active={phase === 'scanning'} />

            {phase === 'done' && result && raw && (
              <>
                <VehicleWrap
                  outline={result.outline}
                  imageWidth={result.imageWidth}
                  imageHeight={result.imageHeight}
                  width={viewport.width}
                  height={viewport.height}
                  title={`${raw.make} ${raw.model}`}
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
                    {raw.make} {raw.model}
                  </Text>
                  <Text style={styles.resultMeta} numberOfLines={1}>
                    {[raw.year_range, raw.body_type, raw.color].filter(Boolean).join(' · ')}
                  </Text>
                  {result.notice && <Text style={styles.resultNote}>{result.notice}</Text>}
                  <Pressable style={styles.chipButton} onPress={() => setCardOpen(true)} accessibilityRole="button">
                    <Text style={styles.chipButtonText}>查看车辆卡片</Text>
                  </Pressable>
                </View>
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
                {error.needsKey && (
                  <Pressable
                    style={styles.chipButton}
                    onPress={() => router.navigate('/settings')}
                    accessibilityRole="button">
                    <Text style={styles.chipButtonText}>去设置 API Key</Text>
                  </Pressable>
                )}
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
          onPress={handleScan}
          disabled={!canPress}
          style={({ pressed }) => [
            styles.scanButton,
            pressed && { opacity: 0.7 },
            !canPress && phase !== 'scanning' && { opacity: 0.35 },
            phase === 'scanning' && { borderColor: Colors.scanGreen, shadowColor: Colors.scanGreen },
          ]}
          accessibilityRole="button"
          accessibilityLabel={phase === 'idle' ? '扫描' : '继续扫描'}>
          {phase === 'scanning' ? (
            <ActivityIndicator color={Colors.scanGreen} size="large" />
          ) : (
            <View style={[styles.scanButtonInner, phase !== 'idle' && styles.scanButtonReset]} />
          )}
        </Pressable>
        <View style={styles.thumbSpacer} />
      </View>
    </SafeAreaView>
  );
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
  center: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
  reticle: { width: '75%', aspectRatio: 1.4 },
  corner: { position: 'absolute', width: CORNER, height: CORNER, borderColor: Colors.scanGreen },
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
  resultChip: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    bottom: Spacing.lg,
    backgroundColor: 'rgba(11, 11, 16, 0.88)',
    borderColor: Colors.scanGreen,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
  resultTitle: { color: Colors.scanGreen, fontSize: 16, fontWeight: '900', letterSpacing: 3 },
  resultHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  resultSaved: { color: Colors.textMuted, fontSize: 12, fontWeight: '800' },
  resultNew: {
    color: Colors.text,
    backgroundColor: Colors.neonPink,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: Radius.sm,
    overflow: 'hidden',
    letterSpacing: 1,
  },
  resultName: { ...Type.heading, marginTop: Spacing.xs, textTransform: 'uppercase' },
  resultMeta: { ...Type.mono, fontSize: 13, color: Colors.textMuted, marginTop: 2 },
  chipButton: {
    alignSelf: 'flex-start',
    marginTop: Spacing.md,
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.neonPink,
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
    backgroundColor: Colors.neonPink,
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
  scanButtonReset: { width: 30, height: 30, borderRadius: Radius.sm },
});
