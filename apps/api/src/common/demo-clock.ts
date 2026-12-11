import type Redis from 'ioredis';

/** Số ngày tua đồng hồ (DEMO_MODE) lưu trong Redis để demo:reset xóa được và API khởi động lại vẫn giữ. */
export const DEMO_CLOCK_KEY = 'demo:clock:offsetDays';

/** Tiền tố khóa của BullMQ (mặc định `bull:`): chứa lịch lặp (archive-due, end-reminder, due-reminders) chỉ được tạo lúc API khởi động. */
const BULL_PREFIX = 'bull:';

/**
 * Xóa mọi khóa của ứng dụng trong DB Redis hiện tại (phiên, bộ đếm thử, giới hạn AI, lệch đồng hồ demo...) nhưng giữ khóa BullMQ,
 * để API đang chạy không mất lịch nhắc hạn và lưu trữ lớp sau `npm run demo:reset`. Trả về số khóa đã xóa.
 */
export async function clearAppRedisKeys(redis: Redis): Promise<number> {
  let cursor = '0';
  let removed = 0;
  do {
    const [next, keys] = await redis.scan(cursor, 'COUNT', 500);
    cursor = next;
    const app = keys.filter((k) => !k.startsWith(BULL_PREFIX));
    if (app.length > 0) removed += await redis.del(...app);
  } while (cursor !== '0');
  return removed;
}
