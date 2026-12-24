import { expect, test } from '@playwright/test';
import { createSim, isResting, step } from '../frontend/lib/block-sim';
import { classLook } from '../frontend/lib/class-look';
import { dayParts, dueLabel, isDueSoon, nearestDeadline } from '../frontend/lib/due';
import type { DeadlineDto } from '@utt/shared';

for (const [width, height, radius] of [
  [320, 360, 42],
  [375, 420, 50],
  [667, 400, 45],
  [1280, 420, 88],
  [1920, 520, 88],
]) {
  test(`chín khối rơi trong khung ${width}×${height}: nằm gọn, không đè nhau rồi đứng yên`, () => {
    const sim = createSim(width, height, radius, 9);
    for (const b of sim.blocks) expect(b.y + b.r, 'bắt đầu từ phía trên khung').toBeLessThanOrEqual(0);
    for (let i = 0; i < 1400; i++) step(sim, 1 / 120);
    for (const [i, a] of sim.blocks.entries()) {
      expect(a.x - a.r).toBeGreaterThanOrEqual(0);
      expect(a.x + a.r).toBeLessThanOrEqual(width);
      expect(a.y - a.r).toBeGreaterThanOrEqual(0);
      expect(a.y + a.r).toBeLessThanOrEqual(height);
      for (const b of sim.blocks.slice(i + 1)) {
        expect(a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(2);
      }
    }
    const before = sim.blocks.map((b) => ({ ...b }));
    for (let i = 0; i < 60; i++) step(sim, 1 / 120);
    expect(isResting(sim, before)).toBe(true);
  });
}

test('hai khối trùng tâm vẫn tách được ra', () => {
  const sim = createSim(400, 400, 50, 2);
  for (const b of sim.blocks) Object.assign(b, { x: 200, y: 300, vx: 0, vy: 0 });
  for (let i = 0; i < 600; i++) step(sim, 1 / 120);
  const [a, b] = sim.blocks;
  expect(a.r + b.r - Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(2);
});

const HOUR = 3_600_000;

test('hạn dưới 72 giờ là gần; đã qua thì không', () => {
  const now = Date.parse('2026-12-24T05:00:00Z');
  const at = (ms: number) => new Date(now + ms).toISOString();
  expect(isDueSoon(at(72 * HOUR - 60_000), now)).toBe(true);
  expect(isDueSoon(at(72 * HOUR), now)).toBe(false);
  expect(isDueSoon(at(-60_000), now)).toBe(false);
  expect(dueLabel(at(-60_000), now)).toBe('Đã qua');
});

test('nhãn hạn tính theo ngày Việt Nam', () => {
  const now = Date.parse('2026-12-24T22:00:00+07:00');
  expect(dueLabel('2026-12-24T23:30:00+07:00', now)).toBe('Hôm nay');
  expect(dueLabel('2026-12-25T00:30:00+07:00', now)).toBe('Ngày mai');
  expect(dueLabel('2026-12-27T00:30:00+07:00', now)).toBe('Còn 3 ngày');
  expect(dayParts('2026-12-24T18:00:00Z')).toEqual({ weekday: 'T6', day: 25 });
  expect(dayParts('2026-12-27T01:00:00+07:00')).toEqual({ weekday: 'CN', day: 27 });
});

test('hạn gần nhất: bỏ hạn đã qua, chọn được theo lớp', () => {
  const now = Date.parse('2026-12-24T05:00:00Z');
  const item = (sectionId: string, hours: number) =>
    ({ id: `${sectionId}${hours}`, sectionId, dueAt: new Date(now + hours * HOUR).toISOString() }) as DeadlineDto;
  expect(nearestDeadline([], undefined, now)).toBeNull();
  expect(nearestDeadline([item('a', -2), item('b', -1)], undefined, now)).toBeNull();
  const items = [item('a', -1), item('a', 5), item('b', 9), item('a', 20)];
  expect(nearestDeadline(items, undefined, now)?.id).toBe('a5');
  expect(nearestDeadline(items, 'b', now)?.id).toBe('b9');
});

test('màu và hình của lớp: mã nào cũng luôn ra cùng một kiểu, 60 lớp thì đủ ba màu và ba hình', () => {
  const looks = Array.from({ length: 60 }, (_, i) => classLook(`INT${1300 + (i % 20)}`, `0${1 + Math.floor(i / 20)}`));
  expect(classLook('INT1313', '02')).toEqual(classLook('INT1313', '02'));
  expect(new Set(looks.map((l) => l.cover))).toEqual(new Set([1, 2, 3]));
  expect(new Set(looks.map((l) => l.shape))).toEqual(new Set(['rang', 'hoa', 'vuong']));
});
