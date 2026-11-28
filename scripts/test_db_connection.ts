import 'dotenv/config';
import pg from 'pg';

async function testConnection() {
  const connStr = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.SUPABASE_DB_URL;
  if (!connStr) {
    console.error('ERROR: No DATABASE_URL found in environment.');
    process.exit(1);
  }

  // Parse connection string to display masked info
  try {
    const url = new URL(connStr);
    const maskedUser = url.username ? url.username.substring(0, 3) + '***' : '(none)';
    console.log(`Parsed Connection Details:`);
    console.log(`  Protocol: ${url.protocol}`);
    console.log(`  Host: ${url.hostname}`);
    console.log(`  Port: ${url.port || '5432'}`);
    console.log(`  Database: ${url.pathname.replace('/', '')}`);
    console.log(`  User: ${maskedUser}`);
    console.log(`  Password: [REDACTED]`);
    console.log(`  Search params: ${url.search}`);

    const isRemote =
      url.hostname.includes('supabase.co') ||
      url.hostname.includes('pooler.supabase.com') ||
      url.hostname.includes('neon.tech') ||
      process.env.PGSSLMODE === 'require';

    const pool = new pg.Pool({
      connectionString: connStr,
      connectionTimeoutMillis: 10000,
      ssl: isRemote ? { rejectUnauthorized: false } : undefined,
    });

    const client = await pool.connect();
    console.log('Connected to PostgreSQL successfully!');
    const res = await client.query('SELECT 1 as connected, version(), current_database(), current_user;');
    console.log('Query result:', res.rows[0]);
    client.release();
    await pool.end();
    console.log('Connection test completed successfully.');
  } catch (err: any) {
    console.error('Connection failed:', err.message);
    if (err.code) console.error('Error code:', err.code);
    process.exit(1);
  }
}

testConnection();
