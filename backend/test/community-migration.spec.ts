import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { toSearch } from '@utt/shared';
import { Client } from 'pg';

const MIGRATIONS = join(__dirname, '../src/migrations');
const TARGET = '20261224120000_community_posts';
const sqlOf = (name: string) => readFileSync(join(MIGRATIONS, name, 'migration.sql'), 'utf8');
const BEFORE = readdirSync(MIGRATIONS)
  .filter((name) => /^\d/.test(name) && name < TARGET)
  .sort();

const urlOf = (database: string) => {
  const url = new URL(process.env.DATABASE_URL!);
  url.pathname = `/${database}`;
  return url.toString();
};
const MAIN = new URL(process.env.DATABASE_URL!).pathname.slice(1);
const TEMP = `${MAIN}_gop`;

/** Mỗi dòng: bảng, kind, tiêu đề (chỉ tin rao), nội dung, đã ẩn chưa. */
const OLD = [
  { table: 'StudyPost', id: 'hoc-1', kind: 'STUDY_BUDDY', body: 'Tìm bạn\nôn ½ môn…\r\n\tGiải tích', hidden: false },
  { table: 'StudyPost', id: 'hoc-2', kind: 'TUTOR', body: 'Nhận\u00A0dạy ❤️ 1️⃣ môn', hidden: true },
  { table: 'Classified', id: 'rao-1', kind: 'ROOM', title: 'Phòng  TRỌ Đống Đa', body: '  Gần trường ', hidden: false },
  {
    table: 'Classified',
    id: 'rao-2',
    kind: 'LOST_FOUND',
    title: 'Mất ví ở ĐƯỜNG Láng'.normalize('NFD'),
    body: 'Ví\u202Fmàu\u2003nâu\uFEFF',
    hidden: false,
  },
] as const;

