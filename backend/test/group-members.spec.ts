import { makeFactories } from './factories';
import { bootApp, loginAs, resetDb, type Ctx } from './helpers';

type Agent = ReturnType<Ctx['http']>;
const PEOPLE = ['leader', 'deputy', 'member', 'outsider'] as const;
type Who = (typeof PEOPLE)[number];

describe('hội nhóm: thành viên', () => {
  let ctx: Ctx;
  let f: ReturnType<typeof makeFactories>;
  const as = {} as Record<Who, Agent>;
  const ids = {} as Record<Who, string>;

  beforeAll(async () => {
    ctx = await bootApp();
    f = makeFactories(ctx.prisma);
  });
  afterAll(() => ctx.close());
  beforeEach(async () => {
    await resetDb(ctx.prisma);
    for (const [i, who] of PEOPLE.entries()) {
      const email = `sv${i + 1}@demo.test`;
      ids[who] = (await f.user({ email, name: `Bạn ${who}` })).id;
      as[who] = await loginAs(ctx, email);
    }
  });

  /** Nhóm có trưởng, phó và một thành viên. */
  async function make(visibility = 'PUBLIC') {
    const res = await as.leader.post('/api/groups').send({ name: 'Nhóm Thử', visibility });
    expect(res.status).toBe(201);
    const groupId = res.body.id as string;
    await ctx.prisma.socialGroupMember.createMany({
      data: [
        { groupId, userId: ids.deputy, role: 'DEPUTY', status: 'ACTIVE' },
        { groupId, userId: ids.member, role: 'MEMBER', status: 'ACTIVE' },
      ],
    });
    return groupId;
  }
  const row = (groupId: string, who: Who) =>
    ctx.prisma.socialGroupMember.findUnique({ where: { groupId_userId: { groupId, userId: ids[who] } } });
  const setStatus = (groupId: string, who: Who, status: 'REQUESTED' | 'INVITED' | 'BANNED') =>
    ctx.prisma.socialGroupMember.create({ data: { groupId, userId: ids[who], status } });
  const join = (g: string, who: Who = 'outsider') => as[who].post(`/api/groups/${g}/join`);
  /** `seen`: trạng thái mà người bấm đang thấy trên trang; bỏ trống là trạng thái hiện tại. */
  const leave = async (g: string, who: Who = 'outsider', seen?: string) =>
    as[who].delete(`/api/groups/${g}/join`).send({ status: seen ?? (await row(g, who))?.status ?? 'ACTIVE' });
  const invite = (g: string, by: Who, who: Who = 'outsider') =>
    as[by].post(`/api/groups/${g}/invites`).send({ userId: ids[who] });
  const remove = async (g: string, by: Who, who: Who, seen?: string) =>
    as[by]
      .delete(`/api/groups/${g}/members/${ids[who]}`)
      .send({ status: seen ?? (await row(g, who))?.status ?? 'ACTIVE' });
  const ban = (g: string, by: Who, who: Who) => as[by].post(`/api/groups/${g}/members/${ids[who]}/ban`);
  const setRole = (g: string, by: Who, who: Who, role: unknown) =>
    as[by].patch(`/api/groups/${g}/members/${ids[who]}`).send({ role });
  const transfer = (g: string, by: Who, who: Who) =>
    as[by].post(`/api/groups/${g}/transfer`).send({ userId: ids[who] });
  const approve = (g: string, by: Who, who: Who) => as[by].post(`/api/groups/${g}/members/${ids[who]}/approve`);
  const notes = async (who: Who) =>
    (await ctx.prisma.notification.findMany({ where: { userId: ids[who] } })).map((n) => ({
      type: n.type,
      url: (n.payload as { url: string }).url,
    }));

  describe('vào và rời', () => {
    it('công khai: vào ngay', async () => {
      const g = await make('PUBLIC');
      const res = await join(g);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ myStatus: 'ACTIVE', myRole: 'MEMBER', memberCount: 4, canViewContent: true });
    });

    it('riêng tư: xin vào rồi chờ duyệt; trưởng và phó nhóm được báo', async () => {
      const g = await make('PRIVATE');
      const res = await join(g);
      expect(res.body).toMatchObject({ myStatus: 'REQUESTED', myRole: null, memberCount: 3, canViewContent: false });
      expect((await as.leader.get(`/api/groups/${g}`)).body.pendingMembers).toBe(1);
      const expected = [{ type: 'group.requested', url: `/groups/${g}?tab=manage` }];
      expect(await notes('leader')).toEqual(expected);
      expect(await notes('deputy')).toEqual(expected);
      expect(await notes('member')).toEqual([]);
    });

    it('bấm xin vào hai lần không tạo hai yêu cầu, không báo hai lần', async () => {
      const g = await make('PRIVATE');
      await Promise.all([join(g), join(g)]);
      expect(await ctx.prisma.socialGroupMember.count({ where: { groupId: g } })).toBe(4);
      expect(await notes('leader')).toHaveLength(1);
    });

    it('ẩn: người ngoài không vào được, không biết là có nhóm', async () => {
      expect((await join(await make('SECRET'))).status).toBe(404);
    });

    it('bị cấm thì không vào lại được', async () => {
      for (const visibility of ['PUBLIC', 'PRIVATE']) {
        const g = await make(visibility);
        await setStatus(g, 'outsider', 'BANNED');
        expect((await join(g)).status).toBe(403);
      }
    });

    it('nhận lời mời thì vào thẳng, kể cả nhóm riêng tư và ẩn', async () => {
      for (const visibility of ['PRIVATE', 'SECRET']) {
        const g = await make(visibility);
        await setStatus(g, 'outsider', 'INVITED');
        expect((await join(g)).body).toMatchObject({ myStatus: 'ACTIVE' });
      }
    });

    it('rời nhóm, hủy yêu cầu, từ chối lời mời đều trở lại thành người ngoài', async () => {
      const g = await make('PRIVATE');
      expect((await leave(g, 'member')).status).toBe(200);
      expect(await row(g, 'member')).toBeNull();
      for (const status of ['REQUESTED', 'INVITED'] as const) {
        await setStatus(g, 'outsider', status);
        expect((await leave(g)).status).toBe(200);
        expect(await row(g, 'outsider')).toBeNull();
      }
    });

    it('rời không xóa được lệnh cấm', async () => {
      const g = await make();
      await setStatus(g, 'outsider', 'BANNED');
      expect((await leave(g)).status).toBe(403);
      expect(await row(g, 'outsider')).toMatchObject({ status: 'BANNED' });
    });

    it('trưởng nhóm phải chuyển quyền trước khi rời', async () => {
      const g = await make();
      const res = await leave(g, 'leader');
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Hãy chuyển quyền trưởng nhóm trước khi rời.');
    });
  });

  describe('mời', () => {
    it('nhóm công khai: thành viên thường mời được; người được mời nhận thông báo', async () => {
      const g = await make('PUBLIC');
      expect((await invite(g, 'member')).status).toBe(200);
      expect(await row(g, 'outsider')).toMatchObject({ status: 'INVITED' });
      expect(await notes('outsider')).toEqual([{ type: 'group.invited', url: `/groups/${g}` }]);
    });

    it('mời hai lần chỉ báo một lần', async () => {
      const g = await make('PUBLIC');
      await invite(g, 'member');
      expect((await invite(g, 'leader')).status).toBe(200);
      expect(await notes('outsider')).toHaveLength(1);
    });

    it('nhóm riêng tư và ẩn: chỉ trưởng, phó nhóm mời được', async () => {
      for (const visibility of ['PRIVATE', 'SECRET']) {
        const g = await make(visibility);
        expect((await invite(g, 'member')).status).toBe(403);
        expect((await invite(g, 'deputy')).status).toBe(200);
      }
    });

    it('người ngoài không mời được', async () => {
      const other = await f.user();
      const res = await as.outsider.post(`/api/groups/${await make()}/invites`).send({ userId: other.id });
      expect(res.status).toBe(403);
    });

    it('đang xin vào mà được trưởng hoặc phó nhóm mời thì vào thẳng', async () => {
      const g = await make('PRIVATE');
      await setStatus(g, 'outsider', 'REQUESTED');
      expect((await invite(g, 'deputy')).status).toBe(200);
      expect(await row(g, 'outsider')).toMatchObject({ status: 'ACTIVE' });
    });

    it('người bị cấm, đã là thành viên hoặc không tồn tại thì không mời được', async () => {
      const g = await make();
      await setStatus(g, 'outsider', 'BANNED');
      expect((await invite(g, 'leader')).status).toBe(409);
      expect((await invite(g, 'leader', 'member')).status).toBe(409);
      const nobody = await as.leader
        .post(`/api/groups/${g}/invites`)
        .send({ userId: '00000000-0000-4000-8000-000000000000' });
      expect(nobody.status).toBe(404);
      expect((await as.leader.post(`/api/groups/${g}/invites`).send({})).status).toBe(422);
    });

    it('hai người chặn nhau thì không mời nhau được', async () => {
      const g = await make();
      await ctx.prisma.block.create({ data: { blockerId: ids.outsider, blockedId: ids.member } });
      expect((await invite(g, 'member')).status).toBe(403);
      expect((await invite(g, 'leader')).status).toBe(200);
    });
  });

  describe('duyệt', () => {
    it('phó nhóm duyệt: người xin thành thành viên và nhận thông báo', async () => {
      const g = await make('PRIVATE');
      await join(g);
      expect((await approve(g, 'member', 'outsider')).status).toBe(403);
      expect((await approve(g, 'deputy', 'outsider')).status).toBe(200);
      expect(await row(g, 'outsider')).toMatchObject({ status: 'ACTIVE', role: 'MEMBER', joinedAt: expect.any(Date) });
      expect(await notes('outsider')).toEqual([{ type: 'group.approved', url: `/groups/${g}` }]);
      expect((await approve(g, 'deputy', 'outsider')).status).toBe(409);
    });

    it('từ chối yêu cầu thì người đó thành người ngoài, xin lại được', async () => {
      const g = await make('PRIVATE');
      await join(g);
      expect((await remove(g, 'deputy', 'outsider')).status).toBe(200);
      expect(await row(g, 'outsider')).toBeNull();
      expect((await join(g)).body.myStatus).toBe('REQUESTED');
    });
  });

  describe('mời ra, cấm, bỏ cấm', () => {
    it('phó nhóm mời ra và cấm được thành viên thường, không đụng được trưởng và phó khác', async () => {
      const g = await make();
      const other = await f.user();
      await ctx.prisma.socialGroupMember.create({ data: { groupId: g, userId: other.id, role: 'DEPUTY' } });
      expect((await remove(g, 'deputy', 'leader')).status).toBe(403);
      expect((await ban(g, 'deputy', 'leader')).status).toBe(403);
      expect((await as.deputy.delete(`/api/groups/${g}/members/${other.id}`).send({ status: 'ACTIVE' })).status).toBe(
        403,
      );
      expect((await remove(g, 'deputy', 'member')).status).toBe(200);
      expect(await row(g, 'member')).toBeNull();
    });

    it('trưởng nhóm mời ra được phó nhóm, không tự mời mình ra', async () => {
      const g = await make();
      expect((await remove(g, 'leader', 'deputy')).status).toBe(200);
      expect((await remove(g, 'leader', 'leader')).status).toBe(403);
      expect((await ban(g, 'leader', 'leader')).status).toBe(403);
    });

    it('thành viên thường không mời ra hay cấm ai được', async () => {
      const g = await make();
      expect((await remove(g, 'member', 'deputy')).status).toBe(403);
      expect((await ban(g, 'member', 'deputy')).status).toBe(403);
    });

    it('cấm được cả người đang xin vào và người ngoài; bỏ cấm thì vào lại được', async () => {
      const g = await make('PRIVATE');
      await join(g);
      expect((await ban(g, 'deputy', 'outsider')).status).toBe(200);
      expect((await join(g)).status).toBe(403);
      expect((await remove(g, 'deputy', 'outsider')).status).toBe(200);
      expect((await join(g)).body.myStatus).toBe('REQUESTED');
    });

    it('phó nhóm bị cấm thì mất luôn chức', async () => {
      const g = await make();
      expect((await ban(g, 'leader', 'deputy')).status).toBe(200);
      expect(await row(g, 'deputy')).toMatchObject({ status: 'BANNED', role: 'MEMBER' });
    });
  });

  describe('trang cũ: người bấm đang thấy trạng thái đã đổi', () => {
    it.each([
      ['Từ chối người vừa được duyệt', 'REQUESTED', 'ACTIVE'],
      ['Rút lời mời người vừa vào', 'INVITED', 'ACTIVE'],
      ['Từ chối người vừa bị cấm', 'REQUESTED', 'BANNED'],
      ['Mời ra người vừa bị cấm', 'ACTIVE', 'BANNED'],
    ])('%s: 409, không đổi gì', async (_label, seen, status) => {
      const g = await make('PRIVATE');
      await ctx.prisma.socialGroupMember.create({
        data: { groupId: g, userId: ids.outsider, status: status as 'ACTIVE' },
      });
      const res = await remove(g, 'deputy', 'outsider', seen);
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Người này vừa rời đi hoặc đã được người khác xử lý.');
      expect(await row(g, 'outsider')).toMatchObject({ status });
    });

    it.each(['REQUESTED', 'INVITED'])(
      'tự hủy khi đang thấy %s mà vừa được vào nhóm: 409, vẫn ở trong nhóm',
      async (seen) => {
        const g = await make('PRIVATE');
        const res = await leave(g, 'member', seen);
        expect(res.status).toBe(409);
        expect(res.body.message).toBe('Bạn vừa được vào nhóm này. Muốn rời thì chọn Rời nhóm.');
        expect(await row(g, 'member')).toMatchObject({ status: 'ACTIVE' });
      },
    );

    it('bấm Rời nhóm mà chỉ còn lời mời: 409, lời mời vẫn còn', async () => {
      const g = await make('PRIVATE');
      await ctx.prisma.socialGroupMember.create({ data: { groupId: g, userId: ids.outsider, status: 'INVITED' } });
      const res = await leave(g, 'outsider', 'ACTIVE');
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Yêu cầu hoặc lời mời của bạn vừa thay đổi, hãy xem lại.');
      expect(await row(g, 'outsider')).toMatchObject({ status: 'INVITED' });
    });

    it('hủy yêu cầu vừa bị từ chối: coi như xong', async () => {
      expect((await leave(await make('PRIVATE'), 'outsider', 'REQUESTED')).status).toBe(200);
    });

    it('không gửi trạng thái đang thấy thì từ chối, không đoán', async () => {
      const g = await make();
      expect((await as.deputy.delete(`/api/groups/${g}/members/${ids.member}`)).status).toBe(422);
      expect((await as.member.delete(`/api/groups/${g}/join`)).status).toBe(422);
      expect(await row(g, 'member')).toMatchObject({ status: 'ACTIVE' });
    });

    it('duyệt và từ chối cùng lúc: chỉ một lệnh có hiệu lực', async () => {
      const g = await make('PRIVATE');
      for (let i = 0; i < 5; i++) {
        await join(g);
        const codes = (
          await Promise.all([approve(g, 'leader', 'outsider'), remove(g, 'deputy', 'outsider', 'REQUESTED')])
        ).map((r) => r.status);
        expect(codes.sort()).toEqual([200, 409]);
        await ctx.prisma.socialGroupMember.deleteMany({ where: { groupId: g, userId: ids.outsider } });
      }
    });
  });

  describe('phân quyền', () => {
    it('chỉ trưởng nhóm phong và bỏ phó nhóm; người được phong, bị thôi đều nhận thông báo', async () => {
      const g = await make();
      expect((await setRole(g, 'deputy', 'member', 'DEPUTY')).status).toBe(403);
      expect((await setRole(g, 'leader', 'member', 'DEPUTY')).status).toBe(200);
      expect(await row(g, 'member')).toMatchObject({ role: 'DEPUTY' });
      expect(await notes('member')).toEqual([{ type: 'group.role', url: `/groups/${g}` }]);
      expect((await setRole(g, 'leader', 'member', 'MEMBER')).status).toBe(200);
      expect((await setRole(g, 'leader', 'member', 'MEMBER')).status).toBe(200);
      const rows = await ctx.prisma.notification.findMany({
        where: { userId: ids.member },
        orderBy: { createdAt: 'asc' },
      });
      expect(rows.map((n) => [n.type, (n.payload as { title: string }).title])).toEqual([
        ['group.role', 'Bạn được phong phó nhóm của Nhóm Thử'],
        ['group.role', 'Bạn không còn là phó nhóm của Nhóm Thử'],
      ]);
      expect(await notes('leader')).toEqual([]);
    });

    it('không phong trưởng nhóm bằng đường này, không tự hạ mình, không phong người ngoài', async () => {
      const g = await make();
      expect((await setRole(g, 'leader', 'member', 'LEADER')).status).toBe(422);
      expect((await setRole(g, 'leader', 'leader', 'MEMBER')).status).toBe(409);
      expect((await setRole(g, 'leader', 'outsider', 'DEPUTY')).status).toBe(409);
    });

    it('chuyển quyền: người mới thành trưởng, người cũ thành phó và rời được', async () => {
      const g = await make();
      expect((await transfer(g, 'deputy', 'member')).status).toBe(403);
      expect((await transfer(g, 'leader', 'outsider')).status).toBe(409);
      expect((await transfer(g, 'leader', 'leader')).status).toBe(409);
      expect((await transfer(g, 'leader', 'member')).status).toBe(200);
      expect(await row(g, 'member')).toMatchObject({ role: 'LEADER' });
      expect(await row(g, 'leader')).toMatchObject({ role: 'DEPUTY' });
      expect(await notes('member')).toEqual([{ type: 'group.role', url: `/groups/${g}` }]);
      // Người trao quyền tự tay làm việc đó nên không báo lại cho họ.
      expect(await notes('leader')).toEqual([]);
      expect((await leave(g, 'leader')).status).toBe(200);
    });

    it('hai lệnh chuyển quyền cùng lúc: luôn đúng một trưởng nhóm', async () => {
      const g = await make();
      const codes = (await Promise.all([transfer(g, 'leader', 'member'), transfer(g, 'leader', 'deputy')])).map(
        (r) => r.status,
      );
      expect(codes.sort()).toEqual([200, 403]);
      expect(await ctx.prisma.socialGroupMember.count({ where: { groupId: g, role: 'LEADER' } })).toBe(1);
    });

    it('chuyển quyền đúng lúc người nhận đang rời: nhóm vẫn có đúng một trưởng nhóm', async () => {
      const g = await make();
      await Promise.all([transfer(g, 'leader', 'member'), leave(g, 'member')]);
      expect(
        await ctx.prisma.socialGroupMember.count({ where: { groupId: g, role: 'LEADER', status: 'ACTIVE' } }),
      ).toBe(1);
    });
  });

  describe('danh sách thành viên', () => {
    const list = (g: string, who: Who, query = '') => as[who].get(`/api/groups/${g}/members${query}`);

    it('trưởng nhóm đứng đầu, rồi phó nhóm, rồi thành viên; phân trang đủ', async () => {
      const g = await make();
      const first = (await list(g, 'member', '?limit=2')).body;
      const second = (await list(g, 'member', `?limit=2&cursor=${first.nextCursor}`)).body;
      expect([...first.items, ...second.items].map((m: { role: string }) => m.role)).toEqual([
        'LEADER',
        'DEPUTY',
        'MEMBER',
      ]);
      expect(second.nextCursor).toBeNull();
      expect(first.items[0]).toMatchObject({
        user: { id: ids.leader, name: 'Bạn leader', avatarUrl: null },
        status: 'ACTIVE',
      });
    });

    it('người ngoài: xem được ở nhóm công khai, không ở nhóm riêng tư, 404 ở nhóm ẩn', async () => {
      expect((await list(await make('PUBLIC'), 'outsider')).status).toBe(200);
      expect((await list(await make('PRIVATE'), 'outsider')).status).toBe(403);
      expect((await list(await make('SECRET'), 'outsider')).status).toBe(404);
    });

    it('yêu cầu, lời mời, danh sách cấm: chỉ trưởng và phó nhóm xem được', async () => {
      const g = await make();
      await setStatus(g, 'outsider', 'BANNED');
      expect((await list(g, 'member', '?status=BANNED')).status).toBe(403);
      expect((await list(g, 'deputy', '?status=BANNED')).body.items).toHaveLength(1);
      expect((await list(g, 'deputy', '?status=REQUESTED')).body.items).toHaveLength(0);
      expect((await list(g, 'deputy', '?status=LA')).status).toBe(422);
      expect((await list(g, 'deputy')).body.items).toHaveLength(3);
    });
  });
});
