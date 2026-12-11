import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

/**
 * Seeds data the application cannot run without. It must stay safe to run
 * more than once. Locations, roles and the owner account are added in M1.
 */
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

try {
  await prisma.setting.upsert({
    where: { key: 'company.currency' },
    create: { key: 'company.currency', value: 'BDT' },
    update: {},
  });
  process.stdout.write('Seed complete.\n');
} finally {
  await prisma.$disconnect();
}
