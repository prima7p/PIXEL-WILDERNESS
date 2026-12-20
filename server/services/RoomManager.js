const crypto = require('crypto');
const env = require('../config/env');
const WorldManager = require('./WorldManager');

/**
 * Manages Multiplayer Rooms, Lobbies, Host Controls, World Loading, and Reconnection.
 */
class RoomManager {
  constructor(repo, io) {
    this.repo = repo;
    this.io = io;
    this.adminService = null;
    this.rooms = new Map(); // roomCode -> Room
    this.socketToRoom = new Map(); // socketId -> roomCode
  }

  setAdminService(adminService) {
    this.adminService = adminService;
  }

  _generateCode() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    return this.rooms.has(code) ? this._generateCode() : code;
  }

  createRoom(user, socket, options = {}) {
    // Leave any existing room first
    this.leaveRoom(socket);

    const code = this._generateCode();
    const roomName = String(options.name || `${user.username}'s Realm`).trim().slice(0, 32) || 'Wilderness Room';
    const maxPlayers = Math.max(2, Math.min(env.MAX_PLAYERS_PER_ROOM, Number(options.maxPlayers) || 4));
    const difficulty = ['easy', 'normal', 'hard'].includes(options.difficulty) ? options.difficulty : 'normal';
    const dayLengthSec = Math.max(60, Math.min(600, Number(options.dayLengthSec) || env.DEFAULT_DAY_LENGTH_SEC));

    // Reuse an existing saved world if worldId provided, otherwise create a fresh seeded world
    let worldRow = null;
    if (options.worldId) {
      worldRow = this.repo.getWorldById(Number(options.worldId));
    }
    if (!worldRow) {
      const seed = Number.isFinite(Number(options.seed)) && Number(options.seed) !== 0
        ? Math.floor(Math.abs(Number(options.seed)))
        : crypto.randomInt(10000, 999999);
      const worldName = String(options.worldName || roomName).slice(0, 32);
      worldRow = this.repo.createWorld({
        name: worldName,
        seed,
        difficulty,
        hostUserId: user.id
      });
    }

    const room = {
      code,
      name: roomName,
      worldRow,
      hostUserId: user.id,
      maxPlayers,
      status: 'lobby', // 'lobby' | 'playing'
      locked: false,
      settings: { difficulty, dayLengthSec },
      members: new Map(), // userId -> { userId, socketId, username, displayName, characterClass, skinColor, ready }
      world: null,
      createdAt: Date.now()
    };

    this.rooms.set(code, room);
    this.repo.saveRoom({
      code,
      name: roomName,
      worldId: worldRow.id,
      hostUserId: user.id,
      maxPlayers,
      status: 'lobby',
      settings: room.settings
    });

    const joinRes = this.joinRoom(user, socket, {
      roomCode: code,
      displayName: options.displayName,
      characterClass: options.characterClass,
      skinColor: options.skinColor
    });
    if (!joinRes.ok) return joinRes;

    // Optional instant-start (for Quick Play / Singleplayer-ready room)
    if (options.autoStart) {
      this.startRoom(code, user.id);
    }

    return { ok: true, room: this.serializeRoom(room) };
  }

  joinRoom(user, socket, options = {}) {
    const code = String(options.roomCode || '').trim().toUpperCase();
    const room = this.rooms.get(code);
    if (!room) {
      return { ok: false, error: `Room "${code}" not found.` };
    }

    const existingMember = room.members.get(user.id);
    if (!existingMember && room.locked && room.hostUserId !== user.id && user.role !== 'admin') {
      return { ok: false, error: 'Room is currently locked by the Host/Admin.' };
    }
    if (!existingMember && room.members.size >= room.maxPlayers) {
      return { ok: false, error: `Room is full (${room.maxPlayers}/${room.maxPlayers} players).` };
    }

    // Leave prior room if different
    const currentRoomCode = this.socketToRoom.get(socket.id);
    if (currentRoomCode && currentRoomCode !== code) {
      this.leaveRoom(socket);
    }

    const dbPlayer = this.repo.getOrCreatePlayer(user.id, { name: user.username });
    const member = {
      userId: user.id,
      playerId: dbPlayer.id,
      socketId: socket.id,
      username: user.username,
      displayName: String(options.displayName || dbPlayer.name || user.username).trim().slice(0, 20),
      characterClass: options.characterClass || dbPlayer.characterClass || 'ranger',
      skinColor: options.skinColor || dbPlayer.skinColor || 'emerald',
      ready: true
    };

    room.members.set(user.id, member);
    this.socketToRoom.set(socket.id, code);
    socket.join(code);

    // If game is already running, immediately drop player into the authoritative WorldManager!
    if (room.status === 'playing' && room.world) {
      room.world.addPlayer(user, socket, member);
    }

    this.broadcastRoomState(room);
    return { ok: true, room: this.serializeRoom(room) };
  }

  startRoom(roomCode, requesterUserId) {
    const room = this.rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostUserId !== requesterUserId) {
      return { ok: false, error: 'Only the Room Host can start the game.' };
    }
    if (room.status === 'playing') {
      return { ok: true, room: this.serializeRoom(room) };
    }

    room.status = 'playing';
    this.repo.saveRoom({
      code: room.code,
      name: room.name,
      worldId: room.worldRow.id,
      hostUserId: room.hostUserId,
      maxPlayers: room.maxPlayers,
      status: 'playing',
      settings: room.settings
    });

    room.world = new WorldManager({
      roomCode: room.code,
      worldRow: room.worldRow,
      settings: room.settings,
      repo: this.repo,
      io: this.io,
      adminService: this.adminService
    });
    room.world.start();

    // Emit room started FIRST so clients transition to WorldScene
    this.io.to(room.code).emit('room:started', this.serializeRoom(room));

    // Add every lobby member into the live world
    for (const member of room.members.values()) {
      const sock = this.io.sockets.sockets.get(member.socketId);
      const user = this.repo.findUserById(member.userId);
      if (sock && user) {
        room.world.addPlayer(user, sock, member);
      }
    }

    this.broadcastRoomState(room);
    return { ok: true, room: this.serializeRoom(room) };
  }

  updateRoomSettings(roomCode, requesterUserId, newSettings = {}) {
    const room = this.rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostUserId !== requesterUserId) {
      return { ok: false, error: 'Only the host can change room settings.' };
    }

    if (['easy', 'normal', 'hard'].includes(newSettings.difficulty)) {
      room.settings.difficulty = newSettings.difficulty;
    }
    if (Number.isFinite(Number(newSettings.dayLengthSec))) {
      room.settings.dayLengthSec = Math.max(60, Math.min(600, Number(newSettings.dayLengthSec)));
    }
    if (Number.isFinite(Number(newSettings.maxPlayers))) {
      room.maxPlayers = Math.max(
        Math.max(2, room.members.size),
        Math.min(env.MAX_PLAYERS_PER_ROOM, Number(newSettings.maxPlayers))
      );
    }

    if (room.world) {
      room.world.settings = { ...room.settings };
      room.world.survivalSystem.dayLengthSec = room.settings.dayLengthSec;
    }

    this.repo.saveRoom({
      code: room.code,
      name: room.name,
      worldId: room.worldRow.id,
      hostUserId: room.hostUserId,
      maxPlayers: room.maxPlayers,
      status: room.status,
      settings: room.settings
    });

    this.broadcastRoomState(room);
    return { ok: true, room: this.serializeRoom(room) };
  }

  kickMember(roomCode, hostUserId, targetUserId) {
    const room = this.rooms.get(roomCode);
    if (!room) return { ok: false, error: 'Room not found.' };
    if (room.hostUserId !== hostUserId) {
      return { ok: false, error: 'Only the host can kick players.' };
    }
    if (targetUserId === hostUserId) {
      return { ok: false, error: 'Host cannot kick themselves.' };
    }
    const target = room.members.get(Number(targetUserId));
    if (!target) return { ok: false, error: 'Player not found in room.' };

    const targetSock = this.io.sockets.sockets.get(target.socketId);
    if (targetSock) {
      targetSock.emit('room:kicked', { reason: 'Removed from room by host.' });
      this.leaveRoom(targetSock);
    } else {
      room.members.delete(target.userId);
      this.broadcastRoomState(room);
    }
    return { ok: true };
  }

  leaveRoom(socket) {
    const code = this.socketToRoom.get(socket.id);
    if (!code) return;
    this.socketToRoom.delete(socket.id);

    const room = this.rooms.get(code);
    if (!room) return;
    socket.leave(code);

    if (room.world) {
      room.world.removePlayerBySocket(socket.id);
    }

    // Remove member matching this socketId
    let removedUserId = null;
    for (const [uid, m] of room.members.entries()) {
      if (m.socketId === socket.id) {
        room.members.delete(uid);
        removedUserId = uid;
        break;
      }
    }

    if (room.members.size === 0) {
      if (room.world) {
        room.world.stop();
      }
      this.rooms.delete(code);
      return;
    }

    // Transfer host if host left
    if (removedUserId === room.hostUserId) {
      const nextHost = room.members.values().next().value;
      room.hostUserId = nextHost.userId;
      this.io.to(code).emit('world:announcement', {
        text: `${nextHost.displayName} is now the Room Host.`,
        type: 'info'
      });
    }

    this.broadcastRoomState(room);
  }

  getRoomBySocket(socketId) {
    const code = this.socketToRoom.get(socketId);
    return code ? this.rooms.get(code) : null;
  }

  broadcastRoomState(room) {
    this.io.to(room.code).emit('room:updated', this.serializeRoom(room));
  }

  serializeRoom(room) {
    return {
      code: room.code,
      name: room.name,
      worldId: room.worldRow.id,
      worldName: room.worldRow.name,
      seed: room.worldRow.seed,
      hostUserId: room.hostUserId,
      maxPlayers: room.maxPlayers,
      status: room.status,
      locked: Boolean(room.locked),
      settings: room.settings,
      players: Array.from(room.members.values()).map((m) => ({
        userId: m.userId,
        playerId: m.playerId,
        displayName: m.displayName,
        characterClass: m.characterClass,
        skinColor: m.skinColor,
        isHost: m.userId === room.hostUserId
      }))
    };
  }

  listPublicRooms() {
    const list = [];
    for (const room of this.rooms.values()) {
      list.push({
        code: room.code,
        name: room.name,
        worldName: room.worldRow.name,
        seed: room.worldRow.seed,
        playerCount: room.members.size,
        maxPlayers: room.maxPlayers,
        status: room.status,
        difficulty: room.settings.difficulty
      });
    }
    return list;
  }

  shutdownAll() {
    for (const room of this.rooms.values()) {
      if (room.world) room.world.stop();
    }
    this.rooms.clear();
  }
}

module.exports = RoomManager;
