import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, ScreenHeader, SectionLabel } from '@/components/ui';
import { Colors, Radius, Rarity, Spacing, Type, type RarityId } from '@/theme';

// M1：图鉴页占位。M5 接入 SQLite 后显示真实数据。
const collected = 0;
const rarityCounts: Record<RarityId, number> = {
  common: 0,
  uncommon: 0,
  rare: 0,
  epic: 0,
  legendary: 0,
};

export default function CollectionScreen() {
  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="车辆图鉴" />
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <SectionLabel>收集进度</SectionLabel>
          <Text style={Type.title}>
            {collected} <Text style={styles.unit}>款车型</Text>
          </Text>
          <View style={styles.rarityRow}>
            {(Object.keys(Rarity) as RarityId[]).map((id) => (
              <View key={id} style={styles.rarityItem}>
                <View style={[styles.rarityBar, { backgroundColor: Rarity[id].color }]} />
                <Text style={styles.rarityLabel}>{Rarity[id].label}</Text>
                <Text style={styles.rarityCount}>{rarityCounts[id]}</Text>
              </View>
            ))}
          </View>
        </Card>

        <View style={styles.empty}>
          <Ionicons name="car-sport-outline" size={56} color={Colors.textMuted} />
          <Text style={[Type.heading, { marginTop: Spacing.md }]}>还没有收集到车辆</Text>
          <Text style={[Type.label, { marginTop: Spacing.xs }]}>去扫描页扫第一辆车</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  unit: { fontSize: 14, fontWeight: '600', color: Colors.textMuted, letterSpacing: 1 },
  rarityRow: { flexDirection: 'row', marginTop: Spacing.lg, gap: Spacing.sm },
  rarityItem: { flex: 1, alignItems: 'center' },
  rarityBar: { height: 4, alignSelf: 'stretch', borderRadius: Radius.pill },
  rarityLabel: { ...Type.label, fontSize: 11, marginTop: Spacing.xs },
  rarityCount: { ...Type.mono, fontWeight: '700' },
  empty: { alignItems: 'center', paddingVertical: Spacing.xxl * 2 },
});
