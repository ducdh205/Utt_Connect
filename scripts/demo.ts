// Chuẩn bị bản demo: bật hạ tầng, migrate, seed. (Các việc sau bổ sung build và chạy.)
import { execSync } from 'node:child_process';

const run = (cmd: string) => execSync(cmd, { stdio: 'inherit' });

run('docker compose up -d');
run('npm run prisma:generate -w apps/api');
run('npx prisma migrate deploy --config apps/api/prisma.config.ts');
run('npm run seed -w apps/api');
console.log('Hạ tầng và dữ liệu mẫu đã sẵn sàng. Chạy `npm run dev`, mở http://localhost:8080');
