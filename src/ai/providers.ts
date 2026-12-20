export type ProviderId = 'anthropic' | 'openai' | 'gemini' | 'deepseek';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Key 的常见前缀，只用于输入时提示 */
  keyHint: string;
  /** 目前是否已接入（M3 只有 Anthropic，其余在 M3.5） */
  available: boolean;
}

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'anthropic', label: 'Anthropic', keyHint: 'sk-ant-...', available: true },
  { id: 'openai', label: 'OpenAI', keyHint: 'sk-...', available: false },
  { id: 'gemini', label: 'Gemini', keyHint: 'AIza...', available: false },
  { id: 'deepseek', label: 'DeepSeek', keyHint: 'sk-...', available: false },
];
