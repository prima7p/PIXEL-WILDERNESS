const express = require('express');
const crypto = require('crypto');
const { hashPassword, verifyPassword, createSessionToken, createAuthMiddleware } = require('../middleware/auth');
const { CHARACTER_CLASSES, SKIN_COLORS } = require('../config/gameConfig');

function sanitizeUsername(raw) {
  return String(raw || '').trim().replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 20);
}

function createAuthRoutes(repo) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(repo);

  router.post('/register', (req, res) => {
    const username = sanitizeUsername(req.body?.username);
    const password = String(req.body?.password || '');
    const characterClass = CHARACTER_CLASSES[req.body?.characterClass] ? req.body.characterClass : 'ranger';
    const validSkin = SKIN_COLORS.some((s) => s.id === req.body?.skinColor) ? req.body.skinColor : 'emerald';

    if (username.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters (letters, numbers, _, -).' });
    }
    if (password.length < 4) {
      return res.status(400).json({ error: 'Password must be at least 4 characters.' });
    }
    if (repo.findUserByUsername(username)) {
      return res.status(409).json({ error: 'Username is already taken.' });
    }

    const { hash, salt } = hashPassword(password);
    const user = repo.createUser({ username, passwordHash: hash, salt, isGuest: false });
    const player = repo.getOrCreatePlayer(user.id, {
      name: username,
      characterClass,
      skinColor: validSkin
    });
    const token = createSessionToken({ userId: user.id, username: user.username });

    res.status(201).json({
      token,
      user: { id: user.id, username: user.username, isGuest: false, role: user.role || 'player' },
      player
    });
  });

  router.post('/login', (req, res) => {
    const username = sanitizeUsername(req.body?.username);
    const password = String(req.body?.password || '');

    const user = repo.findUserByUsername(username);
    if (!user || !verifyPassword(password, user.salt, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }
    if (user.banned) {
      return res.status(403).json({ error: `Account banned${user.ban_reason ? `: ${user.ban_reason}` : '.'}` });
    }
    repo.touchUserLogin(user.id);
    const player = repo.getOrCreatePlayer(user.id, { name: user.username });
    const token = createSessionToken({ userId: user.id, username: user.username });

    res.json({
      token,
      user: { id: user.id, username: user.username, isGuest: Boolean(user.is_guest), role: user.role || 'player' },
      player
    });
  });

  // Quick Guest play — still creates a real persisted DB account so saves work smoothly
  router.post('/guest', (req, res) => {
    const rawName = sanitizeUsername(req.body?.name) || `Traveler_${crypto.randomInt(100, 999)}`;
    const characterClass = CHARACTER_CLASSES[req.body?.characterClass] ? req.body.characterClass : 'ranger';
    const validSkin = SKIN_COLORS.some((s) => s.id === req.body?.skinColor) ? req.body.skinColor : 'emerald';

    let uniqueName = rawName;
    if (repo.findUserByUsername(uniqueName)) {
      uniqueName = `${rawName.slice(0, 14)}_${crypto.randomInt(100, 999)}`;
    }
    const { hash, salt } = hashPassword(crypto.randomBytes(16).toString('hex'));
    const user = repo.createUser({ username: uniqueName, passwordHash: hash, salt, isGuest: true });
    const player = repo.getOrCreatePlayer(user.id, {
      name: rawName,
      characterClass,
      skinColor: validSkin
    });
    const token = createSessionToken({ userId: user.id, username: user.username });

    res.status(201).json({
      token,
      user: { id: user.id, username: user.username, isGuest: true, role: user.role || 'player' },
      player
    });
  });

  router.get('/me', requireAuth, (req, res) => {
    const player = repo.getOrCreatePlayer(req.user.id, { name: req.user.username });
    res.json({
      user: { id: req.user.id, username: req.user.username, isGuest: Boolean(req.user.is_guest), role: req.user.role || 'player' },
      player
    });
  });

  router.post('/profile', requireAuth, (req, res) => {
    const player = repo.getOrCreatePlayer(req.user.id, { name: req.user.username });
    const cleanName = sanitizeUsername(req.body?.name);
    if (cleanName.length >= 2) player.name = cleanName;
    if (CHARACTER_CLASSES[req.body?.characterClass]) player.characterClass = req.body.characterClass;
    if (SKIN_COLORS.some((s) => s.id === req.body?.skinColor)) player.skinColor = req.body.skinColor;
    repo.savePlayer(player);
    res.json({ player });
  });

  return router;
}

module.exports = createAuthRoutes;
