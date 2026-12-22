import { type Env } from '../../config/env';
import { type AiProvider } from './ai-provider';
import { FakeAiProvider } from './fake-ai.provider';

/** Chọn nhà cung cấp theo biến AI_PROVIDER. Hiện chỉ có `fake` (không gọi mạng, không tốn phí). */
export function createAiProvider(env: Pick<Env, 'AI_PROVIDER'>): AiProvider {
  if (env.AI_PROVIDER === 'fake') return new FakeAiProvider();
  throw new Error(`AI_PROVIDER="${env.AI_PROVIDER}" chưa được hỗ trợ (chỉ có "fake").`);
}
