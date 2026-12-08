import { config } from 'dotenv';
import { resolve } from 'node:path';
import { createPrisma } from '../src/common/prisma.service';
import { runSeed } from './seed';

config({ path: resolve(__dirname, '../../../.env'), quiet: true });

async function main() {
  const prisma = createPrisma(process.env.DATABASE_URL!);
  try {
    await runSeed(prisma);
    console.log('Seed xong.');
  } finally {
    await prisma.$disconnect();
  }
}

void main();
