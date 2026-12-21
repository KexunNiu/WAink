import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod.js';

import { AiError } from '../errors';
import { buildPrompt, RecognitionSchema } from '../schema';
import type { VisionProvider } from './types';

function createClient(apiKey: string) {
  return new Anthropic({
    apiKey,
    // Key 只存在用户自己手机上，app 直接调用 API（DESIGN.md 第 2 节）
    dangerouslyAllowBrowser: true,
    timeout: 60_000,
    maxRetries: 1,
  });
}

// 被安全分类器误拦时，服务端自动换模型重答。只有这些模型支持这个参数。
const WITH_FALLBACKS = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/;
// 这些旧模型不接受 effort
const WITHOUT_EFFORT = /^claude-(haiku|sonnet)-4-5/;

export const anthropic: VisionProvider = {
  async listModels(apiKey) {
    try {
      const models = [];
      // 默认只返回在线和即将停用的，不含已停用的
      for await (const m of createClient(apiKey).models.list({ limit: 100 })) {
        models.push({
          id: m.id,
          label: m.display_name,
          createdAt: Date.parse(m.created_at) || undefined,
          vision: m.capabilities?.image_input.supported,
          deprecated: m.lifecycle === 'deprecated',
          shutdownDate: m.retires_at?.slice(0, 10),
        });
      }
      return models;
    } catch (e) {
      throw toAiError(e);
    }
  },

  async recognize(apiKey, model, image) {
    const response = await createClient(apiKey)
      .beta.messages.parse({
        model,
        max_tokens: 8000,
        ...(WITH_FALLBACKS.test(model) && {
          betas: ['server-side-fallback-2026-07-01' as const],
          fallbacks: 'default' as const,
        }),
        output_config: {
          ...(!WITHOUT_EFFORT.test(model) && { effort: 'low' as const }),
          format: betaZodOutputFormat(RecognitionSchema),
        },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image.base64 } },
              { type: 'text', text: buildPrompt(image.width, image.height) },
            ],
          },
        ],
      })
      .catch((e: unknown) => {
        throw toAiError(e);
      });

    if (response.stop_reason === 'refusal') throw new AiError('AI 拒绝了这次识别，换个角度再试试');
    if (response.stop_reason === 'max_tokens') throw new AiError('AI 返回内容过长，请重试', 'bad-output');
    if (!response.parsed_output) throw new AiError('识别结果格式异常，请重试', 'bad-output');
    return response.parsed_output;
  },
};

function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof Anthropic.AuthenticationError) return new AiError('Anthropic API Key 无效，请到设置页检查', 'auth');
  if (error instanceof Anthropic.NotFoundError) return new AiError('Anthropic 的这个模型不存在或已下线', 'model-gone');
  if (error instanceof Anthropic.PermissionDeniedError) return new AiError('这个 Anthropic Key 没有权限使用该模型');
  if (error instanceof Anthropic.RateLimitError) return new AiError('Anthropic 请求太频繁或额度不足，稍后再试');
  if (error instanceof Anthropic.APIConnectionTimeoutError) return new AiError('Anthropic 超时没有返回，检查一下网络');
  if (error instanceof Anthropic.APIConnectionError) return new AiError('连不上 Anthropic，检查网络或代理');
  if (error instanceof Anthropic.APIError) return new AiError(`Anthropic 返回错误 ${error.status ?? ''}：${error.message}`);
  // SDK 解析 JSON 失败时抛的是普通错误
  return new AiError('识别结果格式异常，请重试', 'bad-output');
}
