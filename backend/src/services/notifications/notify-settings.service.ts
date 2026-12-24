import { Injectable } from '@nestjs/common';
import { categoryOf, NOTIFY_CATEGORIES, NOTIFY_RULES, type NotifyLevel, type NotifySettingsDto } from '@utt/shared';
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
    const [rows, joined] = await Promise.all([
      this.prisma.notifySetting.findMany({ where: { userId } }),
      this.prisma.socialGroupMember.findMany({
        where: { userId, status: 'ACTIVE', group: { hiddenAt: null } },
        select: { notify: true, role: true, group: { select: { id: true, name: true } } },
      }),
    ]);
    const saved = new Map(rows.map((r) => [r.category, r.level]));
    return {
      levels: Object.fromEntries(
        NOTIFY_CATEGORIES.map((c) => [c, saved.get(c) ?? DEFAULT_LEVEL]),
      ) as NotifySettingsDto['levels'],
      groups: joined
        .map((m) => ({ ...m.group, level: m.notify, isManager: m.role !== 'MEMBER' }))
        .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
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

  /**
   * Mức của từng người với một loại thông báo, hỏi một lần cho cả danh sách. Có `groupId` thì lấy mức im lặng hơn giữa loại
   * và nhóm. Loại không thuộc mục nào thì luôn ở mức mặc định, dù nhóm đang tắt.
   */
  async levelsFor(userIds: string[], type: string, groupId?: string): Promise<Map<string, NotifyLevel>> {
    const levels = new Map(userIds.map((id) => [id, DEFAULT_LEVEL]));
    const category = categoryOf(type);
    if (!category) return levels;
    const rows = await this.prisma.notifySetting.findMany({ where: { category, userId: { in: userIds } } });
    for (const r of rows) levels.set(r.userId, r.level);
    if (!groupId) return levels;
    const members = await this.prisma.socialGroupMember.findMany({
      where: { groupId, status: 'ACTIVE', userId: { in: userIds } },
      select: { userId: true, notify: true },
    });
    const chosen = new Map(members.map((m) => [m.userId, m.notify]));
    // Bài mới chỉ dành cho người còn trong nhóm và chọn "Mọi bài mới"; việc khác thì chỉ mức Tắt mới chặn.
    const wanted = (id: string) => (type === 'group.post_new' ? chosen.get(id) === 'ALL' : chosen.get(id) !== 'OFF');
    for (const id of userIds) if (!wanted(id)) levels.set(id, 'OFF');
    return levels;
  }
}
