import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { RawRecognition } from '@/ai/schema';
import { CorrectionDialog } from '@/components/correction-dialog';
import { SectionLabel } from '@/components/ui';
import { VehicleDetails } from '@/components/vehicle-card';
import { correctScan, deleteCar, listScans, savePrice, type SavedScan } from '@/db/collection';
import { priceFor } from '@/pricing';
import { compressPhoto } from '@/scan/capture';
import { Colors, Radius, Spacing, Type } from '@/theme';

const formatDate = (time: number) =>
  new Date(time).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' });

export default function CarScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [scans, setScans] = useState<SavedScan[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [correcting, setCorrecting] = useState(false);

  useEffect(() => {
    let active = true;
    listScans(id)
      .catch(() => [])
      .then((list) => active && setScans(list));
    return () => {
      active = false;
    };
  }, [id]);

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/collection');
  }

  async function applyCorrection(raw: RawRecognition) {
    if (!scan) return;
    const { carId } = await correctScan(scan.id, raw);
    setCorrecting(false);
    setScans(null);
    const quote = await priceFor(raw);
    await savePrice(scan.id, raw, quote).catch(() => {});
    if (carId === id) setScans(await listScans(id).catch(() => []));
    else router.replace({ pathname: '/car/[id]', params: { id: carId } });
  }

  function confirmDelete() {
    const doDelete = async () => {
      try {
        await deleteCar(id);
        goBack();
      } catch {
        if (Platform.OS !== 'web') Alert.alert('删除失败', '请再试一次');
      }
    };
    const message = `${scans?.length ?? 0} 次扫描记录和照片都会删除，不能恢复。`;
    if (Platform.OS === 'web') {
      if (window.confirm(message)) doDelete();
      return;
    }
    Alert.alert('从图鉴删除这款车？', message, [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: doDelete },
    ]);
  }

  const scan = scans?.find((s) => s.id === selectedId) ?? scans?.[0];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.bar}>
        <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="返回">
          <Ionicons name="chevron-back" size={28} color={Colors.text} />
        </Pressable>
        {scan && (
          <View style={styles.actions}>
            <Pressable
              onPress={() => setCorrecting(true)}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="修改车型">
              <Ionicons name="create-outline" size={23} color={Colors.textMuted} />
            </Pressable>
            <Pressable onPress={confirmDelete} hitSlop={12} accessibilityRole="button" accessibilityLabel="删除这款车">
              <Ionicons name="trash-outline" size={22} color={Colors.textMuted} />
            </Pressable>
          </View>
        )}
      </View>

      {!scans ? (
        <ActivityIndicator color={Colors.neonPink} style={styles.empty} />
      ) : !scan ? (
        <Text style={[Type.heading, styles.empty]}>图鉴里没有这款车</Text>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <VehicleDetails
            key={scan.id}
            raw={scan.raw}
            photoUri={scan.photoUri}
            price={scan.price}
            access={scan.access}
          />

          <View style={styles.history}>
            <SectionLabel>扫描记录 ×{scans.length}</SectionLabel>
            <Text style={styles.note}>首次收集 {formatDate(scans[scans.length - 1].scannedAt)}</Text>
            <Text style={styles.note}>当前显示 {formatDate(scan.scannedAt)}</Text>
            {scans.length > 1 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
                {scans.map((s) => (
                  <Pressable
                    key={s.id}
                    onPress={() => setSelectedId(s.id)}
                    accessibilityRole="button"
                    accessibilityLabel={formatDate(s.scannedAt)}
                    accessibilityState={{ selected: s.id === scan.id }}>
                    <Image
                      source={{ uri: s.photoUri }}
                      style={[styles.photo, s.id === scan.id && { borderColor: Colors.neonPink }]}
                      contentFit="cover"
                    />
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        </ScrollView>
      )}
      {correcting && scan && (
        <CorrectionDialog
          raw={scan.raw}
          photo={() => compressPhoto({ uri: scan.photoUri, width: 0, height: 0 })}
          onCancel={() => setCorrecting(false)}
          onSave={applyCorrection}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  actions: { flexDirection: 'row', gap: Spacing.xl },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  history: { paddingTop: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  note: { color: Colors.textMuted, fontSize: 13, lineHeight: 20 },
  photos: { gap: Spacing.sm, marginTop: Spacing.md },
  photo: { width: 96, height: 72, borderRadius: Radius.sm, borderWidth: 2, borderColor: Colors.cardBorder },
  empty: { textAlign: 'center', marginTop: Spacing.xxl * 2 },
});
