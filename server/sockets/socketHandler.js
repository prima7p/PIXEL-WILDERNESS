const { verifySessionToken } = require('../middleware/auth');
const { WORLD_PIXEL_SIZE } = require('../config/gameConfig');

// Server-authoritative Wilderness Merchant Shop catalog (module-scoped, frozen)
const SHOP_PRICES = Object.freeze({
  buy: Object.freeze({
    healing_potion: 2,
    stamina_tonic: 2,
    antidote_elixir: 2,
    herb_bread: 1,
    starlight_tea: 2,
    cooked_meat: 1,
    water_flask: 1,
    iron_ore: 2,
    crystal: 4,
    iron_sword: 6,
    iron_armor: 8,
    mythril_sword: 12,
    boss_summon_orb: 10
  }),
  sell: Object.freeze({
    wood: { per: 5, gold: 1 },
    stone: { per: 5, gold: 1 },
    copper_ore: { per: 3, gold: 1 },
    silver_ore: { per: 2, gold: 1 },
    slime_gel: { per: 2, gold: 1 },
    iron_ore: { per: 2, gold: 1 },
    moonpetal: { per: 2, gold: 1 },
    glowcap: { per: 2, gold: 1 },
    crystal: { per: 1, gold: 2 },
    mythril_ore: { per: 1, gold: 2 },
    obsidian_shard: { per: 1, gold: 2 },
    amethyst: { per: 1, gold: 3 },
    ruby_gem: { per: 1, gold: 4 }
  })
});

/**
 * Registers all Socket.IO multiplayer event handlers with strict authentication
 * and server-side validation.
 */
