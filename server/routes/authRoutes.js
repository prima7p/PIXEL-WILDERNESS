const express = require('express');
const crypto = require('crypto');
const { hashPasswordAsync, verifyPasswordAsync, createSessionToken, createAuthMiddleware } = require('../middleware/auth');
const { CHARACTER_CLASSES, SKIN_COLORS } = require('../config/gameConfig');

function sanitizeUsername(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 20);
}

function createAuthRoutes(repo) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(repo);

  // Sliding-window brute-force protection on auth endpoints (30 attempts / 60s per IP, bounded map)
  const ipBuckets = new Map();
  const rateLimitAuth = (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const list = (ipBuckets.get(ip) || []).filter((ts) => now - ts < 60000);
    if (list.length >= 30) {
      return res.status(429).json({ error: 'Too many authentication attempts. Please wait a minute.' });
    }
    list.push(now);
    ipBuckets.set(ip, list);
    if (ipBuckets.size > 500) {
      for (const [k, v] of ipBuckets.entries()) {
        if (!v.length || now - v[v.length - 1] > 60000) ipBuckets.delete(k);
      }
      if (ipBuckets.size > 2000) {
        const oldestKey = ipBuckets.keys().next().value;
        if (oldestKey !== undefined) ipBuckets.delete(oldestKey);
      }
    }
    next();
  };

  router.post('/register', rateLimitAuth, async (req, res, next) => {
    try {
      const username = sanitizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawClass = typeof req.body?.characterClass === 'string' ? req.body.characterClass : '';
      const characterClass = Object.hasOwn(CHARACTER_CLASSES, rawClass) ? rawClass : 'ranger';
      const validSkin = SKIN_COLORS.some((s) => s.id === req.body?.skinColor) ? req.body.skinColor : 'emerald';

      if (username.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, _, -).' });
      }
      if (password.length < 4 || password.length > 128) {
        return res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      }
      if (repo.findUserByUsername(username)) {
        return res.status(409).json({ error: 'Username is already taken.' });
      }

      const { hash, salt } = await hashPasswordAsync(password);
      const user = repo.createUser({ username, passwordHash: hash, salt, isGuest: false });
      const player = repo.getOrCreatePlayer(user.id, {
        name: username,
        characterClass,
        skinColor: validSkin
      });
      const token = createSessionToken({ userId: user.id, username: user.username });

      res.status(201).json({
        token,
        user: { id: user.id, username: user.username, isGuest: false },
        player
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', rateLimitAuth, async (req, res, next) => {
    try {
      const username = sanitizeUsername(req.body?.username);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!username || password.length === 0 || password.length > 128) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }

      const user = repo.findUserByUsername(username);
      if (!user || !(await verifyPasswordAsync(password, user.salt, user.password_hash))) {
        return res.status(401).json({ error: 'Invalid username or password.' });
      }
      repo.touchUserLogin(user.id);
      const player = repo.getOrCreatePlayer(user.id, { name: user.username });
      const token = createSessionToken({ userId: user.id, username: user.username });

      res.json({
        token,
        user: { id: user.id, username: user.username, isGuest: Boolean(user.is_guest) },
        player
      });
    } catch (err) {
      next(err);
    }
  });

  // Quick Guest play — still creates a real persisted DB account so saves work smoothly
  router.post('/guest', rateLimitAuth, async (req, res, next) => {
    try {
      const rawName = sanitizeUsername(req.body?.name) || `Traveler_${crypto.randomInt(100, 999)}`;
      const rawClass = typeof req.body?.characterClass === 'string' ? req.body.characterClass : '';
      const characterClass = Object.hasOwn(CHARACTER_CLASSES, rawClass) ? rawClass : 'ranger';
      const validSkin = SKIN_COLORS.some((s) => s.id === req.body?.skinColor) ? req.body.skinColor : 'emerald';

      let user = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const candidate =
          attempt === 0 && !repo.findUserByUsername(rawName)
            ? rawName
            : `${rawName.slice(0, 12)}_${crypto.randomBytes(3).toString('hex')}`;
        try {
          const { hash, salt } = await hashPasswordAsync(crypto.randomBytes(16).toString('hex'));
          user = repo.createUser({ username: candidate, passwordHash: hash, salt, isGuest: true });
          break;
        } catch (err) {
          if (attempt === 5) return res.status(500).json({ error: 'Could not allocate guest account.' });
        }
      }
      const player = repo.getOrCreatePlayer(user.id, {
        name: rawName,
        characterClass,
        skinColor: validSkin
      });
      const token = createSessionToken({ userId: user.id, username: user.username });

      res.status(201).json({
        token,
        user: { id: user.id, username: user.username, isGuest: true },
        player
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    const player = repo.getOrCreatePlayer(req.user.id, { name: req.user.username });
    res.json({
      user: { id: req.user.id, username: req.user.username, isGuest: Boolean(req.user.is_guest) },
      player
    });
  });

  router.post('/profile', rateLimitAuth, requireAuth, (req, res) => {
    const player = repo.getOrCreatePlayer(req.user.id, { name: req.user.username });
    const cleanName = sanitizeUsername(req.body?.name);
    if (cleanName.length >= 2) player.name = cleanName;
    const rawClass = typeof req.body?.characterClass === 'string' ? req.body.characterClass : '';
    if (Object.hasOwn(CHARACTER_CLASSES, rawClass)) player.characterClass = rawClass;
    if (SKIN_COLORS.some((s) => s.id === req.body?.skinColor)) player.skinColor = req.body.skinColor;
    repo.savePlayer(player);
    res.json({ player });
  });

  return router;
}

module.exports = createAuthRoutes;
