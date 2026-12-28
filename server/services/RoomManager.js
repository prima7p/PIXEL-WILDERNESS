const crypto = require('crypto');
const env = require('../config/env');
const { CHARACTER_CLASSES, SKIN_COLORS } = require('../config/gameConfig');
const WorldManager = require('./WorldManager');

function sanitizeLabel(raw, fallback, maxLen = 32) {
  const cleaned = String(raw || '').replace(/[<>"'&]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function validClass(raw, fallback = 'ranger') {
  return typeof raw === 'string' && Object.hasOwn(CHARACTER_CLASSES, raw) ? raw : fallback;
}

function validSkin(raw, fallback = 'emerald') {
  return typeof raw === 'string' && SKIN_COLORS.some((s) => s.id === raw) ? raw : fallback;
}

/**
 * Manages Multiplayer Rooms, Lobbies, Host Controls, World Loading, and Reconnection.
 */
class RoomManager {
  constructor(repo, io) {
    this.repo = repo;
    this.io = io;
    this.rooms = new Map(); // roomCode -> Room
    this.socketToRoom = new Map(); // socketId -> roomCode
    this.userToSocket = new Map(); // userId -> socketId (prevents multi-tab concurrent room duplication!)
    this.activeWorldIds = new Map(); // worldId -> roomCode (prevents concurrent same-world corruption!)
  }

  _detachUserPriorSocket(userId, currentSocketId) {
    const prevSocketId = this.userToSocket.get(userId);
    if (!prevSocketId || prevSocketId === currentSocketId) return;
    const prevSock = this.io.sockets.sockets.get(prevSocketId);
    if (prevSock) {
      this.leaveRoom(prevSock);
    } else {
      // Stale/disconnected socket reference cleanup
      const prevCode = this.socketToRoom.get(prevSocketId);
      this.socketToRoom.delete(prevSocketId);
      if (prevCode) {
        const prevRoom = this.rooms.get(prevCode);
        if (prevRoom) {
          if (prevRoom.world) prevRoom.world.removePlayerBySocket(prevSocketId);
          prevRoom.members.delete(userId);
          if (prevRoom.members.size === 0) {
            if (prevRoom.world) prevRoom.world.stop();
            this.activeWorldIds.delete(prevRoom.worldRow.id);
            this.rooms.delete(prevCode);
          }
        }
      }
      this.userToSocket.delete(userId);
    }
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
    // Leave any existing room on this or any other tab/socket for this user first
    this.leaveRoom(socket);
    this._detachUserPriorSocket(user.id, socket.id);

    const code = this._generateCode();
    const roomName = sanitizeLabel(options.name, `${user.username}'s Realm`, 32);
    const maxPlayers = Math.max(2, Math.min(env.MAX_PLAYERS_PER_ROOM, Math.floor(Number(options.maxPlayers) || 4)));
    const difficulty = ['easy', 'normal', 'hard', 'extreme'].includes(options.difficulty) ? options.difficulty : 'normal';
    const dayLengthSec = Math.max(60, Math.min(3600, Math.floor(Number(options.dayLengthSec) || env.DEFAULT_DAY_LENGTH_SEC)));
    const startingLocation = String(options.startingLocation || 'shelter_center');

    // Reuse an existing saved world ONLY if owned by user AND not already active in another room!
    let worldRow = null;
    if (options.worldId) {
      const requested = this.repo.getWorldById(Number(options.worldId));
      if (!requested) {
        return { ok: false, error: 'Saved world not found.' };
      }
      if (requested.host_user_id && requested.host_user_id !== user.id) {
        return { ok: false, error: 'You do not have permission to host this saved world.' };
      }
      if (this.activeWorldIds.has(requested.id)) {
        return { ok: false, error: 'This saved world is already running in an active room.' };
      }
      worldRow = requested;
    }
    if (!worldRow) {
      const seed = Number.isFinite(Number(options.seed)) && Number(options.seed) !== 0
        ? Math.floor(Math.abs(Number(options.seed)))
        : crypto.randomInt(10000, 999999);
      const worldName = sanitizeLabel(options.worldName, roomName, 32);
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
      settings: { difficulty, dayLengthSec, startingLocation },
      members: new Map(), // userId -> { userId, socketId, username, displayName, characterClass, skinColor, ready }
      world: null,
      createdAt: Date.now()
    };

    this.rooms.set(code, room);
    this.activeWorldIds.set(worldRow.id, code);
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
    if (!existingMember && room.members.size >= room.maxPlayers) {
      return { ok: false, error: `Room is full (${room.maxPlayers}/${room.maxPlayers} players).` };
    }

    // Leave prior room on this socket OR any other tab/socket belonging to the same user
    const currentRoomCode = this.socketToRoom.get(socket.id);
    if (currentRoomCode && currentRoomCode !== code) {
      this.leaveRoom(socket);
    }
    this._detachUserPriorSocket(user.id, socket.id);

    // Re-check room existence in case detaching prior socket closed an empty room
    if (!this.rooms.has(code)) {
      return { ok: false, error: `Room "${code}" is no longer available.` };
    }

    const dbPlayer = this.repo.getOrCreatePlayer(user.id, { name: user.username });
    const member = {
      userId: user.id,
      playerId: dbPlayer.id,
      socketId: socket.id,
      username: user.username,
      displayName: sanitizeLabel(options.displayName || dbPlayer.name, user.username, 20),
      characterClass: validClass(options.characterClass, validClass(dbPlayer.characterClass, 'ranger')),
      skinColor: validSkin(options.skinColor, validSkin(dbPlayer.skinColor, 'emerald')),
      ready: true
    };

    room.members.set(user.id, member);
    this.socketToRoom.set(socket.id, code);
    this.userToSocket.set(user.id, socket.id);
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
      io: this.io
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

    if (['easy', 'normal', 'hard', 'extreme'].includes(newSettings.difficulty)) {
      room.settings.difficulty = newSettings.difficulty;
    }
    if (Number.isFinite(Number(newSettings.dayLengthSec))) {
      room.settings.dayLengthSec = Math.max(60, Math.min(3600, Number(newSettings.dayLengthSec)));
    }
    if (Number.isFinite(Number(newSettings.maxPlayers))) {
      room.maxPlayers = Math.max(
        Math.max(2, room.members.size),
        Math.min(env.MAX_PLAYERS_PER_ROOM, Math.floor(Number(newSettings.maxPlayers)))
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
    const targetId = Number(targetUserId);
    if (!Number.isInteger(targetId) || targetId === hostUserId) {
      return { ok: false, error: 'Host cannot kick themselves.' };
    }
    const target = room.members.get(targetId);
    if (!target) return { ok: false, error: 'Player not found in room.' };

    const targetSock = this.io.sockets.sockets.get(target.socketId);
    if (targetSock) {
      targetSock.emit('room:kicked', { reason: 'Removed from room by host.' });
      this.leaveRoom(targetSock);
    } else {
      if (room.world) room.world.removePlayerBySocket(target.socketId);
      this.socketToRoom.delete(target.socketId);
      if (this.userToSocket.get(target.userId) === target.socketId) {
        this.userToSocket.delete(target.userId);
      }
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
        if (this.userToSocket.get(uid) === socket.id) {
          this.userToSocket.delete(uid);
        }
        removedUserId = uid;
        break;
      }
    }

    if (room.members.size === 0) {
      if (room.world) {
        room.world.stop();
      }
      this.activeWorldIds.delete(room.worldRow.id);
      this.rooms.delete(code);
      try {
        this.repo.saveRoom({
          code: room.code,
          name: room.name,
          worldId: room.worldRow.id,
          hostUserId: room.hostUserId,
          maxPlayers: room.maxPlayers,
          status: 'closed',
          settings: room.settings
        });
      } catch {}
      return;
    }

    // Transfer host if host left
    if (removedUserId === room.hostUserId) {
      const nextHost = room.members.values().next().value;
      room.hostUserId = nextHost.userId;
      this.repo.saveRoom({
        code: room.code,
        name: room.name,
        worldId: room.worldRow.id,
        hostUserId: room.hostUserId,
        maxPlayers: room.maxPlayers,
        status: room.status,
        settings: room.settings
      });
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
    this.activeWorldIds.clear();
    this.userToSocket.clear();
    this.socketToRoom.clear();
  }
}

module.exports = RoomManager;
