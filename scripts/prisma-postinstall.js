const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const schemaPath = path.resolve(__dirname, '..', 'prisma', 'schema.prisma');
if (!fs.existsSync(schemaPath)) {
  process.exit(0);
}

try {
  const env = { ...process.env };
  if (!env.DATABASE_URL) {
    env.DATABASE_URL = 'postgresql://placeholder:placeholder@localhost:5432/dakshayini';
  }
  const prismaEntry = require.resolve('prisma/build/index.js', { paths: [path.resolve(__dirname, '..')] });
  execFileSync(process.execPath, [prismaEntry, 'generate'], {
    cwd: path.resolve(__dirname, '..'),
    env,
    stdio: 'inherit'
  });
} catch (err) {
  console.warn('Skipping prisma generate during postinstall:', err.message);
}
