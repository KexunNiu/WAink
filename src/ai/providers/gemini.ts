import { AiError } from '../errors';
import { buildPrompt, parseRecognition, recognitionJsonSchema } from '../schema';
import { requestJson } from './http';
import type { RemoteModel, VisionProvider } from './types';

// 文档：https://ai.google.dev/gemini-api/docs/image-understanding

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const LABEL = 'Gemini';
// Key 放请求头，不放网址参数
const headers = (apiKey: string) => ({ 'x-goog-api-key': apiKey });

const NOT_CHAT =
  /live|tts|image|banana|transcribe|embedding|audio|robotics|computer-use|omni|decision|translate|-\d{3}$|-\d{2}-\d{4}$/;

interface Interaction {
  status?: string;
  steps?: { type: string; content?: { type: string; text?: string }[] }[];
}

export const gemini: VisionProvider = {
  async listModels(apiKey) {
    const models: RemoteModel[] = [];
    let pageToken = '';
    do {
      const query = `pageSize=1000${pageToken && `&pageToken=${encodeURIComponent(pageToken)}`}`;
      const page = (await requestJson(LABEL, apiKey, `${BASE}/models?${query}`, { headers: headers(apiKey) })) as {
        models?: { name: string; displayName?: string }[];
        nextPageToken?: string;
      };
      for (const m of page.models ?? []) {
        const id = m.name.replace(/^models\//, '');
        // 接口不说明能不能看图、是否停用，由模型清单补充
        if (id.startsWith('gemini-') && !NOT_CHAT.test(id)) models.push({ id, label: m.displayName });
      }
      pageToken = page.nextPageToken ?? '';
    } while (pageToken);
    return models;
  },

  async recognize(apiKey, model, image) {
    const result = (await requestJson(LABEL, apiKey, `${BASE}/interactions`, {
      headers: { ...headers(apiKey), 'Api-Revision': '2026-05-20' },
      body: {
        model,
        // 默认会在 Google 那边保存请求，这里关掉
        store: false,
        input: [
          // Gemini 的坐标固定用 0-1000 归一化
          { type: 'text', text: buildPrompt(image.width, image.height, 'normalized') },
          { type: 'image', data: image.base64, mime_type: 'image/jpeg' },
        ],
        response_format: { type: 'text', mime_type: 'application/json', schema: recognitionJsonSchema() },
        generation_config: { thinking_level: 'low', max_output_tokens: 8000 },
      },
    })) as Interaction;

    if (result.status === 'incomplete') throw new AiError('AI 返回内容不完整，请重试', 'bad-output');
    const text = (result.steps ?? [])
      .flatMap((step) => (step.type === 'model_output' ? (step.content ?? []) : []))
      .map((c) => c.text ?? '')
      .join('');
    return parseRecognition(text, image);
  },
};
