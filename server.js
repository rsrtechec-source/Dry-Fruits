require('dotenv').config();

const { execFileSync } = require('child_process');
const { getConfig } = require('./src/config');
const { storeManager } = require('./src/db/store');
const { createApp } = require('./src/app');

function runStartupMigrationsIfNeeded(cfg) {
  if (!cfg.usePostgres || process.env.SKIP_AUTO_MIGRATE === 'true') return;
  const prismaEntry = require.resolve('prisma/build/index.js', { paths: [__dirname] });
  console.log('Running PostgreSQL migrations (prisma migrate deploy)...');
  execFileSync(process.execPath, [prismaEntry, 'migrate', 'deploy'], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit'
  });
}

async function start() {
  const cfg = getConfig();
  runStartupMigrationsIfNeeded(cfg);
  await storeManager.initialise();
  const app = createApp();
  const server = app.listen(cfg.port, () => {
    console.log(`Dakshayini Dry Fruits running at http://localhost:${cfg.port}`);
  });
  return server;
}

if (require.main === module) {
  start().catch(error => {
    console.error('Startup failed:', error);
    process.exit(1);
  });
}

module.exports = { start, createApp, storeManager };
