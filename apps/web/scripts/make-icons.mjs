// Sinh biểu tượng PWA: chữ "UC" trắng trên nền #262262 (vẽ bằng đường nét, không cần font).
// Chạy: npm run icons -w apps/web  (kết quả nằm trong public/icons, đã commit sẵn).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
const BRAND = '#262262';

// Hệ tọa độ 512x512. Hai chữ cái có tâm hình học ở (141.8, 97.5) trước khi co dãn.
const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${BRAND}"/>
  <g transform="translate(256 256) scale(${scale}) translate(-141.8 -97.5)" fill="none" stroke="#fff" stroke-width="34" stroke-linejoin="miter">
    <path d="M0 0 V140 A55 55 0 0 0 110 140 V0"/>
    <path d="M283.6 34.8 A70 97.5 0 1 0 283.6 160.2" stroke-linecap="butt"/>
  </g>
</svg>`;

const targets = [
  { file: 'icon-192.png', size: 192, scale: 1 },
  { file: 'icon-512.png', size: 512, scale: 1 },
  // Maskable: nội dung nằm gọn trong vòng tròn an toàn (bán kính 40% cạnh), nền tràn viền.
  { file: 'icon-maskable-192.png', size: 192, scale: 0.8 },
  { file: 'icon-maskable-512.png', size: 512, scale: 0.8 },
  { file: 'apple-touch-icon.png', size: 180, scale: 0.9 },
];

mkdirSync(OUT, { recursive: true });
for (const t of targets) {
  await sharp(Buffer.from(svg(t.scale))).resize(t.size, t.size).png().toFile(resolve(OUT, t.file));
  console.log('Đã tạo', t.file);
}
writeFileSync(resolve(OUT, 'icon.svg'), svg(1));
