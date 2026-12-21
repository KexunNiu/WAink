import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ModelInfo } from '@/ai/models';
import { PROVIDERS, type ProviderId } from '@/ai/providers';
import {
  describeDeprecation,
  getModelChoice,
  getProvider,
  refreshIfStale,
  refreshModels,
  setModel,
  setProvider,
  type ModelChoice,
} from '@/ai/registry';
import { ApiKeyDialog } from '@/components/api-key-dialog';
import { Card, ScreenHeader, SectionLabel } from '@/components/ui';
import { deleteAll, listCars } from '@/db/collection';
import { exportCollection } from '@/db/export';
import { feedback } from '@/feedback';
import { CURRENCY_OF, testMarketKey, type Country } from '@/pricing/marketcheck';
import { deleteApiKey, maskKey, setApiKey, useApiKeys, type KeyId } from '@/settings/keys';
import { getRegion, isFeedbackOn, setFeedbackOn, setRegion, type FeedbackSetting } from '@/settings/preferences';
import { Colors, Radius, Spacing, Type } from '@/theme';

interface KeyEntry {
  id: KeyId;
  label: string;
  keyHint: string;
}

const MARKETCHECK: KeyEntry = {
  id: 'marketcheck',
  label: 'MarketCheck',
  keyHint: 'mc_live_...',
};
const MARKETCHECK_SIGNUP = 'https://developers.marketcheck.com/sign-up?plan=free';
const KEY_IDS: readonly KeyId[] = [...PROVIDERS.map((p) => p.id), MARKETCHECK.id];
const REGIONS: Record<Country, string> = { ca: '加拿大', us: '美国' };

/** 列表很长时先只显示这么多 */
const MODELS_SHOWN = 6;

type TestState = { status: 'testing' } | { status: 'ok'; message: string } | { status: 'error'; message: string };

export default function SettingsScreen() {
  const [provider, setProviderState] = useState<ProviderId>(getProvider);
  const [choice, setChoice] = useState<ModelChoice>(() => getModelChoice(provider));
  const [region, setRegionState] = useState<Country>(getRegion);
  const { keys, loaded, reload } = useApiKeys(KEY_IDS);
  const [editing, setEditing] = useState<KeyEntry | null>(null);
  const [tests, setTests] = useState<Partial<Record<KeyId, TestState>>>({});

  const currentKey = keys[provider];
  // 打开设置页或换厂商时，列表过期就更新
  useEffect(() => {
    if (!currentKey) return;
    let active = true;
    refreshIfStale(provider, currentKey).then(() => active && setChoice(getModelChoice(provider)));
    return () => {
      active = false;
    };
  }, [provider, currentKey]);

  function chooseProvider(id: ProviderId) {
    setProvider(id);
    setProviderState(id);
    setChoice(getModelChoice(id));
    const info = PROVIDERS.find((p) => p.id === id);
    if (loaded && !keys[id] && info) setEditing(info);
  }

  function chooseModel(id: string) {
    setModel(provider, id);
    setChoice(getModelChoice(provider));
  }

  /** 测试 Key。对识别厂商来说就是刷新一次模型列表。 */
  async function runTest(id: KeyId, key: string) {
    setTests((t) => ({ ...t, [id]: { status: 'testing' } }));
    try {
      let message: string;
      if (id === 'marketcheck') {
        message = `${REGIONS[region]}在售二手 Toyota ${(await testMarketKey(key, region)).toLocaleString('en-US')} 辆`;
      } else {
        const next = await refreshModels(id, key);
        message = `可用模型 ${next.models?.length ?? 0} 个`;
        // 测试期间可能已经切到别家
        if (id === getProvider()) setChoice(next);
      }
      setTests((t) => ({ ...t, [id]: { status: 'ok', message } }));
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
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
              {key ? maskKey(key) : '未设置'}
            </Text>
          </View>
          <View style={styles.keyRight}>
            {key && <SmallButton label="测试" onPress={() => runTest(p.id, key)} />}
            {key ? (
              <SmallButton label="删除" onPress={() => confirmDelete(p)} />
            ) : (
              <SmallButton label="添加" onPress={() => setEditing(p)} />
            )}
          </View>
        </View>
        {test && <TestResult state={test} />}
      </View>
    );
  }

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
                dimmed={!keys[p.id]}
                onPress={() => chooseProvider(p.id)}
              />
            ))}
          </View>
          <ModelPicker
            key={provider}
            choice={choice}
            hasKey={!!currentKey}
            refreshing={tests[provider]?.status === 'testing'}
            onRefresh={() => currentKey && runTest(provider, currentKey)}
            onSelect={chooseModel}
          />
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

        <Card>
          <SectionLabel>音效和震动</SectionLabel>
          <FeedbackSwitch setting="sound" label="扫描音效" />
          <FeedbackSwitch setting="haptics" label="震动" />
        </Card>

        <CollectionCard />
      </ScrollView>

      <ApiKeyDialog provider={editing} onCancel={() => setEditing(null)} onSave={handleSave} />
    </SafeAreaView>
  );
}

