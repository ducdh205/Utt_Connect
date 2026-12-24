import {
  COMMUNITY_KINDS,
  COMMUNITY_RULES,
  communityReportType,
  fieldLabel,
  isRequired,
  type CommunityField,
} from '../src/dto/community';

describe('quy tắc ô nhập từng mục Cộng đồng', () => {
  it('giá phòng trọ chỉ bắt buộc với bên cho thuê', () => {
    expect(isRequired(COMMUNITY_RULES.ROOM.price, 'OFFER')).toBe(true);
    expect(isRequired(COMMUNITY_RULES.ROOM.price, 'SEEK')).toBe(false);
  });

  it('khu vực luôn bắt buộc, lương thì không, mục không có ô thì không đòi', () => {
    expect(isRequired(COMMUNITY_RULES.ROOM.place, 'SEEK')).toBe(true);
    expect(isRequired(COMMUNITY_RULES.JOB.price, 'OFFER')).toBe(false);
    expect(isRequired(COMMUNITY_RULES.STUDY_BUDDY.price, null)).toBe(false);
  });

  it('Bạn học không có bên đăng, mọi mục khác có đủ hai nhãn', () => {
    expect(COMMUNITY_RULES.STUDY_BUDDY.sides).toBeNull();
    for (const kind of COMMUNITY_KINDS.filter((k) => k !== 'STUDY_BUDDY')) {
      expect(COMMUNITY_RULES[kind].sides).toEqual({
        OFFER: expect.stringMatching(/\S/),
        SEEK: expect.stringMatching(/\S/),
      });
    }
  });

  it.each([
    ['price', 'ROOM', 'OFFER', 'Giá mỗi tháng'],
    ['price', 'ROOM', 'SEEK', 'Giá tối đa mỗi tháng'],
    ['price', 'ROOM', null, 'Giá mỗi tháng'],
    ['price', 'ROOMMATE', 'OFFER', 'Giá mỗi người mỗi tháng'],
    ['price', 'ROOMMATE', 'SEEK', 'Giá tối đa mỗi người mỗi tháng'],
    ['price', 'JOB', 'SEEK', 'Lương'],
    ['place', 'LOST_FOUND', 'SEEK', 'Nơi mất'],
    ['date', 'LOST_FOUND', 'OFFER', 'Ngày nhặt được'],
    ['date', 'LOST_FOUND', 'SEEK', 'Ngày mất'],
  ] as const)('nhãn ô %s của %s, bên %s: %s', (field, kind, side, label) => {
    expect(fieldLabel(COMMUNITY_RULES[kind][field] as CommunityField, side)).toBe(label);
  });

  it('mỗi mục thuộc đúng một loại báo cáo', () => {
    expect(COMMUNITY_KINDS.map(communityReportType)).toEqual([
      'STUDY_POST',
      'STUDY_POST',
      'CLASSIFIED',
      'CLASSIFIED',
      'CLASSIFIED',
      'CLASSIFIED',
    ]);
  });
});
