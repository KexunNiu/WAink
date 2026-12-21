import { anthropic } from './anthropic';
import { deepseek } from './deepseek';
import { gemini } from './gemini';
import type { ProviderId } from './info';
import { openai } from './openai';
import type { VisionProvider } from './types';

export * from './info';
export type { InputImage, RemoteModel, VisionProvider } from './types';

export const ADAPTERS: Record<ProviderId, VisionProvider> = { anthropic, openai, gemini, deepseek };
