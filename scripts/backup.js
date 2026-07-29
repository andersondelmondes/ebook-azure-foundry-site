require('dotenv').config();
const config = require('../src/config');
const db = require('../src/database');
const { logger } = require('../src/logger');
const fs = require('fs');
const { exec } = require('child_process');
const { promisify } = require('util');
const execAsync = promisify(exec);

async function backup() {
  const today = new Date().toISOString().slice(0, 10);
  const backupPath = `${config.logsDir}/backup-${today}.db`;

  try {
    await execAsync(`sqlite3 ${config.dbPath} ".backup '${backupPath}'"`);
    const stat = fs.statSync(backupPath);
    logger.info('backup.local_complete', { file: backupPath, bytes: stat.size });
    console.log('Backup local criado em:', backupPath, '(', stat.size, 'bytes )');

    if (process.env.RAILWAY_BUCKET_NAME && process.env.RAILWAY_BUCKET_ACCESS_KEY) {
      logger.warn('backup.s3_skipped', { reason: 'S3 upload ainda nao implementado (placeholder)' });
    } else {
      logger.info('backup.s3_skipped', { reason: 'Railway Bucket env vars ausentes' });
    }

    const cleanup = fs
      .readdirSync(config.logsDir)
      .filter(f => f.startsWith('backup-'))
      .map(f => ({ f, t: fs.statSync(`${config.logsDir}/${f}`).mtimeMs }))
      .sort((a, b) => b.t - a.t);
    cleanup.slice(30).forEach(o => {
      fs.unlinkSync(`${config.logsDir}/${o.f}`);
      logger.info('backup.deleted_local', { file: o.f });
    });
  } catch (err) {
    logger.error('backup.failed', { error: err.message, stack: err.stack });
    process.exit(1);
  }
}

backup();