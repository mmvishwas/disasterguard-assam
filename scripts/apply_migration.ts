import { db, createPool } from '../src/db/index.ts';
import fs from 'fs';
import path from 'path';

async function applyMigration() {
  console.log('--- Applying Reconciled Database Migration ---');
  const pool = createPool();
  const client = await pool.connect();

  const migrationPath = path.resolve(process.cwd(), 'supabase', 'migrations', '0002_reconciled_disasterguard_schema_and_rls.sql');
  const migrationSql = fs.readFileSync(migrationPath, 'utf8');

  try {
    console.log('Executing migration SQL script...');
    await client.query(migrationSql);
    console.log('Migration executed successfully!');

    // Verify all tables created
    const tablesRes = await client.query(`
      SELECT table_name, table_type 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);
    console.log('\n--- VERIFIED PUBLIC TABLES & VIEWS ---');
    for (const row of tablesRes.rows) {
      console.log(`  [${row.table_type}] ${row.table_name}`);
    }

    // Verify RLS status on all tables
    const rlsRes = await client.query(`
      SELECT tablename, rowsecurity 
      FROM pg_tables 
      WHERE schemaname = 'public' 
      ORDER BY tablename;
    `);
    console.log('\n--- VERIFIED ROW LEVEL SECURITY (RLS) STATUS ---');
    for (const row of rlsRes.rows) {
      console.log(`  ${row.tablename}: RLS = ${row.rowsecurity ? 'ENABLED' : 'DISABLED'}`);
    }

    // Verify indexes
    const idxRes = await client.query(`
      SELECT indexname, tablename 
      FROM pg_indexes 
      WHERE schemaname = 'public' 
      ORDER BY tablename, indexname;
    `);
    console.log(`\n--- VERIFIED INDEXES (${idxRes.rows.length} total) ---`);
    for (const row of idxRes.rows) {
      console.log(`  ${row.tablename} -> ${row.indexname}`);
    }

  } catch (err: any) {
    console.error('Migration failed:', err.message);
    process.exit(1);
  } finally {
    client.release();
  }
}

applyMigration().then(() => {
  console.log('\nMigration verification complete.');
  process.exit(0);
}).catch((err) => {
  console.error('Fatal migration error:', err);
  process.exit(1);
});
