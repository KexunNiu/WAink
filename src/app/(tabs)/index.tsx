import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useIsFocused } from 'expo-router';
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

import { ScanOverlay } from '@/components/scan-overlay';
import { ScreenHeader } from '@/components/ui';
import { compressPhoto, type CompressedPhoto } from '@/scan/capture';
import { Colors, Radius, Spacing, Type } from '@/theme';

type Phase = 'idle' | 'scanning' | 'done' | 'error';

// M2：扫描动画至少播放这么久。M3 接入 AI 后改为等待识别结果。
const MIN_SCAN_MS = 1500;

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
  const [error, setError] = useState<string | null>(null);
  const [todayCount, setTodayCount] = useState(0);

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

    setPhase('scanning');
    setError(null);
    haptic(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    const minDelay = new Promise((r) => setTimeout(r, MIN_SCAN_MS));

    try {
      const shot = await cameraRef.current.takePictureAsync({ quality: 0.9, shutterSound: false });
      setFrozenUri(shot.uri);
      const compressed = await compressPhoto(shot);
      await minDelay;

      setPhoto(compressed);
      setTodayCount((n) => n + 1);
      setPhase('done');
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setPhase('error');
      haptic(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error));
    }
  }

  const canPress =
    !!permission?.granted && phase !== 'scanning' && (phase !== 'idle' || (cameraReady && isFocused));

  function reset() {
    setPhase('idle');
    setFrozenUri(null);
    setError(null);
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="车辆扫描" right={<Text style={Type.label}>今日 {todayCount} 辆</Text>} />

      <View style={styles.viewport}>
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

            {phase === 'done' && photo && (
              <View style={styles.resultChip}>
                <Text style={styles.resultTitle}>已捕获</Text>
                <Text style={styles.resultMeta}>
                  {photo.width}×{photo.height} · {Math.round(photo.bytes / 1024)} KB
                </Text>
                <Text style={styles.resultNote}>AI 识别将在 M3 接入 · 点按钮继续扫描</Text>
              </View>
            )}

            {phase === 'error' && (
              <View style={[styles.resultChip, { borderColor: Colors.danger }]}>
                <Text style={[styles.resultTitle, { color: Colors.danger }]}>扫描失败</Text>
                <Text style={styles.resultNote} numberOfLines={3}>
                  {error}
                </Text>
              </View>
            )}
          </>
        )}
      </View>

      <View style={styles.controls}>
        {photo ? (
          <Image source={{ uri: photo.uri }} style={styles.thumb} />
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
  resultMeta: { ...Type.mono, marginTop: Spacing.xs },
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
