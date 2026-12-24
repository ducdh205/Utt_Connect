import { expect, test } from '@playwright/test';
import { createSim, isResting, step } from '../frontend/lib/block-sim';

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
