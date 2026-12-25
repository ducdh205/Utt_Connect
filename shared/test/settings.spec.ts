import { categoryOf, NOTIFY_CATEGORIES, NOTIFY_RULES } from '../src/dto/settings';

describe('mức thông báo theo loại', () => {
  it.each([
    ['announcement.new', 'CLASS'],
    ['section.archived', 'CLASS'],
    ['deadline.due', 'DEADLINE'],
    ['post.commented', 'COMMENT'],
    ['post.reacted', 'REACTION'],
    ['question.answered', 'QA'],
    ['answer.accepted', 'QA'],
    ['course.review_invite', 'QA'],
    ['group.invited', 'GROUP'],
    ['message.new', 'MESSAGE'],
    ['group.role', null],
    ['user.restricted', null],
    ['loai.moi', null],
    ['', null],
    ['section', null],
    ['x.section.archived', null],
    ['post.commented.x', null],
  ])('%s → %s', (type, category) => expect(categoryOf(type)).toBe(category));

  it('việc của lớp và hạn nộp không tắt hẳn được, tin nhắn riêng không có mức chỉ hiện trong ứng dụng', () => {
    const levels = Object.fromEntries(NOTIFY_CATEGORIES.map((c) => [c, NOTIFY_RULES[c].levels]));
    expect(levels).toEqual({
      CLASS: ['PUSH', 'APP'],
      DEADLINE: ['PUSH', 'APP'],
      COMMENT: ['PUSH', 'APP', 'OFF'],
      REACTION: ['PUSH', 'APP', 'OFF'],
      QA: ['PUSH', 'APP', 'OFF'],
      GROUP: ['PUSH', 'APP', 'OFF'],
      MESSAGE: ['PUSH', 'OFF'],
    });
  });
});
