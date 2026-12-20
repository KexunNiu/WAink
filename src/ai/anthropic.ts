import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod.js';

import { buildPrompt, RecognitionSchema, type RawRecognition } from './schema';

export const DEFAULT_ANTHROPIC_MODEL = 'claude-opus-5-5';

function createClient(apiKey: string) {
  return new Anthropic({
    apiKey,
    // Key 只存在用户自己手机上，app 直接调用 API（DESIGN.md 第 2 节）
    dangerouslyAllowBrowser: true,
    timeout: 30_000,
    maxRetries: 1,
  });
}

/** 测试 Key：拉一次模型列表，成功返回可用模型数量 */
export async function testAnthropicKey(apiKey: string): Promise<number> {
  const client = createClient(apiKey);
  const page = await client.models.list({ limit: 100 });
  return page.data.length;
}

export async function recognizeWithAnthropic(
  apiKey: string,
  image: { base64: string; width: number; height: number },
  model: string = DEFAULT_ANTHROPIC_MODEL,
): Promise<RawRecognition> {
  const client = createClient(apiKey);

  const response = await client.beta.messages.parse({
    model,
    max_tokens: 4000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: {
      effort: 'low',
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
  });

  if (response.stop_reason === 'refusal') {
    throw new RecognitionError('AI 拒绝了这次识别，换个角度再试试');
  }
  if (response.stop_reason === 'max_tokens') {
    throw new RecognitionError('AI 返回内容过长，请重试');
  }
  if (!response.parsed_output) {
    throw new RecognitionError('识别结果格式异常，请重试');
  }
  return response.parsed_output;
}

export class RecognitionError extends Error {}

/** 把 SDK 的错误翻译成给用户看的中文 */
export function describeAnthropicError(error: unknown): string {
  if (error instanceof RecognitionError) return error.message;
  if (error instanceof Anthropic.AuthenticationError) return 'API Key 无效，请到设置页检查';
  if (error instanceof Anthropic.PermissionDeniedError) return '这个 Key 没有权限使用该模型';
  if (error instanceof Anthropic.NotFoundError) return '模型不存在或已下线';
  if (error instanceof Anthropic.RateLimitError) return '请求太频繁或额度不足，稍后再试';
  if (error instanceof Anthropic.APIConnectionTimeoutError) return '请求超时，检查一下网络';
  if (error instanceof Anthropic.APIConnectionError) return '连不上 Anthropic，检查网络或代理';
  if (error instanceof Anthropic.APIError) return `Anthropic 返回错误 ${error.status ?? ''}：${error.message}`;
  return error instanceof Error ? error.message : String(error);
}
