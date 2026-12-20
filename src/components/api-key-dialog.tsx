import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { ProviderInfo } from '@/ai/providers';
import { Colors, Radius, Spacing, Type } from '@/theme';

/** 输入 / 替换某个厂商的 API Key */
export function ApiKeyDialog({
  provider,
  onCancel,
  onSave,
}: {
  provider: ProviderInfo | null;
  onCancel: () => void;
  onSave: (key: string) => void;
}) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();

  function close() {
    setValue('');
    onCancel();
  }

  function save() {
    if (!trimmed) return;
    onSave(trimmed);
    setValue('');
  }

  return (
    <Modal visible={provider !== null} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.dialog}>
          <Text style={Type.heading}>{provider?.label} API Key</Text>
          <Text style={styles.note}>只保存在这台手机的加密存储里，不会上传到别处。</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={provider?.keyHint}
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            autoFocus
            style={styles.input}
            onSubmitEditing={save}
          />
          <View style={styles.actions}>
            <Pressable onPress={close} style={styles.button} accessibilityRole="button">
              <Text style={styles.buttonText}>取消</Text>
            </Pressable>
            <Pressable
              onPress={save}
              disabled={!trimmed}
              style={[styles.button, styles.primary, !trimmed && { opacity: 0.4 }]}
              accessibilityRole="button">
              <Text style={styles.buttonText}>保存</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  dialog: {
    backgroundColor: Colors.card,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  note: { color: Colors.textMuted, fontSize: 13, lineHeight: 18 },
  input: {
    borderWidth: 1,
    borderColor: Colors.cardBorder,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    color: Colors.text,
    fontFamily: 'monospace',
    backgroundColor: Colors.background,
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.sm },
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
