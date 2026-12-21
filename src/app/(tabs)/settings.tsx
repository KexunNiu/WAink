import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeAnthropicError, DEFAULT_ANTHROPIC_MODEL, testAnthropicKey } from '@/ai/anthropic';
import { PROVIDERS, type ProviderId } from '@/ai/providers';
import { ApiKeyDialog } from '@/components/api-key-dialog';
import { Card, ScreenHeader, SectionLabel } from '@/components/ui';
import { CURRENCY_OF, PriceApiError, testMarketKey, type Country } from '@/pricing/marketcheck';
import { deleteApiKey, maskKey, setApiKey, useApiKeys, type KeyId } from '@/settings/keys';
import { getRegion, setRegion } from '@/settings/preferences';
import { Colors, Radius, Spacing, Type } from '@/theme';

interface KeyEntry {
  id: KeyId;
  label: string;
  keyHint: string;
  available: boolean;
}

const MARKETCHECK: KeyEntry = {
  id: 'marketcheck',
  label: 'MarketCheck',
  keyHint: 'mc_live_...',
  available: true,
};
const MARKETCHECK_SIGNUP = 'https://developers.marketcheck.com/sign-up?plan=free';
const KEY_IDS: readonly KeyId[] = [...PROVIDERS.map((p) => p.id), MARKETCHECK.id];
const REGIONS: Record<Country, string> = { ca: '加拿大', us: '美国' };

type TestState = { status: 'testing' } | { status: 'ok'; message: string } | { status: 'error'; message: string };

export default function SettingsScreen() {
  const [provider, setProvider] = useState<ProviderId>('anthropic');
  const [region, setRegionState] = useState<Country>(getRegion);
  const { keys, loaded, reload } = useApiKeys(KEY_IDS);
  const [editing, setEditing] = useState<KeyEntry | null>(null);
  const [tests, setTests] = useState<Partial<Record<KeyId, TestState>>>({});

  async function runTest(id: KeyId, key: string) {
    if (id !== 'anthropic' && id !== 'marketcheck') return;
    setTests((t) => ({ ...t, [id]: { status: 'testing' } }));
    try {
      const message =
        id === 'marketcheck'
          ? `${REGIONS[region]}在售二手 Toyota ${(await testMarketKey(key, region)).toLocaleString('en-US')} 辆`
          : `可用模型 ${await testAnthropicKey(key)} 个`;
      setTests((t) => ({ ...t, [id]: { status: 'ok', message } }));
    } catch (e) {
      const message = e instanceof PriceApiError ? e.message : describeAnthropicError(e);
      setTests((t) => ({ ...t, [id]: { status: 'error', message } }));
    }
  }

  async function handleSave(key: string) {
    if (!editing) return;
    const id = editing.id;
    setEditing(null);
    await setApiKey(id, key);
    await reload();
    runTest(id, key);
  }

  function confirmDelete(p: KeyEntry) {
    const doDelete = async () => {
      await deleteApiKey(p.id);
      setTests((t) => ({ ...t, [p.id]: undefined }));
      await reload();
    };
    if (Platform.OS === 'web') {
      doDelete();
      return;
    }
    Alert.alert(`删除 ${p.label} Key？`, '删除后需要重新填写才能使用。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: doDelete },
    ]);
  }

  function renderKey(p: KeyEntry) {
    const key = keys[p.id];
    const test = tests[p.id];
    return (
      <View style={styles.keyBlock}>
        <View style={styles.keyRow}>
          <View style={{ flexShrink: 1 }}>
            <Text style={Type.body}>{p.label}</Text>
            <Text style={[styles.muted, styles.keyText]}>
              {key ? maskKey(key) : p.available ? '未设置' : '将在 M3.5 接入'}
            </Text>
          </View>
          <View style={styles.keyRight}>
            {key && p.available && <SmallButton label="测试" onPress={() => runTest(p.id, key)} />}
            {key ? (
              <SmallButton label="删除" onPress={() => confirmDelete(p)} />
            ) : (
              <SmallButton label="添加" disabled={!p.available} onPress={() => setEditing(p)} />
            )}
          </View>
        </View>
        {test && <TestResult state={test} />}
      </View>
    );
  }

  const current = PROVIDERS.find((p) => p.id === provider)!;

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
                dimmed={!p.available}
                onPress={() => setProvider(p.id)}
              />
            ))}
          </View>
          <View style={styles.modelRow}>
            <Text style={Type.label}>模型</Text>
            {!current.available ? (
              <Text style={styles.muted}>{current.label} 将在 M3.5 接入</Text>
            ) : keys[current.id] ? (
              <Text style={[Type.mono, { fontSize: 14 }]}>{DEFAULT_ANTHROPIC_MODEL}（模型切换在 M3.5）</Text>
            ) : (
              <Text style={styles.muted}>填入 API Key 后可用</Text>
            )}
          </View>
        </Card>

        <Card>
          <SectionLabel>API Keys</SectionLabel>
          {!loaded && <ActivityIndicator color={Colors.neonPink} />}
          {loaded &&
            PROVIDERS.map((p, i) => (
              <View key={p.id} style={i > 0 && styles.divider}>
                {renderKey(p)}
              </View>
            ))}
        </Card>

        <Card>
          <SectionLabel>二手车价格</SectionLabel>
          <Text style={styles.muted}>
            扫到车后去查车商网站上的在售价，不填 Key 就显示 AI 估价。免费账号每月 500 次：每辆车用 1–2 次，点一次测试用 1 次。
          </Text>
          {loaded && renderKey(MARKETCHECK)}
          {loaded && !keys.marketcheck && (
            <View style={styles.keyRow}>
              <SmallButton label="去注册拿 Key" onPress={() => Linking.openURL(MARKETCHECK_SIGNUP)} />
            </View>
          )}
          <View style={[styles.keyRow, { marginTop: Spacing.lg }]}>
            <Text style={Type.body}>价格地区</Text>
            <View style={[styles.segment, { flexWrap: 'nowrap' }]}>
              {(['ca', 'us'] as const).map((c) => (
                <SegmentButton
                  key={c}
                  label={`${REGIONS[c]} ${CURRENCY_OF[c]}`}
                  active={region === c}
                  onPress={() => {
                    setRegion(c);
                    setRegionState(c);
                  }}
                />
              ))}
            </View>
          </View>
        </Card>
      </ScrollView>

      <ApiKeyDialog provider={editing} onCancel={() => setEditing(null)} onSave={handleSave} />
    </SafeAreaView>
  );
}

