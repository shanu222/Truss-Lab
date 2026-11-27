'use strict';
const { Pool } = require('pg');
const config = require('./config');

function sslOption() {
  const mode = config.databaseSsl;
  if (mode === 'disable' || mode === 'false') return false;
  if (mode === 'require' || mode === 'true') return { rejectUnauthorized: false };
  // auto: Railway's private network (*.railway.internal) and localhost don't use TLS; public proxies do.
  try {
    const host = new URL(config.databaseUrl).hostname;
    if (host.endsWith('.railway.internal') || host === 'localhost' || host === '127.0.0.1') return false;
    return { rejectUnauthorized: false };
  } catch (e) { return false; }
}

const pool = new Pool({ connectionString: config.databaseUrl, ssl: sslOption(), max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 8000 });
pool.on('error', (err) => console.error('[db] idle client error:', err.message));

module.exports = { pool, query: (text, params) => pool.query(text, params) };
