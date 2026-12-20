const express = require('express');
const { createAdminMiddleware } = require('../middleware/auth');

/**
 * Protected REST API for the dedicated /admin Server Dashboard.
 * Strictly server-authoritative: every endpoint enforces role === 'admin'.
 */
function createAdminRoutes(adminService, repo) {
  const router = express.Router();
  const requireAdmin = createAdminMiddleware(repo);
  router.use(requireAdmin);

  router.get('/overview', (_req, res) => {
    res.json(adminService.getServerOverview());
  });

  router.post('/modifiers', (req, res) => {
    const updated = adminService.updateModifiers(req.body || {}, req.user);
    res.json({ ok: true, modifiers: updated });
  });

  router.post('/broadcast', (req, res) => {
    const result = adminService.broadcastGlobal(req.body?.text, req.body?.type, req.user);
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  router.post('/rooms/:code/save', (req, res) => {
    const result = adminService.forceSaveRoom(req.params.code, req.user);
    if (!result.ok) return res.status(404).json(result);
    res.json(result);
  });

  router.post('/rooms/:code/close', (req, res) => {
    const result = adminService.forceCloseRoom(req.params.code, req.user, req.body?.reason);
    if (!result.ok) return res.status(404).json(result);
    res.json(result);
  });

  router.post('/rooms/:code/broadcast', (req, res) => {
    const result = adminService.broadcastToRoom(req.params.code, req.body?.text, req.body?.type || 'info', req.user);
    if (!result.ok) return res.status(400).json(result);
    res.json(result);
  });

  router.get('/users', (req, res) => {
    const users = repo.listUsersWithStats(req.query.search || '', Number(req.query.limit) || 120);
    res.json({ users });
  });

  router.post('/users/:id/role', (req, res) => {
    const targetId = Number(req.params.id);
    const role = String(req.body?.role || '');
    if (!['player', 'mod', 'admin'].includes(role)) {
      return res.status(400).json({ error: 'Invalid role (player, mod, admin).' });
    }
    if (targetId === req.user.id && role !== 'admin') {
      return res.status(400).json({ error: 'You cannot demote your own admin account.' });
    }
    const target = repo.findUserById(targetId);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    repo.setUserRole(targetId, role);
    repo.addAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.username,
      category: 'admin',
      action: 'SET_ROLE',
      target: target.username,
      details: `${target.role || 'player'} -> ${role}`
    });
    res.json({ ok: true, userId: targetId, role });
  });

  router.post('/users/:id/ban', (req, res) => {
    const targetId = Number(req.params.id);
    const banned = Boolean(req.body?.banned);
    const reason = String(req.body?.reason || '').trim();
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot ban yourself.' });
    }
    const target = repo.findUserById(targetId);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    repo.setUserBan(targetId, banned, banned ? reason || 'Banned by Server Admin' : '');
    if (banned) {
      adminService.disconnectUserSockets(targetId, `Account banned${reason ? `: ${reason}` : '.'}`);
    }
    repo.addAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.username,
      category: 'moderation',
      action: banned ? 'BAN_USER' : 'UNBAN_USER',
      target: target.username,
      details: reason || (banned ? 'Banned' : 'Unbanned')
    });
    res.json({ ok: true, userId: targetId, banned });
  });

  router.post('/users/:id/mute', (req, res) => {
    const targetId = Number(req.params.id);
    const minutes = Math.max(0, Math.min(1440, Number(req.body?.minutes) || 0));
    const target = repo.findUserById(targetId);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const mutedUntil = minutes > 0 ? Date.now() + minutes * 60 * 1000 : 0;
    repo.setUserMute(targetId, mutedUntil);
    repo.addAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.username,
      category: 'moderation',
      action: minutes > 0 ? 'MUTE_USER' : 'UNMUTE_USER',
      target: target.username,
      details: minutes > 0 ? `${minutes} min` : 'Unmuted'
    });
    res.json({ ok: true, userId: targetId, mutedUntil });
  });

  router.delete('/users/:id', (req, res) => {
    const targetId = Number(req.params.id);
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'You cannot delete your own active admin account.' });
    }
    const target = repo.findUserById(targetId);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    adminService.disconnectUserSockets(targetId, 'Account removed by Server Admin.');
    repo.deleteUser(targetId);
    repo.addAuditLog({
      actorUserId: req.user.id,
      actorName: req.user.username,
      category: 'admin',
      action: 'DELETE_USER',
      target: target.username,
      details: `Deleted user #${targetId}`
    });
    res.json({ ok: true });
  });

  router.get('/audit', (req, res) => {
    const logs = repo.listAuditLogs(Number(req.query.limit) || 80);
    res.json({ logs });
  });

  return router;
}

module.exports = createAdminRoutes;
