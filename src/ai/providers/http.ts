import { AiError } from '../errors';

const TIMEOUT_MS = 60_000;

/** OpenAI / Gemini / DeepSeek 共用的请求：超时、网络错误重试一次、错误翻译 */
export async function requestJson(
  label: string,
  apiKey: string,
  url: string,
  init: { headers: Record<string, string>; body?: unknown },
): Promise<unknown> {
  const send = () => attempt(label, url, init);
  const response = await send().catch((e) => {
    if (e instanceof AiError) throw e;
    return send().catch((again) => {
      throw again instanceof AiError ? again : new AiError(`连不上 ${label}，检查网络或代理`);
    });
  });
  if (response.ok) {
    try {
      return JSON.parse(response.text);
    } catch {
      throw new AiError(`${label} 返回的内容不完整，请重试`, 'bad-output');
    }
  }
  throw toAiError(label, response.status, response.text, apiKey);
}

async function attempt(label: string, url: string, init: { headers: Record<string, string>; body?: unknown }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    });
    return { ok: response.ok, status: response.status, text: await response.text() };
  } catch (e) {
    if (controller.signal.aborted) throw new AiError(`${label} 超时没有返回，换个快一点的模型或稍后再试`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

function toAiError(label: string, status: number, text: string, apiKey: string): AiError {
  const { code, message } = readError(text);
  const detail = `${code} ${message}`;

  // Gemini 的无效 Key 返回 400 而不是 401
  if (status === 401 || /API_KEY_INVALID|invalid_api_key|API key not valid/i.test(detail)) {
    return new AiError(`${label} API Key 无效，请到设置页检查`, 'auth');
  }
  if (
    status === 404 ||
    status === 410 ||
    /model_not_found|model.{0,80}(not exist|not found|deprecated|decommissioned|retired|shut ?down)/i.test(detail)
  ) {
    return new AiError(`${label} 的这个模型不存在或已下线`, 'model-gone');
  }
  if (status === 402 || /insufficient_quota|billing/i.test(detail)) {
    return new AiError(`${label} 账户余额或额度不足`);
  }
  if (status === 403) return new AiError(`这个 ${label} Key 没有权限，或所在地区不支持`);
  if (status === 429) return new AiError(`${label} 请求太频繁或额度用完，稍后再试`);
  if (status >= 500) return new AiError(`${label} 服务暂时不可用（${status}），稍后再试`);
  // 有的厂商会把 Key 原样写进错误信息，显示前去掉
  return new AiError(`${label} 返回错误 ${status}：${message.split(apiKey).join('***').slice(0, 200)}`);
}

function readError(text: string): { code: string; message: string } {
  try {
    const parsed = JSON.parse(text) as unknown;
    // Gemini 有时把错误包在数组里
    const body = (Array.isArray(parsed) ? parsed[0] : parsed) as { error?: Record<string, unknown> } | null;
    const error = body?.error ?? {};
    return {
      code: [error.code, error.status, JSON.stringify(error.details ?? '')].join(' '),
      message: String(error.message ?? ''),
    };
  } catch {
    return { code: '', message: text.slice(0, 200) };
  }
}