function registerSocketHandlers(io, roomManager, repo) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    const decoded = verifySessionToken(token);
    if (!decoded || !decoded.userId) {
      return next(new Error('AUTH_REQUIRED'));
    }
    const user = repo.findUserById(decoded.userId);
    if (!user) {
      return next(new Error('USER_NOT_FOUND'));
    }
    socket.user = user;
    next();
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    let lastChatAt = 0;
    let lastSaveAt = 0;
    let lastDropAt = 0;
    let lastCreateAt = 0;

    // Universal safe event wrapper so malformed payloads can never crash the Node process
    function onSafe(event, handler) {
      socket.on(event, (payload, cb) => {
        try {
          handler(payload, cb);
        } catch (err) {
          console.error(`[Socket:${event}] Error:`, err?.message || err);
          if (typeof cb === 'function') cb({ ok: false, error: 'Request failed.' });
        }
      });
    }

    // Helper for safely grabbing active world + player
    function activeContext() {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room || !room.world) return null;
      const player = room.world.getPlayerBySocket(socket.id);
      if (!player) return null;
      return { room, world: room.world, player };
    }

    // === ROOM & LOBBY EVENTS ===
    onSafe('room:list', (_payload, cb) => {
      if (typeof cb === 'function') cb({ ok: true, rooms: roomManager.listPublicRooms() });
    });

    onSafe('room:create', (payload, cb) => {
      const now = Date.now();
      if (now - lastCreateAt < 1200) {
        return typeof cb === 'function' && cb({ ok: false, error: 'Please wait a moment before creating another room.' });
      }
      lastCreateAt = now;
      const res = roomManager.createRoom(user, socket, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    onSafe('room:join', (payload, cb) => {
      const res = roomManager.joinRoom(user, socket, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    onSafe('room:start', (_payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.startRoom(room.code, user.id);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('room:settings', (payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.updateRoomSettings(room.code, user.id, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    onSafe('room:kick', (payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.kickMember(room.code, user.id, payload?.userId);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('room:leave', (_payload, cb) => {
      roomManager.leaveRoom(socket);
      if (typeof cb === 'function') cb({ ok: true });
    });

    // === MOVEMENT INPUT ===
    onSafe('player:input', (payload) => {
      const ctx = activeContext();
      if (!ctx) return;
      ctx.world.setPlayerInput(ctx.player, payload);
    });

    onSafe('player:toggleMount', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const force = typeof payload?.mounted === 'boolean' ? payload.mounted : null;
      const res = ctx.world.toggleMount(ctx.player, force);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('creature:tame', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.monsterSystem.tameCreature(ctx.player, String(payload?.uid || ''), Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === COMBAT & RESOURCE GATHERING ===
    onSafe('player:attack', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.combatSystem.playerAttack(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    onSafe('player:skill', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.combatSystem.useClassSkill(ctx.player, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    onSafe('resource:gather', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.resourceSystem.gatherNode(ctx.player, payload?.nodeUid, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    onSafe('resource:collectWater', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.resourceSystem.collectWater(ctx.player, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === INVENTORY & CRAFTING ===
    onSafe('inventory:move', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.moveSlot(ctx.player, payload?.fromIndex, payload?.toIndex);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('inventory:use', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.useSlot(ctx.player, payload?.slotIndex);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('inventory:unequip', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.unequip(ctx.player, payload?.equipSlot);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('inventory:sort', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.sortBackpack(ctx.player);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('inventory:split', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.splitSlot(ctx.player, payload?.slotIndex);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('inventory:drop', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const now = Date.now();
      if (now - lastDropAt < 200) {
        return typeof cb === 'function' && cb({ ok: false, error: 'Slow down dropping items.' });
      }
      lastDropAt = now;
      const res = ctx.world.inventorySystem.dropSlot(ctx.player, payload?.slotIndex, Boolean(payload?.dropAll));
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('player:respawn', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const p = ctx.player;
      const now = Date.now();
      if (!p.alive) {
        if (p.respawnAt && now < p.respawnAt) {
          const waitSec = Math.ceil((p.respawnAt - now) / 1000);
          return typeof cb === 'function' && cb({ ok: false, error: `Respawning in ${waitSec}s...` });
        }
        ctx.world.combatSystem.respawnPlayer(p);
        return typeof cb === 'function' && cb({ ok: true, message: 'Respawned safely at shelter!' });
      }
      // Prevent infinite full-heal exploit while alive: 30s cooldown + shelter return WITHOUT free HP/Stamina heal!
      if (p.lastManualRespawnAt && now - p.lastManualRespawnAt < 30000) {
        const waitSec = Math.ceil((30000 - (now - p.lastManualRespawnAt)) / 1000);
        return typeof cb === 'function' && cb({ ok: false, error: `Shelter return cooldown (${waitSec}s).` });
      }
      p.lastManualRespawnAt = now;
      p.mounted = false;
      p.x = WORLD_PIXEL_SIZE / 2;
      p.y = WORLD_PIXEL_SIZE / 2;
      p.currentBiome = 'green_forest';
      ctx.world._streamNearbyChunksForPlayer(p);
      ctx.world.savePlayerAsync(p);
      ctx.world.emitRoomEvent('player:respawned', { playerId: p.id, x: p.x, y: p.y });
      if (typeof cb === 'function') cb({ ok: true, message: 'Returned safely to Central Shelter.' });
    });

    onSafe('world:leaderboard', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, entries: [] });
      if (typeof cb === 'function') cb({ ok: true, entries: ctx.world.getLeaderboard() });
    });

    onSafe('crafting:craft', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.craftingSystem.craft(ctx.player, payload?.recipeId);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('shop:trade', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (!ctx.player.alive) return typeof cb === 'function' && cb({ ok: false, error: 'Cannot trade while defeated.' });
      const mode = payload?.mode === 'sell' ? 'sell' : 'buy';
      const itemId = String(payload?.itemId || '');
      const qty = Math.max(1, Math.min(20, Math.floor(Number(payload?.qty) || 1)));
      const inv = ctx.world.inventorySystem;

      if (mode === 'buy') {
        if (!Object.hasOwn(SHOP_PRICES.buy, itemId)) {
          return typeof cb === 'function' && cb({ ok: false, error: 'Item not available in shop.' });
        }
        const unitCost = SHOP_PRICES.buy[itemId];
        const totalCost = unitCost * qty;
        if (!inv.hasItems(ctx.player, { gold_ore: totalCost })) {
          return typeof cb === 'function' && cb({ ok: false, error: `Need ${totalCost} Gold Ore.` });
        }
        inv.consumeItems(ctx.player, { gold_ore: totalCost });
        const added = inv.addItem(ctx.player, itemId, qty);
        if (added <= 0) {
          inv.addItem(ctx.player, 'gold_ore', totalCost);
          return typeof cb === 'function' && cb({ ok: false, error: 'Backpack is full!' });
        }
        const actualCost = added * unitCost;
        if (added < qty) {
          inv.addItem(ctx.player, 'gold_ore', (qty - added) * unitCost);
        }
        ctx.world.emitPlayerInventory(ctx.player);
        ctx.world.savePlayerAsync(ctx.player);
        return typeof cb === 'function' && cb({ ok: true, message: `Bought ${added}× ${itemId.replace(/_/g, ' ')} for ${actualCost} Gold!` });
      }

      if (!Object.hasOwn(SHOP_PRICES.sell, itemId)) {
        return typeof cb === 'function' && cb({ ok: false, error: 'Merchant does not buy this item.' });
      }
      const sellSpec = SHOP_PRICES.sell[itemId];
      const needQty = sellSpec.per * qty;
      const gainGold = sellSpec.gold * qty;
      if (!inv.hasItems(ctx.player, { [itemId]: needQty })) {
        return typeof cb === 'function' && cb({ ok: false, error: `Need ${needQty}× ${itemId.replace(/_/g, ' ')}.` });
      }
      inv.consumeItems(ctx.player, { [itemId]: needQty });
      const addedGold = inv.addItem(ctx.player, 'gold_ore', gainGold);
      if (addedGold < gainGold) {
        // Rollback full trade if backpack cannot fit gold payout
        if (addedGold > 0) inv.removeItem(ctx.player, 'gold_ore', addedGold);
        inv.addItem(ctx.player, itemId, needQty);
        return typeof cb === 'function' && cb({ ok: false, error: 'Backpack is full — free 1 slot for Gold Ore!' });
      }
      ctx.world.emitPlayerInventory(ctx.player);
      ctx.world.savePlayerAsync(ctx.player);
      return typeof cb === 'function' && cb({ ok: true, message: `Sold ${needQty}× ${itemId.replace(/_/g, ' ')} for +${gainGold} Gold!` });
    });

    // === BUILDING & TOWER DEFENSE ===
    onSafe('building:place', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.buildingSystem.placeBuilding(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    onSafe('building:upgrade', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.upgradeBuilding(ctx.player, payload?.uid);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('building:repair', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.repairBuilding(ctx.player, payload?.uid);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('building:demolish', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const isHost = ctx.room.hostUserId === user.id;
      const res = ctx.world.buildingSystem.demolishBuilding(ctx.player, payload?.uid, isHost);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('tower:setMode', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.setTowerTargetMode(ctx.player, payload?.uid, payload?.mode);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('storage:transfer', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.transferStorage(ctx.player, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    onSafe('farm:harvest', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.harvestFarm(ctx.player, payload?.uid, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === QUESTS & SAVE ===
    onSafe('quest:claim', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.questSystem.claimReward(ctx.player, payload?.questCode);
      if (typeof cb === 'function') cb(res);
    });

    onSafe('game:save', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const now = Date.now();
      if (now - lastSaveAt < 3500) {
        return typeof cb === 'function' && cb({ ok: true, message: 'Progress recently saved.' });
      }
      lastSaveAt = now;
      ctx.world.saveWorldState();
      if (typeof cb === 'function') cb({ ok: true, message: 'World & character progress saved!' });
    });

    onSafe('world:fastTravel', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.fastTravelPlayer(ctx.player, String(payload?.waystoneId || ''));
      if (typeof cb === 'function') cb(res);
    });

    socket.on('world:requestChunks', () => {
      const ctx = activeContext();
      if (!ctx) return;
      ctx.world.resendNearbyChunksForPlayer(ctx.player);
    });

    // === MULTIPLAYER CHAT & UTILITY COMMANDS ===
    onSafe('chat:send', (payload, cb) => {
      const now = Date.now();
      if (now - lastChatAt < 350) {
        return typeof cb === 'function' && cb({ ok: false, error: 'Slow down chat messages.' });
      }
      lastChatAt = now;

      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });

      const text = String(payload?.text || '').trim().slice(0, 220);
      if (!text) return typeof cb === 'function' && cb({ ok: false, error: 'Empty message.' });

      const member = room.members.get(user.id);
      const senderName = member?.displayName || user.username;

      // Utility slash commands
      if (text.startsWith('/') && room.world) {
        const player = room.world.getPlayerBySocket(socket.id);
        const [cmd, arg] = text.split(/\s+/);
        if (cmd === '/help') {
          socket.emit('chat:message', {
            system: true,
            text: 'Commands: /mount, /unstuck, /save, /wave [1-4], /time pagi|siang|sore|malam, /dayspeed [sec], /weather clear|rain|snow|fog, /boss (host)'
          });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/mount' && player) {
          const res = room.world.toggleMount(player);
          socket.emit('chat:message', { system: true, text: res.ok ? res.message : res.error });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/wave' && room.hostUserId === user.id) {
          const lanes = arg ? Math.max(1, Math.min(4, Number(arg) || 1)) : null;
          const res = room.world.monsterSystem.triggerWaveAssault({ portalCount: lanes });
          socket.emit('chat:message', {
            system: true,
            text: res.ok
              ? `Triggered Wave #${res.waveNumber} (${res.totalIncoming} raiders from ${res.lanes.join(', ')})!`
              : res.error
          });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/unstuck' && player) {
          if (!player.alive) {
            socket.emit('chat:message', { system: true, text: 'Wait for respawn while defeated.' });
            return typeof cb === 'function' && cb({ ok: true });
          }
          if (player.lastManualRespawnAt && now - player.lastManualRespawnAt < 30000) {
            const waitSec = Math.ceil((30000 - (now - player.lastManualRespawnAt)) / 1000);
            socket.emit('chat:message', { system: true, text: `Unstuck cooldown (${waitSec}s remaining).` });
            return typeof cb === 'function' && cb({ ok: true });
          }
          player.lastManualRespawnAt = now;
          player.x = WORLD_PIXEL_SIZE / 2;
          player.y = WORLD_PIXEL_SIZE / 2;
          player.mounted = false;
          player.currentBiome = 'green_forest';
          room.world._streamNearbyChunksForPlayer(player);
          room.world.savePlayerAsync(player);
          socket.emit('chat:message', { system: true, text: 'Returned safely to the Central Base (512, 512).' });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/save') {
          if (now - lastSaveAt < 3500) {
            socket.emit('chat:message', { system: true, text: 'World was already saved a moment ago.' });
            return typeof cb === 'function' && cb({ ok: true });
          }
          lastSaveAt = now;
          room.world.saveWorldState();
          socket.emit('chat:message', { system: true, text: 'World and inventory saved to SQLite.' });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/time' && room.hostUserId === user.id) {
          const t = String(arg || '').toLowerCase();
          if (t === 'pagi' || t === 'dawn' || t === 'morning') room.world.survivalSystem.timeOfDay = 0.25;
          else if (t === 'siang' || t === 'day') room.world.survivalSystem.timeOfDay = 0.46;
          else if (t === 'sore' || t === 'dusk') room.world.survivalSystem.timeOfDay = 0.72;
          else if (t === 'malam' || t === 'night') room.world.survivalSystem.timeOfDay = 0.84;
          io.to(room.code).emit('chat:message', { system: true, text: `Host changed time to ${t || 'siang'} (${room.world.survivalSystem.getTimeLabel()}).` });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/dayspeed' && room.hostUserId === user.id) {
          const sec = Math.max(60, Math.min(3600, Math.floor(Number(arg) || 1440)));
          room.settings.dayLengthSec = sec;
          room.world.survivalSystem.dayLengthSec = sec;
          const mins = Math.round(sec / 60);
          io.to(room.code).emit('chat:message', { system: true, text: `Host set day duration to ${sec}s (~${mins} menit per hari).` });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/weather' && room.hostUserId === user.id) {
          if (['clear', 'rain', 'snow', 'sandstorm', 'fog'].includes(arg)) {
            room.world.survivalSystem.weather = arg;
            io.to(room.code).emit('world:weather', { weather: arg });
            io.to(room.code).emit('chat:message', { system: true, text: `Host set weather to ${arg}.` });
          }
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/boss' && room.hostUserId === user.id && player) {
          const res = room.world.monsterSystem.summonBiomeBossNear(player);
          io.to(room.code).emit('chat:message', { system: true, text: res.message });
          return typeof cb === 'function' && cb({ ok: true });
        }
      }

      io.to(room.code).emit('chat:message', {
        sender: senderName,
        userId: user.id,
        text,
        timestamp: now
      });
      if (typeof cb === 'function') cb({ ok: true });
    });

    socket.on('disconnect', () => {
      try {
        roomManager.leaveRoom(socket);
      } catch (err) {
        console.error('[Socket:disconnect] Error:', err?.message || err);
      }
    });
  });
}

module.exports = registerSocketHandlers;
