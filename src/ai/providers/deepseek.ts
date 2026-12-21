import { AiError } from '../errors';
import { buildPrompt, parseRecognition, recognitionJsonSchema } from '../schema';
import { requestJson } from './http';
import type { VisionProvider } from './types';

// 文档：https://api-docs.deepseek.com/guides/vision

const BASE = 'https://api.deepseek.com';
const LABEL = 'DeepSeek';
const headers = (apiKey: string) => ({ Authorization: `Bearer ${apiKey}` });

interface Completion {
  choices?: { finish_reason?: string; message?: { content?: string | null } }[];
}

export const deepseek: VisionProvider = {
  async listModels(apiKey) {
    const data = (await requestJson(LABEL, apiKey, `${BASE}/models`, { headers: headers(apiKey) })) as {
      data?: { id: string; name?: string; input_modalities?: string[] }[];
    };
    return (data.data ?? []).map((m) => ({
      id: m.id,
      label: m.name,
      vision: m.input_modalities?.includes('image'),
    }));
  },

  async recognize(apiKey, model, image) {
    // 只有 JSON 模式，不能强制 schema，所以把 schema 写进提示词。
    // 文档没说明坐标基准，用归一化坐标，不受图片被缩放的影响。
    const prompt = `${buildPrompt(image.width, image.height, 'normalized')}

Answer with one JSON object only, matching this JSON Schema exactly:
${JSON.stringify(recognitionJsonSchema())}`;

    const result = (await requestJson(LABEL, apiKey, `${BASE}/chat/completions`, {
      headers: headers(apiKey),
      body: {
        model,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.base64}` } },
            ],
          },
        ],
        response_format: { type: 'json_object' },
        reasoning_effort: 'low',
        max_tokens: 8000,
      },
    })) as Completion;

    const choice = result.choices?.[0];
    if (choice?.finish_reason === 'content_filter') throw new AiError('AI 拒绝了这次识别，换个角度再试试');
    if (choice?.finish_reason === 'length') throw new AiError('AI 返回内容不完整，请重试', 'bad-output');
    return parseRecognition(choice?.message?.content ?? '', image);
  },
};
