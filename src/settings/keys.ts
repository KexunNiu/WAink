import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { ProviderId } from '@/ai/providers';

/** 识别厂商的 Key，加上查价用的 MarketCheck */
export type KeyId = ProviderId | 'marketcheck';

// 各厂商 API Key 存在系统加密存储（iOS Keychain / Android Keystore）。
// 网页预览没有加密存储，退回 localStorage，仅供开发调试。

const storageKey = (provider: KeyId) => `waink.apiKey.${provider}`;

export async function getApiKey(provider: KeyId): Promise<string | null> {
  if (Platform.OS === 'web') return globalThis.localStorage?.getItem(storageKey(provider)) ?? null;
  return SecureStore.getItemAsync(storageKey(provider));
}

export async function setApiKey(provider: KeyId, key: string): Promise<void> {
  const value = key.trim();
  if (Platform.OS === 'web') {
    globalThis.localStorage?.setItem(storageKey(provider), value);
    return;
  }
  await SecureStore.setItemAsync(storageKey(provider), value);
}

export async function deleteApiKey(provider: KeyId): Promise<void> {
  if (Platform.OS === 'web') {
    globalThis.localStorage?.removeItem(storageKey(provider));
    return;
  }
  await SecureStore.deleteItemAsync(storageKey(provider));
}

/** 只显示首尾几位：sk-ant-••••••3f2a */
export function maskKey(key: string): string {
  if (key.length <= 12) return '••••••••';
  return `${key.slice(0, 7)}••••••${key.slice(-4)}`;
}

/** 读取全部厂商的 Key，给设置页用 */
export function useApiKeys(providers: readonly KeyId[]) {
  const [keys, setKeys] = useState<Partial<Record<KeyId, string>>>({});
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    const entries = await Promise.all(providers.map(async (p) => [p, await getApiKey(p)] as const));
    const next: Partial<Record<KeyId, string>> = {};
    for (const [p, k] of entries) if (k) next[p] = k;
    setKeys(next);
    setLoaded(true);
  }, [providers]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 首次从存储加载
    reload();
  }, [reload]);

  return { keys, loaded, reload };
}
