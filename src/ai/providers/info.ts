export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'deepseek';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Key 的常见前缀，只用于输入时提示 */
  keyHint: string;
}

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'anthropic', label: 'Anthropic', keyHint: 'sk-ant-...' },
  { id: 'openai', label: 'OpenAI', keyHint: 'sk-...' },
  { id: 'gemini', label: 'Gemini', keyHint: 'AIza...' },
  { id: 'deepseek', label: 'DeepSeek', keyHint: 'sk-...' },
];

export function providerLabel(id: ProviderId): string {
  return PROVIDERS.find((p) => p.id === id)?.label ?? id;
}
