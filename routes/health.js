const express = require('express');
const fs = require('fs');
const router = express.Router();

const { state } = require('../src/app-state');
const config = require('../src/config');

router.get('/health', (req, res) => {
  if (state.isShuttingDown) return res.status(503).json({ status: 'shutting_down' });
  res.status(200).json({
    status: 'ok',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    version: require('../package.json').version,
  });
});

router.get('/ready', (req, res) => {
  const checks = {
    database: false,
    env: false,
    disk: true,
  };

  try {
    const db = require('../src/database');
    db.prepare('SELECT 1').get();
    checks.database = true;
  } catch {
    checks.database = false;
  }

  const required = ['MP_ACCESS_TOKEN', 'MP_PUBLIC_KEY', 'MP_WEBHOOK_SECRET', 'DATABASE_PATH'];
  checks.env = required.every(v => !!process.env[v]);

  try {
    checks.disk = fs.existsSync(config.filesDir);
  } catch {
    checks.disk = false;
  }

  const isReady = Object.values(checks).every(Boolean);
  res.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'not_ready',
    checks,
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;