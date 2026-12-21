export type AiErrorKind =
  | 'auth'
  /** 模型不存在 / 已下线，或这个 Key 用不了它：换模型能解决 */
  | 'model-gone'
  /** 返回的内容不是约定的 JSON：重试一次可能解决 */
  | 'bad-output'
  | 'other';

/** 四家的错误都翻译成这个，message 直接给用户看 */
export class AiError extends Error {
  constructor(
    message: string,
    readonly kind: AiErrorKind = 'other',
  ) {
    super(message);
  }
}
