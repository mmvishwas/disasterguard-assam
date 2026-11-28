import 'dotenv/config';
import pg from 'pg';

async function inspectDb() {
  const connStr = process.env.DATABASE_URL;
  if (!connStr) {
    console.error('No DATABASE_URL set');
    process.exit(1);
  }

  const pool = new pg.Pool({
    connectionString: connStr,
    ssl: { rejectUnauthorized: false }
  });

  try {
    const client = await pool.connect();
    
    // Check tables
    const tablesRes = await client.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      ORDER BY table_name;
    `);
    console.log('--- PUBLIC TABLES IN DATABASE ---');
    console.log(tablesRes.rows.map(r => r.table_name));

    // For any existing tables, check row counts
    console.log('\n--- ROW COUNTS ---');
    for (const row of tablesRes.rows) {
      try {
        const countRes = await client.query(`SELECT count(*) as count FROM public."${row.table_name}"`);
        console.log(`  ${row.table_name}: ${countRes.rows[0].count} rows`);
      } catch (e: any) {
        console.log(`  ${row.table_name}: Error reading count (${e.message})`);
      }
    }

    client.release();
    await pool.end();
  } catch (err: any) {
    console.error('Error inspecting DB:', err.message);
  }
}

inspectDb();
