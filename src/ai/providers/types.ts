import type { CarName, RawRecognition } from '../schema';

export interface InputImage {
  base64: string;
  width: number;
  height: number;
  /** 用户手动改过的车型，AI 以它为准 */
  confirmed?: CarName;
}

/** 厂商接口返回的一个在线模型。接口没给的信息留空，由模型清单补充。 */
export interface RemoteModel {
  id: string;
  label?: string;
  /** 发布时间（毫秒），用来排序 */
  createdAt?: number;
  vision?: boolean;
  deprecated?: boolean;
  /** YYYY-MM-DD */
  shutdownDate?: string;
}

/** 每家厂商实现这两个方法，出错都抛 AiError */
export interface VisionProvider {
  /** 这个 Key 现在能用的对话模型，已去掉语音、画图等用途不对的 */
  listModels(apiKey: string): Promise<RemoteModel[]>;
  /** 识别一张图。返回的坐标已换算成这张图的像素。 */
  recognize(apiKey: string, model: string, image: InputImage): Promise<RawRecognition>;
}
