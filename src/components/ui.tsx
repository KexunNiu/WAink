import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/theme';

/** 页面顶部：WAINK 标志 + 页面名 */
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <View>
        <Text style={styles.brand}>
          WA<Text style={{ color: Colors.neonPink }}>i</Text>NK
        </Text>
        <Text style={Type.label}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

/** 深色卡片容器 */
export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** 卡片里的小节标题 */
export function SectionLabel({ children }: { children: ReactNode }) {
  return <Text style={[Type.label, { marginBottom: Spacing.sm }]}>{children}</Text>;
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.md,
  },
  brand: {
    fontSize: 30,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: 3,
    color: Colors.text,
    textShadowColor: Colors.neonPink,
    textShadowRadius: 12,
  },
  card: {
    backgroundColor: Colors.card,
    borderColor: Colors.cardBorder,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
});