function TestResult({ state }: { state: TestState }) {
  if (state.status === 'testing') {
    return (
      <View style={styles.testRow}>
        <ActivityIndicator size="small" color={Colors.textMuted} />
        <Text style={styles.muted}>正在测试…</Text>
      </View>
    );
  }
  if (state.status === 'ok') {
    return <Text style={[styles.testText, { color: Colors.scanGreen }]}>✓ 连接成功，{state.message}</Text>;
  }
  return <Text style={[styles.testText, { color: Colors.danger }]}>✗ {state.message}</Text>;
}

function SegmentButton({
  label,
  active,
  dimmed,
  onPress,
}: {
  label: string;
  active: boolean;
  dimmed?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.segmentButton, active && styles.segmentButtonActive, dimmed && !active && { opacity: 0.5 }]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <Text style={[styles.segmentText, active && { color: Colors.text }]}>{label}</Text>
    </Pressable>
  );
}

function SmallButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.smallButton, disabled && { opacity: 0.4 }]}
      accessibilityRole="button">
      <Text style={styles.smallButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  segment: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  segmentButton: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  segmentButtonActive: { borderColor: Colors.neonPink, backgroundColor: 'rgba(255, 46, 136, 0.15)' },
  segmentText: { fontWeight: '700', color: Colors.textMuted },
  modelRow: { marginTop: Spacing.lg, gap: Spacing.xs },
  muted: { color: Colors.textMuted, fontSize: 14 },
  keyBlock: { paddingVertical: Spacing.md, gap: Spacing.xs },
  keyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  keyText: { fontFamily: 'monospace', fontSize: 12, marginTop: 2 },
  divider: { borderTopWidth: 1, borderTopColor: Colors.cardBorder },
  keyRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  smallButton: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  smallButtonText: { color: Colors.text, fontWeight: '700' },
  testRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  testText: { fontSize: 13 },
});
