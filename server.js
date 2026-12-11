require('dotenv').config();

const { getConfig } = require('./src/config');
const { storeManager } = require('./src/db/store');
const { createApp } = require('./src/app');

async function start() {
  const cfg = getConfig();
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
