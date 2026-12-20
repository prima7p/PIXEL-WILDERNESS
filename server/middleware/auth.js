const crypto = require('crypto');
const env = require('../config/env');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/**
 * Cryptographic password hashing with per-user random salt (Node built-in scrypt).
 */
function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password, salt, expectedHash) {
  const derived = crypto.scryptSync(String(password), salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

/**
 * Compact HMAC-SHA256 signed session token (JWT-like, zero dependencies).
 */
function createSessionToken(payload) {
  const body = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + TOKEN_TTL_MS
  };
  const encoded = Buffer.from(JSON.stringify(body)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!decoded.exp || decoded.exp < Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

function extractBearerToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

function createAuthMiddleware(repo) {
  return function requireAuth(req, res, next) {
    const token = extractBearerToken(req);
    const decoded = verifySessionToken(token);
    if (!decoded || !decoded.userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const user = repo.findUserById(decoded.userId);
    if (!user) {
      return res.status(401).json({ error: 'Session user no longer exists' });
    }
    if (user.banned) {
      return res.status(403).json({ error: `Account banned${user.ban_reason ? `: ${user.ban_reason}` : '.'}` });
    }
    req.user = user;
    next();
  };
}

function createAdminMiddleware(repo) {
  const requireAuth = createAuthMiddleware(repo);
  return function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
      if ((req.user.role || 'player') !== 'admin') {
        return res.status(403).json({ error: 'Admin privileges required.' });
      }
      next();
    });
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  createSessionToken,
  verifySessionToken,
  createAuthMiddleware,
  createAdminMiddleware
};
