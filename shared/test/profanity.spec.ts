import { findProfanity } from '../src/profanity';

describe('findProfanity', () => {
  it.each([
    'đm thằng lớp trưởng ngu như chó',
    'địt mẹ cả lớp',
    'ngu vãi l*n, cút hết đi',
    'DCM bài khó vãi',
    'dit me may',
    'Đồ óc chó',
    'vcl luôn',
    'đéo hiểu gì',
  ])('bắt được: %s', (text) => {
    expect(findProfanity(text)).not.toBeNull();
  });

  it.each([
    'Gửi mình tài liệu qua DM nhé',
    'Các bạn ôn chương 2 môn Vật lý (VL) nhé',
    'Lon nước ngọt giá 10k',
    'Đeo khẩu trang khi vào lớp',
    'Thầy dạy hay lắm, lớp mình học vui',
    'Con chó nhà mình rất ngoan',
    'Đít-xcốt tối nay ở hội trường',
    '',
  ])('không bắt nhầm: %s', (text) => {
    expect(findProfanity(text)).toBeNull();
  });

  it('trả về đúng từ vi phạm như người dùng đã gõ', () => {
    expect(findProfanity('Bài này đéo hiểu')).toBe('đéo');
  });
});
