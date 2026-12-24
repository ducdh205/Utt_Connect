import { Prisma } from '../generated/prisma/client';

/*
 * Hai người chặn nhau (ai chặn ai cũng tính), viết hai lần: cho điều kiện Prisma và cho truy vấn SQL.
 * Sửa một chỗ thì sửa cả hai.
 */

/** Điều kiện trên người dùng: không chặn `viewerId` và không bị `viewerId` chặn. */
export const notBlockedWith = (viewerId: string) =>
  ({
    blocksMade: { none: { blockedId: viewerId } },
    blocksReceived: { none: { blockerId: viewerId } },
  }) satisfies Prisma.UserWhereInput;

/** `authorColumn` là cột mã người viết, ví dụ Prisma.sql`p."authorId"`. */
export const notBlockedSql = (viewerId: string, authorColumn: Prisma.Sql): Prisma.Sql =>
  Prisma.sql`${authorColumn} NOT IN (
    SELECT "blockerId" FROM "Block" WHERE "blockedId" = ${viewerId}
    UNION ALL SELECT "blockedId" FROM "Block" WHERE "blockerId" = ${viewerId})`;
