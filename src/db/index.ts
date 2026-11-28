import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { PoolConfig } from 'pg';
import fs from 'fs';
import path from 'path';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const connectionString =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.SUPABASE_DB_URL;

    let poolConfig: PoolConfig;

    if (connectionString) {
      const isRemote =
        connectionString.includes('supabase.co') ||
        connectionString.includes('pooler.supabase.com') ||
        connectionString.includes('neon.tech') ||
        connectionString.includes('render.com') ||
        process.env.PGSSLMODE === 'require' ||
        process.env.NODE_ENV === 'production';

      let caCert: string | undefined;
      const caPath = path.resolve(process.cwd(), 'supabase', 'supabase-ca.pem');
      if (fs.existsSync(caPath)) {
        try {
          caCert = fs.readFileSync(caPath, 'utf8');
        } catch {
          // fallback if unreadable
        }
      }

      poolConfig = {
        connectionString,
        max: 10,
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 30000,
        keepAlive: true,
        ssl: isRemote
          ? {
              ca: caCert,
              rejectUnauthorized: true, // Strict TLS certificate verification
            }
          : undefined,
      };
    } else {
      poolConfig = {
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        max: 10,
        connectionTimeoutMillis: 15000,
      };
    }

    global._postgresPool = new Pool(poolConfig);

    global._postgresPool.on('error', (err) => {
      console.warn('PostgreSQL idle client event:', err.message);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });
