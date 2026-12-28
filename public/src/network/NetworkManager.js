/**
 * Manages REST authentication, Game Catalog fetching, and real-time Socket.IO
 * multiplayer networking with automatic reconnection.
 */
export class NetworkManager {
  constructor() {
    this.token = sessionStorage.getItem('pw_token') || localStorage.getItem('pw_token') || null;
    this.user = null;
    this.playerProfile = null;
    this.catalog = null;
    this.socket = null;
    this.currentRoom = null;
    this.listeners = new Map();
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    this.listeners.get(event)?.delete(handler);
  }

  emitLocal(event, payload) {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[NetworkManager] listener error on ${event}:`, err);
      }
    }
  }

  async api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(path, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  saveToken(token, remember = true) {
    this.token = token;
    sessionStorage.setItem('pw_token', token);
    if (remember) {
      localStorage.setItem('pw_token', token);
    } else {
      localStorage.removeItem('pw_token');
    }
  }

  clearSession() {
    this.token = null;
    this.user = null;
    this.playerProfile = null;
    this.currentRoom = null;
    sessionStorage.removeItem('pw_token');
    localStorage.removeItem('pw_token');
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
  }

  async loadCatalog() {
    if (this.catalog) return this.catalog;
    this.catalog = await this.api('/api/catalog');
    return this.catalog;
  }

  async restoreSession() {
    if (!this.token) return null;
    try {
      const data = await this.api('/api/auth/me');
      this.user = data.user;
      this.playerProfile = data.player;
      return data;
    } catch {
      this.clearSession();
      return null;
    }
  }

  async register({ username, password, characterClass, skinColor }) {
    const data = await this.api('/api/auth/register', {
      method: 'POST',
      body: { username, password, characterClass, skinColor }
    });
    this.saveToken(data.token, true);
    this.user = data.user;
    this.playerProfile = data.player;
    await this.connectSocket();
    return data;
  }

  async login({ username, password }) {
    const data = await this.api('/api/auth/login', {
      method: 'POST',
      body: { username, password }
    });
    this.saveToken(data.token, true);
    this.user = data.user;
    this.playerProfile = data.player;
    await this.connectSocket();
    return data;
  }

  async loginAsGuest({ name, characterClass, skinColor }) {
    const data = await this.api('/api/auth/guest', {
      method: 'POST',
      body: { name, characterClass, skinColor }
    });
    // Store guest token in sessionStorage so multiple tabs can play simultaneously as distinct players!
    this.saveToken(data.token, false);
    this.user = data.user;
    this.playerProfile = data.player;
    await this.connectSocket();
    return data;
  }

  async updateProfile({ name, characterClass, skinColor }) {
    const data = await this.api('/api/auth/profile', {
      method: 'POST',
      body: { name, characterClass, skinColor }
    });
    this.playerProfile = data.player;
    return data.player;
  }

  async fetchRooms() {
    const data = await this.api('/api/rooms');
    return data.rooms || [];
  }

  async fetchWorlds() {
    const data = await this.api('/api/worlds');
    return data.worlds || [];
  }

  connectSocket() {
    return new Promise((resolve, reject) => {
      if (!this.token) return reject(new Error('No auth token'));
      if (this.socket && this.socket.connected) return resolve(this.socket);
      if (this.socket) {
        this.socket.disconnect();
      }

      const ioGlobal = window.io;
      if (!ioGlobal) return reject(new Error('Socket.IO client library failed to load.'));

      const socket = ioGlobal({
        auth: { token: this.token },
        reconnection: true,
        reconnectionAttempts: 15,
        reconnectionDelay: 1000
      });

      this.socket = socket;

      const forwardEvents = [
        'room:updated',
        'room:started',
        'room:kicked',
        'world:init',
        'world:chunks',
        'world:snapshot',
        'world:announcement',
        'world:weather',
        'resource:updated',
        'resource:depleted',
        'inventory:update',
        'quests:update',
        'quest:completed',
        'achievement:unlocked',
        'building:placed',
        'building:updated',
        'building:removed',
        'tower:fired',
        'player:attacked',
        'player:died',
        'player:respawned',
        'player:left',
        'monster:died',
        'boss:skill',
        'loot:spawned',
        'loot:collected',
        'loot:removed',
        'vfx:hit',
        'vfx:heal',
        'vfx:levelup',
        'vfx:skill',
        'chat:message'
      ];

      for (const evt of forwardEvents) {
        socket.on(evt, (payload) => {
          if (evt === 'room:updated' || evt === 'room:started') {
            this.currentRoom = payload;
          }
          if (evt === 'room:kicked') {
            this.currentRoom = null;
          }
          this.emitLocal(evt, payload);
        });
      }

      socket.on('connect', () => {
        this.emitLocal('socket:connected', { id: socket.id });
        // Auto-rejoin room after transient network drop
        if (this.currentRoom?.code) {
          socket.emit('room:join', { roomCode: this.currentRoom.code });
        }
        resolve(socket);
      });

      socket.on('disconnect', (reason) => {
        this.emitLocal('socket:disconnected', { reason });
      });

      socket.on('connect_error', (err) => {
        this.emitLocal('socket:error', { message: err.message });
        reject(err);
      });
    });
  }

  send(event, payload = {}) {
    return new Promise((resolve) => {
      if (!this.socket || !this.socket.connected) {
        return resolve({ ok: false, error: 'Not connected to server.' });
      }
      this.socket.emit(event, payload, (res) => {
        resolve(res || { ok: true });
      });
    });
  }

  sendFast(event, payload) {
    if (this.socket && this.socket.connected) {
      this.socket.emit(event, payload);
    }
  }
}
