import { AiError } from '../errors';
import { buildPrompt, parseRecognition, recognitionJsonSchema } from '../schema';
import { requestJson } from './http';
import type { VisionProvider } from './types';

// 直接调 REST：只用两个接口，不值得把整个 openai SDK 打包进 app。
// 文档：https://developers.openai.com/api/docs/guides/images-vision

const BASE = 'https://api.openai.com/v1';
const LABEL = 'OpenAI';
const headers = (apiKey: string) => ({ Authorization: `Bearer ${apiKey}` });

/** gpt-6.1-terra → 6。带日期的快照、语音、画图、代码专用等返回 null */
function chatMajor(id: string): number | null {
  if (/audio|realtime|live|transcribe|tts|image|search|codex|cyber|instruct|-pro|\d{4}-\d{2}-\d{2}|-\d{4}(-|$)/.test(id)) {
    return null;
  }
  const match = /^gpt-(\d+)/.exec(id);
  return match ? Number(match[1]) : null;
}

interface ResponsesResult {
  status?: string;
  output?: { type: string; content?: { type: string; text?: string }[] }[];
}

export const openai: VisionProvider = {
  async listModels(apiKey) {
    const data = (await requestJson(LABEL, apiKey, `${BASE}/models`, { headers: headers(apiKey) })) as {
      data?: { id: string; created?: number; shutdown_date?: string | null }[];
    };
    return (data.data ?? []).flatMap((m) => {
      const major = chatMajor(m.id);
      if (major === null) return [];
      return {
        id: m.id,
        createdAt: m.created ? m.created * 1000 : undefined,
        // 接口不说明能不能看图；官方文档写明近几代 GPT 都支持
        vision: major >= 5 || /^gpt-4(o|\.1)/.test(m.id),
        deprecated: !!m.shutdown_date,
        shutdownDate: m.shutdown_date?.slice(0, 10),
      };
    });
  },

  async recognize(apiKey, model, image) {
    const result = (await requestJson(LABEL, apiKey, `${BASE}/responses`, {
      headers: headers(apiKey),
      body: {
        model,
        store: false,
        max_output_tokens: 8000,
        // gpt-4 系列不接受 reasoning 参数
        ...((chatMajor(model) ?? 5) >= 5 && { reasoning: { effort: 'low' } }),
        input: [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: buildPrompt(image.width, image.height) },
              { type: 'input_image', image_url: `data:image/jpeg;base64,${image.base64}`, detail: 'high' },
            ],
          },
        ],
        text: { format: { type: 'json_schema', name: 'vehicle', schema: recognitionJsonSchema(), strict: true } },
      },
    })) as ResponsesResult;

    const content = (result.output ?? []).flatMap((item) => (item.type === 'message' ? (item.content ?? []) : []));
    if (content.some((c) => c.type === 'refusal')) throw new AiError('AI 拒绝了这次识别，换个角度再试试');
    if (result.status === 'incomplete') throw new AiError('AI 返回内容不完整，请重试', 'bad-output');
    return parseRecognition(content.map((c) => c.text ?? '').join(''));
  },
};
