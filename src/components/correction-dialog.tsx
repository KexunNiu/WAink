import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { InputImage } from '@/ai/providers';
import { describeRecognitionError, recognizeVehicle } from '@/ai/recognize';
import type { RawRecognition } from '@/ai/schema';
import { Colors, Radius, Spacing, Type } from '@/theme';

/** 手动改车型：让 AI 按用户给的车型重新填年份、估价和性能；AI 用不了时可以只改名称 */
export function CorrectionDialog({
  raw,
  photo,
  onCancel,
  onSave,
}: {
  raw: RawRecognition;
  photo: () => Promise<InputImage>;
  onCancel: () => void;
  onSave: (raw: RawRecognition) => Promise<void>;
}) {
  const [make, setMake] = useState(raw.make);
  const [model, setModel] = useState(raw.model);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 关掉之后，还在路上的 AI 结果不能再保存
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const name = { make: make.trim(), model: model.trim() };
  const ready = !!name.make && !!name.model && !busy;

  async function run(getRaw: () => Promise<RawRecognition>) {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const corrected = await getRaw();
      if (open.current) await onSave(corrected);
    } catch (e) {
      if (open.current) setError(describeRecognitionError(e));
    } finally {
      if (open.current) setBusy(false);
    }
  }

  const askAi = () =>
    run(async () => {
      const { base64, width, height } = await photo();
      const { raw: next } = await recognizeVehicle({ base64, width, height, confirmed: name });
      return {
        ...next,
        is_vehicle: true,
        confidence: 1,
        make: next.make || name.make,
        model: next.model || name.model,
      };
    });

  // 年份是按原来的车型填的，留着会查错价
  const renameOnly = () =>
    run(async () => ({
      ...raw,
      ...name,
      listing_make: name.make,
      listing_model: name.model,
      generation: '',
      year_range: '',
      year_min: 0,
      year_max: 0,
      confidence: 1,
    }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <Text style={Type.heading}>修改车型</Text>
          <Text style={styles.note}>AI 会按你填的车型重新填年份、估价和性能，用一次识别额度。只改这一次扫描。</Text>
          <Text style={Type.label}>品牌</Text>
          <TextInput
            value={make}
            onChangeText={setMake}
            placeholder="Toyota"
            placeholderTextColor={Colors.textMuted}
            autoCorrect={false}
            maxLength={40}
            editable={!busy}
            style={styles.input}
            accessibilityLabel="品牌"
          />
          <Text style={Type.label}>型号</Text>
          <TextInput
            value={model}
            onChangeText={setModel}
            placeholder="Corolla"
            placeholderTextColor={Colors.textMuted}
            autoCorrect={false}
            maxLength={60}
            editable={!busy}
            style={styles.input}
            onSubmitEditing={askAi}
            accessibilityLabel="型号"
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>取消</Text>
            </Pressable>
            {error && (
              <Pressable
                onPress={renameOnly}
                disabled={!ready}
                style={[styles.button, !ready && { opacity: 0.4 }]}
                accessibilityRole="button">
                <Text style={styles.buttonText}>只改名称</Text>
              </Pressable>
            )}
            <Pressable
              onPress={askAi}
              disabled={!ready}
              style={[styles.button, styles.primary, !ready && { opacity: 0.4 }]}
              accessibilityRole="button">
              {busy ? (
                <ActivityIndicator size="small" color={Colors.text} />
              ) : (
                <Text style={styles.buttonText}>{error ? '重试' : '保存'}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.7)', justifyContent: 'center', padding: Spacing.xl },
  dialog: {
    backgroundColor: Colors.card,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.xl,
    gap: Spacing.sm,
  },
  note: { color: Colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: Spacing.sm },
  error: { color: Colors.danger, fontSize: 13, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    marginBottom: Spacing.sm,
    color: Colors.text,
    backgroundColor: Colors.background,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: Spacing.sm },
  button: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.cardBorder,
  },
  primary: { backgroundColor: Colors.neonPink, borderColor: Colors.neonPink },
  buttonText: { color: Colors.text, fontWeight: '800' },
});
