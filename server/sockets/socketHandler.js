const { verifySessionToken } = require('../middleware/auth');
const { WORLD_PIXEL_SIZE } = require('../config/gameConfig');

/**
 * Registers all Socket.IO multiplayer event handlers with strict authentication
 * and server-side validation.
 */
function registerSocketHandlers(io, roomManager, repo) {
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.query?.token;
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

    // Helper for safely grabbing active world + player
    function activeContext() {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room || !room.world) return null;
      const player = room.world.getPlayerBySocket(socket.id);
      if (!player) return null;
      return { room, world: room.world, player };
    }

    // === ROOM & LOBBY EVENTS ===
    socket.on('room:list', (_payload, cb) => {
      if (typeof cb === 'function') cb({ ok: true, rooms: roomManager.listPublicRooms() });
    });

    socket.on('room:create', (payload, cb) => {
      const res = roomManager.createRoom(user, socket, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    socket.on('room:join', (payload, cb) => {
      const res = roomManager.joinRoom(user, socket, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    socket.on('room:start', (_payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.startRoom(room.code, user.id);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('room:settings', (payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.updateRoomSettings(room.code, user.id, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    socket.on('room:kick', (payload, cb) => {
      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });
      const res = roomManager.kickMember(room.code, user.id, payload?.userId);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('room:leave', (_payload, cb) => {
      roomManager.leaveRoom(socket);
      if (typeof cb === 'function') cb({ ok: true });
    });

    // === MOVEMENT INPUT ===
    socket.on('player:input', (payload) => {
      const ctx = activeContext();
      if (!ctx) return;
      ctx.world.setPlayerInput(ctx.player, payload);
    });

    socket.on('player:toggleMount', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const force = typeof payload?.mounted === 'boolean' ? payload.mounted : null;
      const res = ctx.world.toggleMount(ctx.player, force);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('creature:tame', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.monsterSystem.tameCreature(ctx.player, String(payload?.uid || ''), Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === COMBAT & RESOURCE GATHERING ===
    socket.on('player:attack', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.combatSystem.playerAttack(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('resource:gather', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.resourceSystem.gatherNode(ctx.player, payload?.nodeUid, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('resource:collectWater', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.resourceSystem.collectWater(ctx.player, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === INVENTORY & CRAFTING ===
    socket.on('inventory:move', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.moveSlot(ctx.player, payload?.fromIndex, payload?.toIndex);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('inventory:use', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.useSlot(ctx.player, payload?.slotIndex);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('inventory:unequip', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.unequip(ctx.player, payload?.equipSlot);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('inventory:sort', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.inventorySystem.sortBackpack(ctx.player);
      if (res.ok) ctx.world.emitPlayerInventory(ctx.player);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('crafting:craft', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.craftingSystem.craft(ctx.player, payload?.recipeId);
      if (typeof cb === 'function') cb(res);
    });

    // === WILDERNESS MERCHANT SHOP (SERVER-AUTHORITATIVE BUY / SELL) ===
    const SHOP_PRICES = {
      buy: {
        healing_potion: 2,
        cooked_meat: 1,
        water_flask: 1,
        iron_ore: 2,
        crystal: 4,
        iron_sword: 6,
        iron_armor: 8,
        boss_summon_orb: 10
      },
      sell: {
        wood: { per: 5, gold: 1 },
        stone: { per: 5, gold: 1 },
        slime_gel: { per: 2, gold: 1 },
        iron_ore: { per: 2, gold: 1 },
        crystal: { per: 1, gold: 2 }
      }
    };

    socket.on('shop:trade', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const mode = payload?.mode === 'sell' ? 'sell' : 'buy';
      const itemId = String(payload?.itemId || '');
      const qty = Math.max(1, Math.min(20, Math.floor(Number(payload?.qty) || 1)));
      const inv = ctx.world.inventorySystem;

      if (mode === 'buy') {
        const unitCost = SHOP_PRICES.buy[itemId];
        if (!unitCost) return typeof cb === 'function' && cb({ ok: false, error: 'Item not available in shop.' });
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
        ctx.world.emitPlayerInventory(ctx.player);
        return typeof cb === 'function' && cb({ ok: true, message: `Bought ${added}× ${itemId.replace(/_/g, ' ')} for ${totalCost} Gold!` });
      }

      const sellSpec = SHOP_PRICES.sell[itemId];
      if (!sellSpec) return typeof cb === 'function' && cb({ ok: false, error: 'Merchant does not buy this item.' });
      const needQty = sellSpec.per * qty;
      const gainGold = sellSpec.gold * qty;
      if (!inv.hasItems(ctx.player, { [itemId]: needQty })) {
        return typeof cb === 'function' && cb({ ok: false, error: `Need ${needQty}× ${itemId.replace(/_/g, ' ')}.` });
      }
      inv.consumeItems(ctx.player, { [itemId]: needQty });
      inv.addItem(ctx.player, 'gold_ore', gainGold);
      ctx.world.emitPlayerInventory(ctx.player);
      return typeof cb === 'function' && cb({ ok: true, message: `Sold ${needQty}× ${itemId.replace(/_/g, ' ')} for +${gainGold} Gold!` });
    });

    // === BUILDING & TOWER DEFENSE ===
    socket.on('building:place', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      if (ctx.player.mounted) ctx.player.mounted = false;
      const res = ctx.world.buildingSystem.placeBuilding(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('building:upgrade', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.upgradeBuilding(ctx.player, payload?.uid);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('building:repair', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.repairBuilding(ctx.player, payload?.uid);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('building:demolish', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const isHost = ctx.room.hostUserId === user.id;
      const res = ctx.world.buildingSystem.demolishBuilding(ctx.player, payload?.uid, isHost);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('tower:setMode', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.setTowerTargetMode(ctx.player, payload?.uid, payload?.mode);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('storage:transfer', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.transferStorage(ctx.player, payload || {});
      if (typeof cb === 'function') cb(res);
    });

    socket.on('farm:harvest', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.buildingSystem.harvestFarm(ctx.player, payload?.uid, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    // === QUESTS & SAVE ===
    socket.on('quest:claim', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.questSystem.claimReward(ctx.player, payload?.questCode);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('game:save', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      ctx.world.saveWorldState();
      if (typeof cb === 'function') cb({ ok: true, message: 'World & character progress saved!' });
    });

    socket.on('world:fastTravel', (payload, cb) => {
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
    socket.on('chat:send', (payload, cb) => {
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
          player.x = WORLD_PIXEL_SIZE / 2;
          player.y = WORLD_PIXEL_SIZE / 2;
          player.mounted = false;
          player.currentBiome = 'green_forest';
          room.world._streamNearbyChunksForPlayer(player);
          socket.emit('chat:message', { system: true, text: 'Returned safely to the Central Base (512, 512).' });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/save') {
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
          const sec = Math.max(120, Math.min(3600, Number(arg) || 1440));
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
      roomManager.leaveRoom(socket);
    });
  });
}

module.exports = registerSocketHandlers;
