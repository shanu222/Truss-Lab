'use strict';
// Central config from environment variables. See .env.example for documentation.
const env = process.env;
const prod = env.NODE_ENV === 'production';
const origins = (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
const config = {
  prod,
  port: parseInt(env.PORT || '8080', 10),
  databaseUrl: env.DATABASE_URL || '',
  databaseSsl: (env.DATABASE_SSL || 'auto').toLowerCase(),
  allowedOrigins: origins,
  tokenPepper: env.TOKEN_PEPPER || '',
  trustProxy: env.TRUST_PROXY !== 'false'
};
const problems = [];
if (!config.databaseUrl) problems.push('DATABASE_URL is required');
if (prod && config.tokenPepper.length < 32) problems.push('TOKEN_PEPPER must be at least 32 characters in production');
if (prod && !origins.length) problems.push('ALLOWED_ORIGINS must list your frontend URL(s) in production');
config.problems = problems;
module.exports = config;
