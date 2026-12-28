const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Minimal zero-dependency .env loader so the project runs cleanly out of the box
 * without leaking secrets to the frontend.
 */
function loadDotEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

function resolveSessionSecret() {
  const configured = String(process.env.SESSION_SECRET || '').trim();
  if (configured && configured !== 'pixel-wilderness-dev-secret-change-me') {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET environment variable must be set to a strong random value in production.');
  }
  return crypto.randomBytes(32).toString('hex');
}

const env = {
  PORT: Number(process.env.PORT) || 3000,
  HOST: process.env.HOST || '0.0.0.0',
  SESSION_SECRET: resolveSessionSecret(),
  DB_PATH: path.resolve(process.cwd(), process.env.DB_PATH || './data/pixel_wilderness.db'),
  TICK_RATE: Math.max(10, Math.min(30, Number(process.env.TICK_RATE) || 20)),
  SNAPSHOT_RATE: Math.max(8, Math.min(20, Number(process.env.SNAPSHOT_RATE) || 15)),
  MAX_PLAYERS_PER_ROOM: Math.max(2, Math.min(10, Number(process.env.MAX_PLAYERS_PER_ROOM) || 10)),
  DEFAULT_DAY_LENGTH_SEC: Math.max(60, Number(process.env.DEFAULT_DAY_LENGTH_SEC) || 1440)
};

module.exports = env;
