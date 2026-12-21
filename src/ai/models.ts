import { z } from 'zod';

import type { ProviderId } from './providers/info';
import type { RemoteModel } from './providers/types';

// 模型列表合并（DESIGN.md 7.4）。纯函数，存取和联网在 registry.ts。

const ManifestSchema = z.object({
  version: z.string(),
  recommended: z.record(z.string(), z.array(z.string())),
  models: z.array(
    z.object({
      provider: z.string(),
      id: z.string(),
      vision: z.boolean().optional(),
      status: z.enum(['active', 'deprecated', 'retired']).optional(),
      shutdownDate: z.string().optional(),
      replacement: z.string().optional(),
    }),
  ),
});

export type Manifest = z.infer<typeof ManifestSchema>;

export function parseManifest(value: unknown): Manifest | null {
  const result = ManifestSchema.safeParse(value);
  return result.success ? result.data : null;
}

export interface ModelInfo {
  id: string;
  label: string;
  recommended: boolean;
  /** 确认能看图；false 表示还不知道，可以试 */
  visionKnown: boolean;
  deprecated: boolean;
  shutdownDate?: string;
  replacement?: string;
}

export interface LocalModelState {
  /** 调用时报"不存在 / 已下线"的模型 */
  dead: string[];
  /** 实际识别成功过的模型 */
  verified: string[];
}

/** 厂商实时列表 + 模型清单 + 本地记录 → 可以选的模型，推荐的在前，即将停用的在后 */
export function mergeModels(
  provider: ProviderId,
  live: RemoteModel[],
  manifest: Manifest,
  local: LocalModelState,
  today: string,
): ModelInfo[] {
  const recommended = manifest.recommended[provider] ?? [];
  const rank = (id: string) => {
    const i = recommended.indexOf(id);
    return i < 0 ? recommended.length : i;
  };

  return live
    .flatMap((model) => {
      const known = manifest.models.find((m) => m.provider === provider && m.id === model.id);
      const shutdownDate = model.shutdownDate ?? known?.shutdownDate;
      const vision = local.verified.includes(model.id) || (model.vision ?? known?.vision);
      if (local.dead.includes(model.id) || known?.status === 'retired' || vision === false) return [];
      if (shutdownDate && shutdownDate <= today) return [];
      const info: ModelInfo & { createdAt: number } = {
        id: model.id,
        label: model.label ?? model.id,
        recommended: recommended[0] === model.id,
        visionKnown: vision === true,
        deprecated: !!model.deprecated || known?.status === 'deprecated',
        shutdownDate,
        replacement: known?.replacement,
        createdAt: model.createdAt ?? 0,
      };
      return [info];
    })
    .sort(
      (a, b) =>
        Number(a.deprecated) - Number(b.deprecated) ||
        rank(a.id) - rank(b.id) ||
        Number(b.visionKnown) - Number(a.visionKnown) ||
        b.createdAt - a.createdAt ||
        a.id.localeCompare(b.id),
    )
    .map(({ createdAt: _, ...info }) => info);
}

/**
 * 决定实际用哪个模型。选中的还能用就用它，否则依次试：官方替代型号、推荐列表、列表里第一个。
 * available 为 null 表示还没拉过实时列表，这时只看清单和本地记录。
 */
export function pickModel(
  provider: ProviderId,
  preferred: string | null,
  available: ModelInfo[] | null,
  manifest: Manifest,
  dead: string[],
): string | null {
  const entry = (id: string) => manifest.models.find((m) => m.provider === provider && m.id === id);
  const usable = (id: string) =>
    !dead.includes(id) && (available ? available.some((m) => m.id === id) : entry(id)?.status !== 'retired');

  const replacement = preferred ? entry(preferred)?.replacement : undefined;
  const candidates = [preferred, replacement, ...(manifest.recommended[provider] ?? [])];
  return candidates.find((id): id is string => !!id && usable(id)) ?? available?.[0]?.id ?? null;
}
