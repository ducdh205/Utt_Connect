import { z } from 'zod';

/** Mạng Docker riêng của Caddy (docker-compose.yml, network `edge`): chỉ có cổng (gateway) và chính Caddy. */
export const DEFAULT_PROXY_SUBNET = '172.31.250.0/24';

/**
 * Ngưỡng mặc định cho embedding giả lập (FakeAiProvider, băm theo từ). Đo trên 15 tài liệu demo:
 * câu lạc đề giống nhất 0,21; câu đúng chủ đề thường từ 0,35 trở lên (câu hỏi mẫu của demo 0,37).
 * Câu hỏi quá ngắn (2–3 từ, ví dụ "Logistics là gì?") có thể dưới ngưỡng: giới hạn của embedding giả lập.
 * Đổi sang nhà cung cấp embedding thật thì phải đo và đặt lại AI_MIN_SIMILARITY.
 */
export const DEFAULT_AI_MIN_SIMILARITY = 0.25;

const bool = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  S3_ENDPOINT: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1).default('uttconnect'),
  S3_REGION: z.string().default('us-east-1'),
  APP_ORIGIN: z.string().default('http://localhost:8080'),
  /**
   * Địa chỉ proxy được tin để đọc X-Forwarded-For (giá trị `trust proxy` của Express, nhiều mục cách nhau bằng dấu phẩy).
   * Mặc định là mạng Docker riêng của Caddy (PROXY_SUBNET): chỉ Caddy mới đặt được IP người dùng. Kiểm thử dùng `loopback`.
   */
  TRUST_PROXY: z.string().optional(),
  PROXY_SUBNET: z.string().default(DEFAULT_PROXY_SUBNET),
  DEMO_MODE: bool,
  CHAT_SYNC_ON_BOOT: bool,
  DEMO_PASSCODE: z.string().optional(),
  DEMO_STAFF_PASSCODE: z.string().optional(),
  LECTURER_GOOGLE_DOMAIN: z.string().optional(),
  STUDENT_MS_TENANT_ID: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  MS_CLIENT_ID: z.string().optional(),
  MS_CLIENT_SECRET: z.string().optional(),
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),
  AI_PROVIDER: z.string().default('fake'),
  /** Ngưỡng độ giống (1 − cosine distance) tối thiểu để một đoạn tài liệu được dùng trả lời. */
  AI_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(DEFAULT_AI_MIN_SIMILARITY),
});

export type Env = z.infer<typeof schema>;

/** Giá trị `trust proxy` cho Express: TRUST_PROXY nếu có, không thì mạng của Caddy. */
export function trustProxyOf(env: Pick<Env, 'TRUST_PROXY' | 'PROXY_SUBNET'>): string[] {
  return (env.TRUST_PROXY ?? env.PROXY_SUBNET)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const ENV = Symbol('ENV');

/** Đọc và kiểm tra biến môi trường. Chuỗi rỗng coi như chưa đặt. */
export function loadEnv(source: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env): Env {
  const cleaned: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) cleaned[k] = v === '' ? undefined : v;
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Biến môi trường không hợp lệ: ${detail}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.DEMO_MODE) {
    throw new Error('Không được bật DEMO_MODE khi NODE_ENV=production');
  }
  return parsed.data;
}
