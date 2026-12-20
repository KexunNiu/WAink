import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Card, ScreenHeader, SectionLabel } from '@/components/ui';
import { Colors, Radius, Spacing, Type } from '@/theme';

// M1：设置页布局占位。Key 存储与模型列表在 M3 / M3.5 实现（DESIGN.md 4.4、7.4）。
const PROVIDERS = [
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'gemini', label: 'Gemini' },
  { id: 'deepseek', label: 'DeepSeek' },
] as const;

type ProviderId = (typeof PROVIDERS)[number]['id'];

export default function SettingsScreen() {
  const [provider, setProvider] = useState<ProviderId>('anthropic');
  const [currency, setCurrency] = useState<'$' | '¥'>('$');

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <ScreenHeader title="设置" />
      <ScrollView contentContainerStyle={styles.content}>
        <Card>
          <SectionLabel>识别引擎</SectionLabel>
          <View style={styles.segment}>
            {PROVIDERS.map((p) => (
              <SegmentButton
                key={p.id}
                label={p.label}
                active={provider === p.id}
                onPress={() => setProvider(p.id)}
              />
            ))}
          </View>
          <View style={styles.modelRow}>
            <Text style={Type.label}>模型</Text>
            <Text style={styles.muted}>填入 API Key 后显示可用模型</Text>
          </View>
        </Card>

        <Card>
          <SectionLabel>API Keys</SectionLabel>
          {PROVIDERS.map((p, i) => (
            <View key={p.id} style={[styles.keyRow, i > 0 && styles.divider]}>
              <Text style={Type.body}>{p.label}</Text>
              <View style={styles.keyRight}>
                <Text style={styles.muted}>未设置</Text>
                <Pressable style={styles.smallButton} disabled>
                  <Text style={styles.smallButtonText}>添加</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </Card>

        <Card>
          <SectionLabel>其他</SectionLabel>
          <View style={styles.keyRow}>
            <Text style={Type.body}>货币显示</Text>
            <View style={[styles.segment, { flexWrap: 'nowrap' }]}>
              {(['$', '¥'] as const).map((c) => (
                <SegmentButton key={c} label={c} active={currency === c} onPress={() => setCurrency(c)} />
              ))}
            </View>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

function SegmentButton({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.segmentButton, active && styles.segmentButtonActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <Text style={[styles.segmentText, active && { color: Colors.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  segment: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  segmentButton: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  segmentButtonActive: {
    borderColor: Colors.neonPink,
    backgroundColor: 'rgba(255, 46, 136, 0.15)',
  },
  segmentText: { fontWeight: '700', color: Colors.textMuted },
  modelRow: { marginTop: Spacing.lg, gap: Spacing.xs },
  muted: { color: Colors.textMuted, fontSize: 14 },
  keyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
  },
  divider: { borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  keyRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  smallButton: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    opacity: 0.5,
  },
  smallButtonText: { color: Colors.text, fontWeight: '700' },
});
