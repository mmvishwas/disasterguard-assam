const cp = require('child_process');
const fs = require('fs');

const envContent = fs.readFileSync('.env', 'utf-8');
const staged = cp.execSync('git diff --cached --name-only').toString().split('\n').map(s => s.trim()).filter(Boolean);

console.log('Total staged files:', staged.length);

const sensitiveKeys = [
  'DATABASE_URL',
  'SUPABASE_DB_PASSWORD',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'SMTP_PASS',
  'SMTP_USER',
  'EMAIL_TEST_RECIPIENT',
  'SMS_GATEWAY_PASSWORD',
  'SMS_TEST_RECIPIENT',
  'FIREBASE_SERVICE_ACCOUNT_KEY',
  'FIREBASE_SERVICE_ACCOUNT_PATH',
  'GEMINI_API_KEY'
];

const secretTokens = [];
for (const line of envContent.split('\n')) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx > 0) {
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (sensitiveKeys.includes(key) && val.length >= 6) {
      secretTokens.push({ key, val });
    }
  }
}

console.log('Auditing against', secretTokens.length, 'sensitive tokens from .env...');

let violations = 0;
for (const f of staged) {
  if (['.env.example', '.env.production.example', 'package-lock.json', 'bun.lock', 'scripts/verify_staged_secrets.cjs'].includes(f)) continue;
  if (!fs.existsSync(f)) continue;
  const stat = fs.statSync(f);
  if (stat.size > 2 * 1024 * 1024) continue;
  const content = fs.readFileSync(f, 'utf-8');

  for (const s of secretTokens) {
    if (content.includes(s.val)) {
      console.error(`VIOLATION: File ${f} contains value of ${s.key}`);
      violations++;
    }
  }

  // Generic secret patterns
  if (content.includes('BEGIN PRIVATE KEY') || content.includes('BEGIN RSA PRIVATE KEY')) {
    console.error(`VIOLATION: File ${f} contains RSA/Private Key header!`);
    violations++;
  }
  if (content.includes('"type": "service_account"') && content.includes('"private_key"')) {
    console.error(`VIOLATION: File ${f} contains GCP/Firebase Service Account JSON!`);
    violations++;
  }
}

if (violations > 0) {
  console.error(`FAILED: ${violations} secret violations found!`);
  process.exit(1);
} else {
  console.log('SUCCESS: Final audit clean. 0 secrets or sensitive tokens detected across all staged files.');
}
