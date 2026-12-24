/** Mô phỏng các khối tròn rơi trong một khung hai chiều. Chỉ tính số, không đụng tới trang. */

/** Tâm (x, y), bán kính, vận tốc, góc nghiêng và vận tốc quay. Đơn vị px, giây, radian. */
export interface Block {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  a: number;
  w: number;
}

export interface Sim {
  width: number;
  height: number;
  blocks: Block[];
}

const GRAVITY = 2300;
/** Chừa mép để viền tiêu điểm không bị cắt. */
const PAD = 5;

/** Các khối xếp hàng phía trên khung, chờ rơi. Chỗ bắt đầu cố định theo số thứ tự nên lần nào cũng rơi như nhau. */
export function createSim(width: number, height: number, radius: number, count: number): Sim {
  const cols = Math.min(5, Math.floor(width / (2 * radius)));
  const blocks = Array.from({ length: count }, (_, i) => ({
    x: (width * ((i % cols) + 0.5)) / cols + (((i * 37) % 30) - 15),
    y: -radius * (1 + i * 1.35),
    r: radius,
    vx: ((i * 53) % 160) - 80,
    vy: 0,
    a: i % 2 ? 0.9 : -0.9,
    w: 0,
  }));
  return { width, height, blocks };
}

export function step({ width, height, blocks }: Sim, dt: number): void {
  for (const b of blocks) {
    b.vy += GRAVITY * dt;
    // Như con lật đật: nghiêng rồi tự về thẳng để chữ đọc được.
    b.w += (-46 * Math.sin(b.a) - 3.2 * b.w) * dt;
    b.vx *= 0.9985;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.a += b.w * dt;
  }
  for (let round = 0; round < 8; round++) {
    for (const [i, b] of blocks.entries()) {
      for (let j = i + 1; j < blocks.length; j++) collide(b, blocks[j], round === 0);
      if (b.y > height - b.r - PAD) {
        b.y = height - b.r - PAD;
        if (b.vy > 0) b.vy = b.vy > 140 ? b.vy * -0.34 : 0;
        if (round === 0) {
          b.vx *= 0.985;
          b.w += (b.vx / b.r - b.w) * 0.05;
        }
      }
      if (b.x < b.r + PAD) {
        b.x = b.r + PAD;
        b.vx = Math.abs(b.vx) * 0.4;
      }
      if (b.x > width - b.r - PAD) {
        b.x = width - b.r - PAD;
        b.vx = Math.abs(b.vx) * -0.4;
      }
    }
  }
}

/** Đẩy hai khối đang chồng ra khỏi nhau và đổi vận tốc theo hướng chạm; `spin`: tính cả ma sát làm quay. */
function collide(p: Block, q: Block, spin: boolean) {
  const dx = q.x - p.x;
  // Hai tâm trùng khít thì vẫn phải có một hướng để đẩy ra.
  const dy = q.y - p.y || 0.01;
  const d = Math.hypot(dx, dy);
  const overlap = p.r + q.r - d;
  if (overlap <= 0) return;
  const nx = dx / d;
  const ny = dy / d;
  p.x -= (nx * overlap) / 2;
  p.y -= (ny * overlap) / 2;
  q.x += (nx * overlap) / 2;
  q.y += (ny * overlap) / 2;
  const closing = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
  if (closing >= 0) return;
  const push = (-(1 + (closing < -120 ? 0.32 : 0)) * closing) / 2;
  p.vx -= push * nx;
  p.vy -= push * ny;
  q.vx += push * nx;
  q.vy += push * ny;
  if (!spin) return;
  const slide = (q.vy - p.vy) * nx - (q.vx - p.vx) * ny;
  p.w += slide * 0.0016;
  q.w += slide * 0.0016;
  p.vx -= ny * slide * 0.03;
  q.vx += ny * slide * 0.03;
}

/** So với vị trí nửa giây trước, mọi khối gần như không dời và không đang bay: coi là đã nằm yên. */
export function isResting(sim: Sim, previous: Block[]): boolean {
  return sim.blocks.every((b, i) => {
    const p = previous[i];
    return (
      p &&
      Math.hypot(b.vx, b.vy) < 100 &&
      Math.hypot(b.x - p.x, b.y - p.y) < 1.6 &&
      Math.abs(b.a - p.a) * b.r < 1.6
    );
  });
}
