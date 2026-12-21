import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { clampZoom } from '@/scan/zoom';
import { Colors, Radius, Spacing } from '@/theme';

const THUMB = 18;
const STEP = 0.1;

/** 画面底部的变焦条：拖动，或点两边的减号加号 */
export function ZoomSlider({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [width, setWidth] = useState(0);
  const slide = (e: GestureResponderEvent) => {
    if (width > THUMB) onChange(clampZoom((e.nativeEvent.locationX - THUMB / 2) / (width - THUMB)));
  };
  const left = value * Math.max(0, width - THUMB);

  return (
    <View style={styles.bar}>
      <StepButton icon="remove" label="缩小" disabled={value <= 0} onPress={() => onChange(clampZoom(value - STEP))} />
      <View
        style={styles.touch}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={slide}
        onResponderMove={slide}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="变焦"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) =>
          onChange(clampZoom(value + (e.nativeEvent.actionName === 'increment' ? STEP : -STEP)))
        }>
        {/* 子元素不接触摸，locationX 才始终相对整条滑杆 */}
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.filled, { width: left + THUMB / 2 }]} />
        </View>
        <View style={[styles.thumb, { left }]} pointerEvents="none" />
      </View>
      <StepButton icon="add" label="放大" disabled={value >= 1} onPress={() => onChange(clampZoom(value + STEP))} />
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'add' | 'remove';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      style={disabled && { opacity: 0.4 }}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={Colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: Spacing.xl,
    right: Spacing.xl,
    bottom: Spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.pill,
    backgroundColor: 'rgba(18, 16, 42, 0.6)',
  },
  touch: { flex: 1, height: 44, justifyContent: 'center' },
  track: { height: 4, borderRadius: Radius.pill, backgroundColor: 'rgba(255, 255, 255, 0.3)', overflow: 'hidden' },
  filled: { height: 4, backgroundColor: Colors.primary },
  thumb: { position: 'absolute', width: THUMB, height: THUMB, borderRadius: Radius.pill, backgroundColor: Colors.text },
});
