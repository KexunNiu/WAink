import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, ScreenHeader, SectionLabel } from '@/components/ui';
import { listCars, type CollectedCar } from '@/db/collection';
import { formatMoney, usdValue } from '@/game/stats';
import { Colors, Radius, Rarity, Spacing, Type, type RarityId } from '@/theme';

const RARITIES = Object.keys(Rarity) as RarityId[];

type SortId = 'recent' | 'value' | 'rarity';
const SORTS: Record<SortId, string> = { recent: '最近', value: '价格', rarity: '稀有度' };

const valueOf = (car: CollectedCar) => usdValue(car.latest.price.median, car.latest.price.currency);
const COMPARE: Record<SortId, (a: CollectedCar, b: CollectedCar) => number> = {
  recent: (a, b) => b.latest.id - a.latest.id,
  value: (a, b) => valueOf(b) - valueOf(a),
  rarity: (a, b) =>
    RARITIES.indexOf(b.latest.rarity) - RARITIES.indexOf(a.latest.rarity) || valueOf(b) - valueOf(a),
};

const unique = (values: string[]) => [...new Set(values.filter(Boolean))].sort();

export default function CollectionScreen() {
  const router = useRouter();
  const [cars, setCars] = useState<CollectedCar[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [rarity, setRarity] = useState<RarityId | null>(null);
  const [make, setMake] = useState<string | null>(null);
  const [body, setBody] = useState<string | null>(null);
  const [sort, setSort] = useState<SortId>('recent');

  // 每次切回图鉴都重新读，刚扫的车要能看到
  useFocusEffect(
    useCallback(() => {
      let active = true;
      listCars().then(
        (list) => {
          if (!active) return;
          setCars(list);
          setFailed(false);
        },
        () => active && setFailed(true),
      );
      return () => {
        active = false;
      };
    }, []),
  );

  const all = cars ?? [];
  const makes = unique(all.map((c) => c.latest.raw.make));
  const bodies = unique(all.map((c) => c.latest.raw.body_type));
  // 选中的品牌 / 车身可能刚被删光，这时当作没选
  const activeMake = make && makes.includes(make) ? make : null;
  const activeBody = body && bodies.includes(body) ? body : null;
  const shown = all
    .filter(
      ({ latest }) =>
        (!rarity || latest.rarity === rarity) &&
        (!activeMake || latest.raw.make === activeMake) &&
        (!activeBody || latest.raw.body_type === activeBody),
    )
    .sort(COMPARE[sort]);

  const header = (
    <View style={styles.header}>
      <Card>
        <SectionLabel>收集进度</SectionLabel>
        <Text style={Type.title}>
          {all.length} <Text style={styles.unit}>款车型</Text>
        </Text>
        <View style={styles.rarityRow}>
          {RARITIES.map((id) => (
            <Pressable
              key={id}
              style={[styles.rarityItem, rarity && rarity !== id && { opacity: 0.35 }]}
              onPress={() => setRarity(rarity === id ? null : id)}
              accessibilityRole="button"
              accessibilityState={{ selected: rarity === id }}
              accessibilityLabel={`筛选${Rarity[id].label}`}>
              <View style={[styles.rarityBar, { backgroundColor: Rarity[id].color }]} />
              <Text style={styles.rarityLabel}>{Rarity[id].label}</Text>
              <Text style={styles.rarityCount}>{all.filter((c) => c.latest.rarity === id).length}</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      {all.length > 1 && (
        <>
          <ChipRow label="排序" options={Object.values(SORTS)} value={SORTS[sort]} onChange={(label) => {
            const next = (Object.keys(SORTS) as SortId[]).find((id) => SORTS[id] === label);
            if (next) setSort(next);
          }} />
          {makes.length > 1 && <ChipRow label="品牌" options={makes} value={activeMake} onChange={setMake} clearable />}
          {bodies.length > 1 && <ChipRow label="车身" options={bodies} value={activeBody} onChange={setBody} clearable />}
        </>
      )}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="车辆图鉴" />
      <FlatList
        data={shown}
        keyExtractor={(car) => car.id}
        numColumns={2}
        columnWrapperStyle={styles.columns}
        contentContainerStyle={styles.content}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <Empty loading={!cars && !failed} failed={failed} filtered={all.length > 0} />
        }
        renderItem={({ item }) => (
          <CarTile car={item} onPress={() => router.push({ pathname: '/car/[id]', params: { id: item.id } })} />
        )}
      />
    </SafeAreaView>
  );
}

function CarTile({ car, onPress }: { car: CollectedCar; onPress: () => void }) {
  const { raw, price, rarity, photoUri } = car.latest;
  return (
    <Pressable
      style={({ pressed }) => [styles.tile, pressed && { opacity: 0.7 }]}
      onPress={onPress}
      accessibilityRole="button">
      <Image source={{ uri: photoUri }} style={styles.tilePhoto} contentFit="cover" />
      <View style={[styles.tileBar, { backgroundColor: Rarity[rarity].color }]} />
      <View style={styles.tileText}>
        <Text style={styles.tileMake} numberOfLines={1}>
          {raw.make}
          {car.scanCount > 1 ? `  ×${car.scanCount}` : ''}
        </Text>
        <Text style={styles.tileModel} numberOfLines={1}>
          {raw.model}
        </Text>
        <Text style={styles.tilePrice}>{formatMoney(price.median, price.currency)}</Text>
      </View>
    </Pressable>
  );
}

function ChipRow({
  label,
  options,
  value,
  onChange,
  clearable,
}: {
  label: string;
  options: string[];
  value: string | null;
  onChange: (value: string | null) => void;
  /** 再点一次取消选择 */
  clearable?: boolean;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      <Text style={Type.label}>{label}</Text>
      {options.map((option) => {
        const active = option === value;
        return (
          <Pressable
            key={option}
            style={[styles.chip, active && styles.chipActive]}
            onPress={() => onChange(active && clearable ? null : option)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}>
            <Text style={[styles.chipText, active && { color: Colors.text }]}>{option}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Empty({ loading, failed, filtered }: { loading: boolean; failed: boolean; filtered: boolean }) {
  if (loading) return <ActivityIndicator color={Colors.neonPink} style={styles.empty} />;
  const [title, hint] = failed
    ? ['图鉴读取失败', '切到别的页再回来试试']
    : filtered
      ? ['没有符合条件的车', '换个筛选条件']
      : ['还没有收集到车辆', '去扫描页扫第一辆车'];
  return (
    <View style={styles.empty}>
      <Ionicons name="car-sport-outline" size={56} color={Colors.textMuted} />
      <Text style={[Type.heading, { marginTop: Spacing.md }]}>{title}</Text>
      <Text style={[Type.label, { marginTop: Spacing.xs }]}>{hint}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.md },
  header: { gap: Spacing.md },
  unit: { fontSize: 14, fontWeight: '600', color: Colors.textMuted, letterSpacing: 1 },
  rarityRow: { flexDirection: 'row', marginTop: Spacing.lg, gap: Spacing.sm },
  rarityItem: { flex: 1, alignItems: 'center' },
  rarityBar: { height: 4, alignSelf: 'stretch', borderRadius: Radius.pill },
  rarityLabel: { ...Type.label, fontSize: 11, marginTop: Spacing.xs },
  rarityCount: { ...Type.mono, fontWeight: '700' },
  chips: { alignItems: 'center', gap: Spacing.sm },
  chip: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  chipActive: { borderColor: Colors.neonPink, backgroundColor: 'rgba(255, 46, 136, 0.15)' },
  chipText: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
  columns: { gap: Spacing.md },
  // 最后一行只有一辆时也保持半宽
  tile: {
    flex: 1,
    maxWidth: '48.5%',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  tilePhoto: { width: '100%', aspectRatio: 1.25, backgroundColor: Colors.background },
  tileBar: { height: 4 },
  tileText: { padding: Spacing.md, gap: 2 },
  tileMake: { ...Type.label, fontSize: 11 },
  tileModel: { color: Colors.text, fontSize: 15, fontWeight: '800' },
  tilePrice: { ...Type.mono, fontSize: 13, color: Colors.scanGreen },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl * 2 },
});
