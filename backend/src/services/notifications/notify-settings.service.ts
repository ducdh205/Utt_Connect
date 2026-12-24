import { Injectable } from '@nestjs/common';
import {
  NOTIFY_CATEGORIES,
  NOTIFY_RULES,
  type NotifyCategory,
  type NotifyLevel,
  type NotifySettingsDto,
} from '@utt/shared';
import { PrismaService } from '../../config/prisma.service';
import { notifySettingSchema } from '../../models/user.model';
import { invalid } from '../../utils/errors';
import { parseInput } from '../../utils/validation';

const DEFAULT_LEVEL: NotifyLevel = 'PUSH';

/** Mức nhận từng loại thông báo. Chỉ lưu những mức khác mặc định. */
@Injectable()
export class NotifySettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(userId: string): Promise<NotifySettingsDto> {
    const rows = await this.prisma.notifySetting.findMany({ where: { userId } });
    const saved = new Map(rows.map((r) => [r.category, r.level]));
    return {
      levels: Object.fromEntries(
        NOTIFY_CATEGORIES.map((c) => [c, saved.get(c) ?? DEFAULT_LEVEL]),
      ) as NotifySettingsDto['levels'],
    };
  }

  async set(userId: string, input: unknown): Promise<void> {
    const { category, level } = parseInput(notifySettingSchema, input);
    if (!NOTIFY_RULES[category].levels.includes(level))
      throw invalid(level === 'OFF' ? 'Loại thông báo này không tắt hẳn được.' : 'Loại thông báo này không có mức đó.');
    if (level === DEFAULT_LEVEL) {
      await this.prisma.notifySetting.deleteMany({ where: { userId, category } });
      return;
    }
    await this.prisma.notifySetting.upsert({
      where: { userId_category: { userId, category } },
      update: { level },
      create: { userId, category, level },
    });
  }

  /** Mức của từng người với một loại, hỏi một lần cho cả danh sách. `category` null thì ai cũng ở mức mặc định. */
  async levelsFor(userIds: string[], category: NotifyCategory | null): Promise<Map<string, NotifyLevel>> {
    const levels = new Map(userIds.map((id) => [id, DEFAULT_LEVEL]));
    if (!category) return levels;
    const rows = await this.prisma.notifySetting.findMany({ where: { category, userId: { in: userIds } } });
    for (const r of rows) levels.set(r.userId, r.level);
    return levels;
  }
}