describe('migration gộp bài Cộng đồng', () => {
  let main: Client;
  let db: Client;
  let second: Client;

  beforeAll(async () => {
    main = new Client({ connectionString: urlOf(MAIN) });
    await main.connect();
  });
  afterAll(() => main.end());

  const dropTemp = () => main.query(`DROP DATABASE IF EXISTS "${TEMP}" WITH (FORCE)`);

  beforeEach(async () => {
    await dropTemp();
    await main.query(`CREATE DATABASE "${TEMP}"`);
    [db, second] = [new Client({ connectionString: urlOf(TEMP) }), new Client({ connectionString: urlOf(TEMP) })];
    // Ca hỏng giữa chừng thì CSDL bị xóa khi còn kết nối: không để lỗi đó che mất lỗi thật.
    for (const client of [db, second]) client.on('error', () => undefined);
    await Promise.all([db.connect(), second.connect()]);
    for (const name of BEFORE) await db.query(sqlOf(name));

    await db.query(`
      INSERT INTO "User" ("id", "email", "name", "nameSearch") VALUES ('u1', 'u1@demo.test', 'An', 'an'), ('u2', 'u2@demo.test', 'Bình', 'binh');
      INSERT INTO "Department" ("id", "code", "name") VALUES ('d1', 'CNTT', 'Công nghệ');
      INSERT INTO "Course" ("id", "code", "name", "departmentId") VALUES ('m1', 'INT1', 'Giải tích', 'd1');
      INSERT INTO "Report" ("id", "reporterId", "targetType", "targetId", "reason") VALUES ('r1', 'u2', 'CLASSIFIED', 'rao-1', 'Lừa đảo');`);
    for (const [i, p] of OLD.entries()) {
      const createdAt = `2026-12-0${i + 1} 01:02:03.456`;
      const hiddenAt = p.hidden ? '2026-12-09 00:00:00' : null;
      if (p.table === 'StudyPost')
        await db.query(
          `INSERT INTO "StudyPost" ("id", "createdAt", "authorId", "kind", "courseId", "body", "hiddenAt")
           VALUES ($1, $2, 'u1', $3, $4, $5, $6)`,
          [p.id, createdAt, p.kind, p.kind === 'TUTOR' ? 'm1' : null, p.body, hiddenAt],
        );
      else
        await db.query(
          `INSERT INTO "Classified" ("id", "createdAt", "authorId", "kind", "title", "body", "hiddenAt")
           VALUES ($1, $2, 'u2', $3, $4, $5, $6)`,
          [p.id, createdAt, p.kind, p.title, p.body, hiddenAt],
        );
    }
  }, 60_000);

  afterEach(async () => {
    await Promise.allSettled([db.end(), second.end()]);
    await dropTemp();
  });

  const tableExists = async (name: string) =>
    (await db.query('SELECT to_regclass($1) IS NOT NULL AS ok', [`"${name}"`])).rows[0].ok;
  /** Các cột vốn có của bài cũ, lấy y nguyên dạng chữ của Postgres để so từng ký tự. */
  const oldRows = async () =>
    (
      await db.query(`
        SELECT * FROM (
          SELECT "id", "createdAt"::text, "authorId", "kind"::text, NULL AS "title", "body", "courseId", "hiddenAt"::text FROM "StudyPost"
          UNION ALL
          SELECT "id", "createdAt"::text, "authorId", "kind"::text, "title", "body", NULL, "hiddenAt"::text FROM "Classified"
        ) t ORDER BY "id"`)
    ).rows;

  it('đủ bốn bài với mọi cột cũ, chữ tìm giống toSearch, báo cáo còn nguyên, hai bảng cũ đã bỏ', async () => {
    const before = await oldRows();
    const reports = (await db.query('SELECT * FROM "Report"')).rows;
    await db.query(sqlOf(TARGET));

    const { rows } = await db.query(`
      SELECT "id", "createdAt"::text, "authorId", "kind"::text, "title", "body", "courseId", "hiddenAt"::text
      FROM "CommunityPost" ORDER BY "id"`);
    expect(rows).toHaveLength(4);
    expect(rows).toEqual(before);

    const searches = (await db.query('SELECT "id", "search" FROM "CommunityPost" ORDER BY "id"')).rows;
    expect(searches).toEqual(
      OLD.map((p) => ({ id: p.id, search: toSearch('title' in p ? `${p.title} ${p.body}` : p.body) })),
    );
    const blank = await db.query(`
      SELECT 1 FROM "CommunityPost"
      WHERE num_nonnulls("side", "price", "payUnit", "place", "happenedOn", "editedAt", "doneAt", "deletedAt") = 0`);
    expect(blank.rowCount).toBe(4);

    expect((await db.query('SELECT * FROM "Report"')).rows).toEqual(reports);
    expect([await tableExists('StudyPost'), await tableExists('Classified')]).toEqual([false, false]);
  });

  it('hỏng giữa chừng thì trở lại như trước: hai bảng cũ còn đủ dữ liệu', async () => {
    const before = await oldRows();
    await expect(db.query(`${sqlOf(TARGET)}\nSELECT 1/0;`)).rejects.toThrow('division by zero');
    expect(await oldRows()).toEqual(before);
    expect(await tableExists('CommunityPost')).toBe(false);
  });

  it('bài đang đăng dở lúc bắt đầu chuyển thì cũng được chuyển', async () => {
    await second.query('BEGIN');
    await second.query(`
      INSERT INTO "Classified" ("id", "authorId", "kind", "title", "body") VALUES ('rao-3', 'u1', 'JOB', 'Đăng dở', 'x')`);
    const migrating = db.query(sqlOf(TARGET));
    migrating.catch(() => undefined);
    for (let i = 0; ; i++) {
      const waiting = await main.query(
        `SELECT 1 FROM pg_stat_activity WHERE datname = $1 AND wait_event_type = 'Lock'`,
        [TEMP],
      );
      if (waiting.rowCount) break;
      if (i === 200) throw new Error('Migration không đợi bài đang đăng dở');
      await new Promise((r) => setTimeout(r, 25));
    }
    await second.query('COMMIT');
    await migrating;
    const { rows } = await db.query(`SELECT "title", "search" FROM "CommunityPost" WHERE "id" = 'rao-3'`);
    expect(rows).toEqual([{ title: 'Đăng dở', search: 'dang do x' }]);
  });
});
