import { io, type Socket } from 'socket.io-client';
import type { CatalogData, PlayerProfile, PublicRoomSummary, RoomState, UserInfo } from '../core/types.ts';

type EventHandler = (payload: any) => void;

/**
 * Typed REST API + Socket.IO Multiplayer Client with automatic reconnect.
 */
export class NetworkClient {
  public token: string | null = sessionStorage.getItem('pw_token') || localStorage.getItem('pw_token');
  public user: UserInfo | null = null;
  public profile: PlayerProfile | null = null;
  public catalog: CatalogData | null = null;
  public socket: Socket | null = null;
  public currentRoom: RoomState | null = null;

  private readonly listeners = new Map<string, Set<EventHandler>>();

  on(event: string, handler: EventHandler): () => void {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  private emitLocal(event: string, payload: unknown): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[NetworkClient] Error handling ${event}:`, err);
      }
    }
  }

  async api<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.token) headers.Authorization = `Bearer ${this.token}`;
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data as T;
  }

  private saveToken(token: string, remember: boolean): void {
    this.token = token;
    sessionStorage.setItem('pw_token', token);
    if (remember) localStorage.setItem('pw_token', token);
    else localStorage.removeItem('pw_token');
  }

  clearSession(): void {
    this.token = null;
    this.user = null;
    this.profile = null;
    this.currentRoom = null;
    sessionStorage.removeItem('pw_token');
    localStorage.removeItem('pw_token');
    this.socket?.disconnect();
    this.socket = null;
  }

  async loadCatalog(): Promise<CatalogData> {
    if (this.catalog) return this.catalog;
    this.catalog = await this.api<CatalogData>('/api/catalog');
    return this.catalog;
  }

  async restoreSession(): Promise<boolean> {
    if (!this.token) return false;
    try {
      const data = await this.api<{ user: UserInfo; player: PlayerProfile }>('/api/auth/me');
      this.user = data.user;
      this.profile = data.player;
      return true;
    } catch {
      this.clearSession();
      return false;
    }
  }

  async register(payload: { username: string; password: string; characterClass: string; skinColor: string }): Promise<void> {
    const data = await this.api<{ token: string; user: UserInfo; player: PlayerProfile }>('/api/auth/register', {
      method: 'POST',
      body: payload
    });
    this.saveToken(data.token, true);
    this.user = data.user;
    this.profile = data.player;
    await this.connectSocket();
  }

  async login(payload: { username: string; password: string }): Promise<void> {
    const data = await this.api<{ token: string; user: UserInfo; player: PlayerProfile }>('/api/auth/login', {
      method: 'POST',
      body: payload
    });
    this.saveToken(data.token, true);
    this.user = data.user;
    this.profile = data.player;
    await this.connectSocket();
  }

  async loginGuest(payload: { name: string; characterClass: string; skinColor: string }): Promise<void> {
    const data = await this.api<{ token: string; user: UserInfo; player: PlayerProfile }>('/api/auth/guest', {
      method: 'POST',
      body: payload
    });
    this.saveToken(data.token, false);
    this.user = data.user;
    this.profile = data.player;
    await this.connectSocket();
  }

  async updateProfile(payload: { name: string; characterClass: string; skinColor: string }): Promise<void> {
    const data = await this.api<{ player: PlayerProfile }>('/api/auth/profile', {
      method: 'POST',
      body: payload
    });
    this.profile = data.player;
  }

  async fetchRooms(): Promise<PublicRoomSummary[]> {
    const data = await this.api<{ rooms: PublicRoomSummary[] }>('/api/rooms');
    return data.rooms || [];
  }

  async fetchWorlds(): Promise<Array<{ id: number; name: string; seed: number; day_number: number }>> {
    const data = await this.api<{ worlds: Array<{ id: number; name: string; seed: number; day_number: number }> }>('/api/worlds');
    return data.worlds || [];
  }

  connectSocket(): Promise<Socket> {
    return new Promise((resolve, reject) => {
      if (!this.token) return reject(new Error('Missing auth token'));
      if (this.socket?.connected) return resolve(this.socket);
      this.socket?.disconnect();

      const sock = io({
        auth: { token: this.token },
        reconnection: true,
        reconnectionAttempts: 15,
        reconnectionDelay: 1000
      });
      this.socket = sock;

      const events = [
        'room:updated', 'room:started', 'room:kicked',
        'world:init', 'world:chunks', 'world:snapshot', 'world:announcement', 'world:weather',
        'resource:updated', 'resource:depleted',
        'inventory:update', 'quests:update', 'quest:completed', 'achievement:unlocked',
        'building:placed', 'building:updated', 'building:removed', 'tower:fired',
        'player:attacked', 'player:died', 'player:respawned', 'player:left',
        'monster:died', 'boss:skill', 'loot:spawned', 'loot:collected', 'loot:removed',
        'vfx:hit', 'vfx:heal', 'vfx:levelup', 'vfx:skill', 'chat:message'
      ];

      for (const ev of events) {
        sock.on(ev, (payload) => {
          if (ev === 'room:updated' || ev === 'room:started') this.currentRoom = payload;
          if (ev === 'room:kicked') this.currentRoom = null;
          this.emitLocal(ev, payload);
        });
      }

      sock.on('connect', () => {
        this.emitLocal('socket:connected', { id: sock.id });
        if (this.currentRoom?.code) {
          sock.emit('room:join', { roomCode: this.currentRoom.code });
        }
        resolve(sock);
      });

      sock.on('disconnect', (reason) => this.emitLocal('socket:disconnected', { reason }));
      sock.on('connect_error', (err) => {
        this.emitLocal('socket:error', { message: err.message });
        reject(err);
      });
    });
  }

  send<T = any>(event: string, payload: Record<string, unknown> = {}): Promise<T> {
    return new Promise((resolve) => {
      if (!this.socket?.connected) {
        return resolve({ ok: false, error: 'Not connected to server.' } as T);
      }
      this.socket.emit(event, payload, (res: T) => resolve(res || ({ ok: true } as T)));
    });
  }

  sendFast(event: string, payload: Record<string, unknown>): void {
    if (this.socket?.connected) {
      this.socket.emit(event, payload);
    }
  }
}
