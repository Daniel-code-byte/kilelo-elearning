import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import { config } from '../common/config';

export const pool = new Pool({ connectionString: config.databaseUrl, max: 20 });
export const db = drizzle(pool, { schema });
export type DB = typeof db;
export { schema };