function FeedbackSwitch({ setting, label }: { setting: FeedbackSetting; label: string }) {
  const [on, setOn] = useState(() => isFeedbackOn(setting));
  return (
    <View style={[styles.keyRow, { paddingVertical: Spacing.xs }]}>
      <Text style={Type.body}>{label}</Text>
      <Switch
        value={on}
        onValueChange={(value) => {
          setFeedbackOn(setting, value);
          setOn(value);
          if (value) feedback('found');
        }}
        trackColor={{ true: Colors.neonPink, false: Colors.cardBorder }}
        thumbColor={Colors.text}
        accessibilityLabel={label}
      />
    </View>
  );
}

function CollectionCard() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; failed?: boolean } | null>(null);

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      setMessage(text ? { text } : null);
    } catch {
      setMessage({ text: '操作失败，请再试一次', failed: true });
    } finally {
      setBusy(false);
    }
  }

  const exportAll = () =>
    run(async () => {
      const cars = await listCars();
      if (!cars.length) return '图鉴还是空的';
      await exportCollection(cars);
      return null;
    });

  const clearAll = () =>
    run(async () => {
      const count = (await listCars()).length;
      if (!count) return '图鉴还是空的';
      if (!(await confirmClear(count))) return null;
      await deleteAll();
      return '图鉴已清空';
    });

  return (
    <Card>
      <SectionLabel>图鉴数据</SectionLabel>
      <Text style={styles.muted}>导出成一个带照片的网页文件，每款车一张，用浏览器就能打开。导出的文件不能导回 app。</Text>
      <View style={[styles.keyRight, { marginTop: Spacing.md }]}>
        <SmallButton label={busy ? '处理中…' : '导出图鉴'} disabled={busy} onPress={exportAll} />
        <SmallButton label="清空图鉴" disabled={busy} onPress={clearAll} />
      </View>
      {message && (
        <Text style={[styles.muted, { marginTop: Spacing.sm }, message.failed && { color: Colors.danger }]}>
          {message.text}
        </Text>
      )}
    </Card>
  );
}

function confirmClear(count: number): Promise<boolean> {
  const title = '清空图鉴？';
  const message = `${count} 款车的扫描记录和照片都会删除，不能恢复。`;
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(`${title}\n${message}`));
  return new Promise((resolve) =>
    Alert.alert(
      title,
      message,
      [
        { text: '取消', style: 'cancel', onPress: () => resolve(false) },
        { text: '清空', style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    ),
  );
}

function ModelPicker({
  choice: { models, selected, updatedAt },
  hasKey,
  refreshing,
  onRefresh,
  onSelect,
}: {
  choice: ModelChoice;
  hasKey: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onSelect: (id: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (!hasKey) return <Text style={[styles.muted, styles.modelBlock]}>填入 API Key 后可用</Text>;

  const all = models ?? [];
  // 收起时也要能看到选中的那个
  const shown = expanded ? all : all.filter((m, i) => i < MODELS_SHOWN || m.id === selected);
  return (
    <View style={styles.modelBlock}>
      <View style={styles.keyRow}>
        <Text style={Type.label}>模型</Text>
        <SmallButton label={refreshing ? '刷新中…' : '刷新'} disabled={refreshing} onPress={onRefresh} />
      </View>
      {!models && <Text style={styles.muted}>{selected ? `使用 ${selected}，刷新后可以选别的` : '点刷新获取模型列表'}</Text>}
      {models?.length === 0 && <Text style={styles.muted}>这个 Key 没有能看图的模型</Text>}
      {shown.map((m) => (
        <ModelRow key={m.id} model={m} active={m.id === selected} onPress={() => onSelect(m.id)} />
      ))}
      {all.length > shown.length && (
        <Pressable onPress={() => setExpanded(true)} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.more}>显示全部 {all.length} 个</Text>
        </Pressable>
      )}
      {updatedAt && (
        <Text style={styles.modelNote}>
          列表更新于 {new Date(updatedAt).toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })}
        </Text>
      )}
    </View>
  );
}

function ModelRow({ model, active, onPress }: { model: ModelInfo; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={styles.modelRow}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}>
      <Ionicons
        name={active ? 'radio-button-on' : 'radio-button-off'}
        size={20}
        color={active ? Colors.neonPink : Colors.textMuted}
      />
      <View style={{ flex: 1 }}>
        <Text style={[Type.mono, { fontSize: 14 }]}>{model.id}</Text>
        {model.deprecated && <Text style={styles.modelWarning}>⚠ {describeDeprecation(model)}</Text>}
        {!model.visionKnown && <Text style={styles.modelNote}>不确定能不能看图，可以试</Text>}
      </View>
      {model.recommended && <Text style={styles.modelTag}>推荐</Text>}
    </Pressable>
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
  modelBlock: { marginTop: Spacing.lg, gap: Spacing.sm },
  modelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs },
  modelNote: { color: Colors.textMuted, fontSize: 12 },
  modelWarning: { color: Colors.warning, fontSize: 12, lineHeight: 17 },
  modelTag: { color: Colors.scanGreen, fontSize: 12, fontWeight: '800' },
  more: { color: Colors.neonPink, fontSize: 13, fontWeight: '700' },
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
