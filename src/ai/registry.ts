import { mergeModels, parseManifest, pickModel, type LocalModelState, type Manifest, type ModelInfo } from './models';
import builtinManifest from './models.json';
import { ADAPTERS, PROVIDERS, type ProviderId, type RemoteModel } from './providers';

import { readJson, writeJson } from '@/settings/preferences';

// 模型选择的存取和刷新（DESIGN.md 7.4）

/** 清单放在 GitHub 仓库里：改了推送上去，不用重新打包 app 就生效 */
const MANIFEST_URL = 'https://raw.githubusercontent.com/KexunNiu/WAink/main/src/ai/models.json';
const REFRESH_MS = 24 * 60 * 60 * 1000;

const today = () => new Date().toISOString().slice(0, 10);

function getManifest(): Manifest {
  const builtin = parseManifest(builtinManifest)!;
  const remote = parseManifest(readJson('manifest'));
  // 装了新版 app 之后，内置的可能比之前缓存的新
  return remote && remote.version >= builtin.version ? remote : builtin;
}

function getLocal(provider: ProviderId): LocalModelState {
  return readJson<LocalModelState>(`modelState.${provider}`) ?? { dead: [], verified: [] };
}

interface LiveList {
  at: number;
  models: RemoteModel[];
}

const getLive = (provider: ProviderId) => readJson<LiveList>(`models.${provider}`);

export function getProvider(): ProviderId {
  const saved = readJson<string>('provider');
  return PROVIDERS.find((p) => p.id === saved)?.id ?? 'anthropic';
}

export function setProvider(provider: ProviderId) {
  writeJson('provider', provider);
}

export function setModel(provider: ProviderId, model: string) {
  writeJson(`model.${provider}`, model);
}

export interface ModelChoice {
  /** null 表示还没拉过列表 */
  models: ModelInfo[] | null;
  updatedAt: number | null;
  selected: string | null;
}

/** 设置页显示用：能选的模型和当前会用的那个 */
export function getModelChoice(provider: ProviderId): ModelChoice {
  const manifest = getManifest();
  const local = getLocal(provider);
  const live = getLive(provider);
  const models = live && mergeModels(provider, live.models, manifest, local, today());
  const selected = pickModel(provider, readJson<string>(`model.${provider}`), models, manifest, local.dead);
  return { models, updatedAt: live?.at ?? null, selected };
}

/** 拉取清单和这家的实时模型列表。清单拉不到就用已有的，列表拉不到会抛 AiError。 */
export async function refreshModels(provider: ProviderId, apiKey: string): Promise<ModelChoice> {
  const [models] = await Promise.all([ADAPTERS[provider].listModels(apiKey), refreshManifest()]);
  writeJson(`models.${provider}`, { at: Date.now(), models } satisfies LiveList);
  // 重新拉过列表就清掉"已下线"记录：可能只是当时没开通权限
  writeJson(`modelState.${provider}`, { ...getLocal(provider), dead: [] });
  return getModelChoice(provider);
}

/** 距上次超过 24 小时才刷新，失败不影响使用 */
export async function refreshIfStale(provider: ProviderId, apiKey: string): Promise<void> {
  const live = getLive(provider);
  if (live && Date.now() - live.at < REFRESH_MS) return;
  await refreshModels(provider, apiKey).catch(() => {});
}

async function refreshManifest() {
  try {
    const response = await fetch(MANIFEST_URL);
    const manifest = response.ok ? parseManifest(await response.json()) : null;
    if (manifest) writeJson('manifest', manifest);
  } catch {
    // 用已有的清单
  }
}

/** 调用时发现模型已下线：记下来，返回接下来该用的模型 */
export function markDead(provider: ProviderId, model: string): string | null {
  const local = getLocal(provider);
  writeJson(`modelState.${provider}`, { ...local, dead: [...new Set([...local.dead, model])] });
  const next = getModelChoice(provider).selected;
  if (next) setModel(provider, next);
  return next;
}

export function markVerified(provider: ProviderId, model: string) {
  const local = getLocal(provider);
  if (local.verified.includes(model)) return;
  writeJson(`modelState.${provider}`, { ...local, verified: [...local.verified, model] });
}

/** 选择发生变化或即将停用时给用户的一句话，同一件事只说一次 */
export function takeModelNotice(provider: ProviderId): string | null {
  const { models, selected } = getModelChoice(provider);
  if (!selected) return null;
  const preferred = readJson<string>(`model.${provider}`);
  if (preferred && preferred !== selected) {
    setModel(provider, selected);
    return `${preferred} 已不可用，换成 ${selected}`;
  }
  const info = models?.find((m) => m.id === selected);
  if (!info?.deprecated || readJson<string>('warnedModel') === selected) return null;
  writeJson('warnedModel', selected);
  return describeDeprecation(info);
}

export function describeDeprecation(info: ModelInfo): string {
  const when = info.shutdownDate ? `${info.shutdownDate} 停用` : '即将停用';
  return `${info.id} ${when}${info.replacement ? `，建议换成 ${info.replacement}` : ''}`;
}
