import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { getProvider, refreshIfStale } from '@/ai/registry';
import { getApiKey } from '@/settings/keys';
import { Colors } from '@/theme';

const navTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.neonPink,
    background: Colors.background,
    card: Colors.background,
    text: Colors.text,
    border: Colors.cardBorder,
  },
};

export default function RootLayout() {
  // 每天第一次打开时更新模型列表，停用的模型会从列表里消失
  useEffect(() => {
    const provider = getProvider();
    getApiKey(provider)
      .then((key) => (key ? refreshIfStale(provider, key) : undefined))
      .catch(() => {});
  }, []);

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.background } }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
    </ThemeProvider>
  );
}
