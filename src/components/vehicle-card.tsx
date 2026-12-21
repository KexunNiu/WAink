import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { RawRecognition } from '@/ai/schema';
import {
  carName,
  clampLevel,
  formatMoney,
  hasTracker,
  rarityFor,
  registerCost,
  SECURITY_LABELS,
  type Access,
} from '@/game/stats';
import type { PriceQuote } from '@/pricing';
import { Colors, Radius, Rarity, Spacing, Type } from '@/theme';

const KM_PER_MILE = 1.609;
const ROLL_MS = 600;

interface VehicleDetailsProps {
  raw: RawRecognition;
  photoUri: string | null;
  /** null 表示还在查 */
  price: PriceQuote | null;
  access: Access;
  isNew?: boolean;
}

function rarityOf({ raw, price }: Pick<VehicleDetailsProps, 'raw' | 'price'>) {
  return price ? Rarity[rarityFor(price.median, price.currency, raw.is_classic_or_limited)] : null;
}

/** 扫描后从底部滑出的完整车辆卡片（DESIGN.md 4.2） */
export function VehicleCard({
  visible,
  onClose,
  ...details
}: VehicleDetailsProps & { visible: boolean; onClose: () => void }) {
  const accent = rarityOf(details)?.color ?? Colors.neonPink;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView edges={['bottom']} style={[styles.sheet, { borderColor: accent }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <VehicleDetails {...details} />
          </ScrollView>

          <Pressable style={styles.close} onPress={onClose} accessibilityRole="button">
            <Text style={styles.closeText}>关闭</Text>
          </Pressable>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

/** 卡片内容，图鉴详情页也用 */
export function VehicleDetails({ raw, photoUri, price, access, isNew }: VehicleDetailsProps) {
  const security = clampLevel(raw.security_level, 5);
  const tracker = hasTracker(raw.make, raw.model, security);
  const rarity = rarityOf({ raw, price });
  const accent = rarity?.color ?? Colors.neonPink;

  return (
    <>
      <View>
        {photoUri && <Image source={{ uri: photoUri }} style={styles.photo} resizeMode="cover" />}
        {isNew && (
          <View style={styles.newBadge}>
            <Text style={styles.newText}>NEW!</Text>
          </View>
        )}
        {rarity && (
          <View style={[styles.badge, { borderColor: accent }]}>
            <Text style={[styles.badgeText, { color: accent }]}>★ {rarity.label}</Text>
          </View>
        )}
      </View>

      <View>
        <Text style={styles.name}>
          {carName(raw)}
        </Text>
        <Text style={styles.meta}>
          {[raw.year_range, raw.body_type, raw.color].filter(Boolean).join(' · ')}
          {raw.confidence < 0.5 ? ' · UNVERIFIED' : ''}
        </Text>
      </View>

      <PriceSection price={price} />

      <View style={styles.section}>
        <Row label="Access">
          <Text style={[styles.value, { color: access === 'LOCKED' ? Colors.danger : Colors.scanGreen }]}>
            {access}
          </Text>
        </Row>
        <Row label="Security">
          <Bar value={security} max={5} color={accent} />
          <Text style={styles.value}>{SECURITY_LABELS[security - 1]}</Text>
        </Row>
        <Row label="Tracker">
          <Text style={styles.value}>{tracker ? 'DETECTED' : 'NONE'}</Text>
        </Row>
      </View>

      <View style={styles.section}>
        <Stat label="速度" value={raw.performance.speed} color={accent} />
        <Stat label="加速" value={raw.performance.acceleration} color={accent} />
        <Stat label="操控" value={raw.performance.handling} color={accent} />
        <Stat label="刹车" value={raw.performance.braking} color={accent} />
      </View>
    </>
  );
}

function PriceSection({ price }: { price: PriceQuote | null }) {
  if (!price) {
    return (
      <View style={[styles.section, styles.loading]}>
        <ActivityIndicator color={Colors.neonPink} />
        <Text style={styles.note}>正在查二手车市场价…</Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <Row label="Sell value">
        <RollingMoney value={price.median} currency={price.currency} style={styles.price} />
      </Row>
      <Row label="Register">
        <RollingMoney value={registerCost(price.median)} currency={price.currency} style={styles.value} />
      </Row>

      {price.source === 'estimate' ? (
        <Text style={styles.note}>AI 估价 · {price.message}</Text>
      ) : (
        <>
          <Row label="Range">
            <Text style={styles.value}>
              {formatMoney(price.low, price.currency)} – {formatMoney(price.high, price.currency)}
            </Text>
          </Row>
          <Text style={styles.note}>
            {price.country === 'ca' ? '加拿大' : '美国'}车商在售 {price.count} 辆的要价中位数 · MarketCheck ·{' '}
            {new Date(price.fetchedAt).toLocaleDateString('zh-CN')}
          </Text>
          {price.listings.slice(0, 3).map((item, i) => (
            <Pressable
              key={i}
              style={styles.listing}
              disabled={!item.url}
              onPress={() => item.url && Linking.openURL(item.url).catch(() => {})}
              accessibilityRole="link">
              <View style={{ flex: 1 }}>
                <Text style={styles.listingTitle} numberOfLines={1}>
                  {item.title || '在售车源'}
                </Text>
                <Text style={styles.note} numberOfLines={1}>
                  {[item.miles !== undefined && formatDistance(item.miles, price.country), item.place]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
              <Text style={styles.value}>
                {formatMoney(item.price, price.currency)}
                {item.url ? ' ›' : ''}
              </Text>
            </Pressable>
          ))}
        </>
      )}
    </View>
  );
}

function formatDistance(miles: number, country: 'ca' | 'us'): string {
  const value = Math.round(country === 'ca' ? miles * KM_PER_MILE : miles).toLocaleString('en-US');
  return `${value} ${country === 'ca' ? 'km' : 'mi'}`;
}

/** 数字从 0 滚到目标值 */
function RollingMoney({
  value,
  currency,
  style,
}: {
  value: number;
  currency: PriceQuote['currency'];
  style: StyleProp<TextStyle>;
}) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const start = Date.now();
    let frame = requestAnimationFrame(function tick() {
      const t = Math.min(1, (Date.now() - start) / ROLL_MS);
      setShown(value * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <Text style={style}>{formatMoney(shown, currency)}</Text>;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={Type.label}>{label}</Text>
      <View style={styles.rowRight}>{children}</View>
    </View>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <Row label={label}>
      <Bar value={clampLevel(value, 10)} max={10} color={color} />
    </Row>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  return (
    <View style={styles.bar} accessibilityLabel={`${value} / ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <View key={i} style={[styles.cell, i < value && { backgroundColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  sheet: {
    maxHeight: '90%',
    backgroundColor: Colors.card,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    overflow: 'hidden',
  },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  photo: { width: '100%', height: 170, borderRadius: Radius.md },
  badge: {
    position: 'absolute',
    right: Spacing.sm,
    bottom: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderWidth: 1,
    borderRadius: Radius.sm,
    backgroundColor: 'rgba(11, 11, 16, 0.85)',
  },
  newBadge: {
    position: 'absolute',
    left: Spacing.sm,
    top: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.sm,
    backgroundColor: Colors.neonPink,
  },
  newText: { color: Colors.text, fontWeight: '900', letterSpacing: 2 },
  badgeText: { fontWeight: '900', letterSpacing: 2 },
  name: { ...Type.title, fontSize: 24, textTransform: 'uppercase' },
  meta: { ...Type.mono, fontSize: 13, color: Colors.textMuted, marginTop: Spacing.xs },
  section: { gap: Spacing.sm, paddingTop: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  loading: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  value: { ...Type.mono, fontWeight: '700' },
  price: { ...Type.mono, fontSize: 24, fontWeight: '900', color: Colors.scanGreen },
  note: { color: Colors.textMuted, fontSize: 12, lineHeight: 17 },
  listing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.background,
  },
  listingTitle: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  bar: { flexDirection: 'row', gap: 3 },
  cell: { width: 14, height: 9, borderRadius: 2, backgroundColor: Colors.cardBorder },
  close: { padding: Spacing.lg, alignItems: 'center', borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  closeText: { color: Colors.text, fontWeight: '800', letterSpacing: 2 },
});
