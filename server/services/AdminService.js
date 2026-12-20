/**
 * Server-authoritative Admin & Live Ops Service:
 * manages global balance modifiers, real-time server telemetry, room control,
 * user kick/ban/mute enforcement, global announcements, and audit logging.
 */
class AdminService {
  constructor(repo, roomManager, io) {
    this.repo = repo;
    this.roomManager = roomManager;
    this.io = io;
    this.startedAt = Date.now();
    this.modifiers = {
      xpMult: 1.0,
      monsterHpMult: 1.0,
      monsterDmgMult: 1.0,
      bloodMoonIntervalDays: 3
    };
  }

  updateModifiers(patch = {}, actor = null) {
    const clamp = (val, min, max, fallback) => {
      const n = Number(val);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    };
    this.modifiers = {
      xpMult: Math.round(clamp(patch.xpMult, 0.25, 10, this.modifiers.xpMult) * 100) / 100,
      monsterHpMult: Math.round(clamp(patch.monsterHpMult, 0.25, 5, this.modifiers.monsterHpMult) * 100) / 100,
      monsterDmgMult: Math.round(clamp(patch.monsterDmgMult, 0.25, 5, this.modifiers.monsterDmgMult) * 100) / 100,
      bloodMoonIntervalDays: Math.round(clamp(patch.bloodMoonIntervalDays, 1, 14, this.modifiers.bloodMoonIntervalDays))
    };

    if (actor) {
      this.repo.addAuditLog({
        actorUserId: actor.id,
        actorName: actor.username,
        category: 'balance',
        action: 'UPDATE_MODIFIERS',
        target: 'global',
        details: JSON.stringify(this.modifiers)
      });
    }
    return { ...this.modifiers };
  }

  broadcastGlobal(text, type = 'warning', actor = null) {
    const clean = String(text || '').trim().slice(0, 220);
    if (!clean) return { ok: false, error: 'Announcement text is empty.' };
    const cleanType = ['info', 'success', 'warning', 'danger'].includes(type) ? type : 'warning';

    for (const room of this.roomManager.rooms.values()) {
      this.io.to(room.code).emit('world:announcement', { text: `[SERVER] ${clean}`, type: cleanType });
      this.io.to(room.code).emit('chat:message', { system: true, text: `[SERVER BROADCAST] ${clean}` });
    }

    if (actor) {
      this.repo.addAuditLog({
        actorUserId: actor.id,
        actorName: actor.username,
        category: 'admin',
        action: 'GLOBAL_BROADCAST',
        target: `${this.roomManager.rooms.size} rooms`,
        details: clean
      });
    }
    return { ok: true, roomsNotified: this.roomManager.rooms.size };
  }

  broadcastToRoom(roomCode, text, type = 'info', actor = null) {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = this.roomManager.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found.' };
    const clean = String(text || '').trim().slice(0, 220);
    if (!clean) return { ok: false, error: 'Message text is empty.' };

    this.io.to(room.code).emit('world:announcement', { text: `[ADMIN] ${clean}`, type });
    this.io.to(room.code).emit('chat:message', { system: true, text: `[ADMIN] ${clean}` });

    if (actor) {
      this.repo.addAuditLog({
        actorUserId: actor.id,
        actorName: actor.username,
        category: 'admin',
        action: 'ROOM_BROADCAST',
        target: room.code,
        details: clean
      });
    }
    return { ok: true };
  }

  forceSaveRoom(roomCode, actor = null) {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = this.roomManager.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.world) room.world.saveWorldState();
    if (actor) {
      this.repo.addAuditLog({
        actorUserId: actor.id,
        actorName: actor.username,
        category: 'admin',
        action: 'FORCE_SAVE_ROOM',
        target: room.code,
        details: room.name
      });
    }
    return { ok: true };
  }

  forceCloseRoom(roomCode, actor = null, reason = 'Room closed by Server Admin.') {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = this.roomManager.rooms.get(code);
    if (!room) return { ok: false, error: 'Room not found.' };

    this.io.to(room.code).emit('room:kicked', { reason });
    for (const member of Array.from(room.members.values())) {
      const sock = this.io.sockets.sockets.get(member.socketId);
      if (sock) {
        sock.leave(room.code);
        this.roomManager.socketToRoom.delete(sock.id);
      }
    }
    if (room.world) {
      room.world.stop();
      room.world = null;
    }
    this.roomManager.rooms.delete(room.code);

    if (actor) {
      this.repo.addAuditLog({
        actorUserId: actor.id,
        actorName: actor.username,
        category: 'admin',
        action: 'CLOSE_ROOM',
        target: code,
        details: `${room.name} (${reason})`
      });
    }
    return { ok: true };
  }

  disconnectUserSockets(userId, reason = 'Disconnected by Admin.') {
    const uid = Number(userId);
    for (const sock of this.io.sockets.sockets.values()) {
      if (sock.user && Number(sock.user.id) === uid) {
        sock.emit('room:kicked', { reason });
        this.roomManager.leaveRoom(sock);
        sock.disconnect(true);
      }
    }
  }

  getServerOverview() {
    let onlinePlayers = 0;
    let totalMonsters = 0;
    let totalBuildings = 0;
    let totalTowers = 0;
    const rooms = [];

    for (const room of this.roomManager.rooms.values()) {
      onlinePlayers += room.members.size;
      const w = room.world;
      const monstersCount = w ? w.monsterSystem.monsters.size : 0;
      const blds = w ? Array.from(w.buildingSystem.buildings.values()) : [];
      const towersCount = blds.filter((b) => b.isTower).length;
      totalMonsters += monstersCount;
      totalBuildings += blds.length;
      totalTowers += towersCount;

      rooms.push({
        code: room.code,
        name: room.name,
        status: room.status,
        locked: Boolean(room.locked),
        difficulty: room.settings.difficulty,
        playerCount: room.members.size,
        maxPlayers: room.maxPlayers,
        dayNumber: w ? w.survivalSystem.dayNumber : room.worldRow.day_number,
        phase: w ? w.survivalSystem.getPhaseName() : 'Lobby',
        isBloodMoon: w ? w.survivalSystem.isBloodMoon() : false,
        weather: w ? w.survivalSystem.weather : 'clear',
        monsters: monstersCount,
        buildings: blds.length,
        towers: towersCount,
        players: Array.from(room.members.values()).map((m) => ({
          userId: m.userId,
          displayName: m.displayName,
          characterClass: m.characterClass,
          isHost: m.userId === room.hostUserId
        }))
      });
    }

    const mem = process.memoryUsage();
    return {
      uptimeSec: Math.round((Date.now() - this.startedAt) / 1000),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      heapMb: Math.round(mem.heapUsed / (1024 * 1024)),
      connectedSockets: this.io.sockets.sockets.size,
      activeRooms: this.roomManager.rooms.size,
      onlinePlayers,
      totalMonsters,
      totalBuildings,
      totalTowers,
      modifiers: { ...this.modifiers },
      dbCounts: this.repo.getDatabaseCounts(),
      rooms
    };
  }
}

module.exports = AdminService;
