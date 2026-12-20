import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

import { Colors } from '@/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(name: IconName) {
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Ionicons name={name} color={color as string} size={size} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.neonPink,
        tabBarInactiveTintColor: Colors.textMuted,
        tabBarStyle: {
          backgroundColor: Colors.background,
          borderTopColor: Colors.cardBorder,
        },
        tabBarLabelStyle: { fontWeight: '700', letterSpacing: 1 },
      }}>
      <Tabs.Screen name="index" options={{ title: '扫描', tabBarIcon: tabIcon('scan') }} />
      <Tabs.Screen name="collection" options={{ title: '图鉴', tabBarIcon: tabIcon('grid') }} />
      <Tabs.Screen name="settings" options={{ title: '设置', tabBarIcon: tabIcon('settings-sharp') }} />
    </Tabs>
  );
}
