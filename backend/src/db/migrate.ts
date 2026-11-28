import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db, pool } from './client';

(async () => {
  await migrate(db, { migrationsFolder: 'drizzle' });
  console.log('✓ Migrations applied');
  await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
