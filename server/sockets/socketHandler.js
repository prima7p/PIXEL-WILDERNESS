const { verifySessionToken } = require('../middleware/auth');
const { WORLD_PIXEL_SIZE, TILE_SIZE } = require('../config/gameConfig');
const ITEMS = require('../config/items');

/**
 * Registers all Socket.IO multiplayer event handlers with strict authentication
 * and server-side validation.
 */
function registerSocketHandlers(io, roomManager, repo, adminService = null) {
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
    if (user.banned) {
      return next(new Error('USER_BANNED'));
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

    // === COMBAT, CLASS SKILLS, PERKS & RESOURCE GATHERING ===
    socket.on('player:attack', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.combatSystem.playerAttack(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('player:skill', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.combatSystem.useClassSkill(ctx.player, payload || {}, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('perk:choose', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.combatSystem.choosePerk(ctx.player, payload?.perkId);
      if (typeof cb === 'function') cb(res);
    });

    socket.on('resource:gather', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.resourceSystem.gatherNode(ctx.player, payload?.nodeUid, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('resource:collectWater', (_payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.resourceSystem.collectWater(ctx.player, Date.now());
      if (typeof cb === 'function') cb(res);
    });

    socket.on('landmark:interact', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.interactLandmark(ctx.player, payload?.landmarkId, Date.now());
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

    socket.on('crafting:craft', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
      const res = ctx.world.craftingSystem.craft(ctx.player, payload?.recipeId);
      if (typeof cb === 'function') cb(res);
    });

    // === BUILDING & TOWER DEFENSE ===
    socket.on('building:place', (payload, cb) => {
      const ctx = activeContext();
      if (!ctx) return typeof cb === 'function' && cb({ ok: false, error: 'Not in world.' });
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

    // === MULTIPLAYER CHAT & UTILITY COMMANDS ===
    socket.on('chat:send', (payload, cb) => {
      const now = Date.now();
      if (now - lastChatAt < 350) {
        return typeof cb === 'function' && cb({ ok: false, error: 'Slow down chat messages.' });
      }
      lastChatAt = now;

      const room = roomManager.getRoomBySocket(socket.id);
      if (!room) return typeof cb === 'function' && cb({ ok: false, error: 'Not in a room.' });

      // Live mute enforcement from SQLite
      const freshUser = repo.findUserById(user.id);
      if (freshUser && Number(freshUser.muted_until) > now) {
        const remMin = Math.max(1, Math.ceil((Number(freshUser.muted_until) - now) / 60000));
        return typeof cb === 'function' && cb({ ok: false, error: `You are muted for ${remMin} more minute(s).` });
      }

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
            text: 'Commands: /unstuck, /save, /time day|night (host), /bloodmoon (host), /weather clear|rain|snow|fog (host), /boss (host)'
          });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/unstuck' && player) {
          player.x = WORLD_PIXEL_SIZE / 2;
          player.y = WORLD_PIXEL_SIZE / 2;
          socket.emit('chat:message', { system: true, text: 'Returned safely to the Green Forest spawn plaza.' });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/save') {
          room.world.saveWorldState();
          socket.emit('chat:message', { system: true, text: 'World and inventory saved to SQLite.' });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/time' && room.hostUserId === user.id) {
          if (arg === 'night') room.world.survivalSystem.timeOfDay = 0.76;
          else if (arg === 'day') {
            room.world.survivalSystem.timeOfDay = 0.32;
            room.world.survivalSystem.bloodMoonOverride = false;
          }
          io.to(room.code).emit('chat:message', { system: true, text: `Host changed time to ${arg || 'day'}.` });
          return typeof cb === 'function' && cb({ ok: true });
        }
        if (cmd === '/bloodmoon' && room.hostUserId === user.id) {
          room.world.survivalSystem.triggerBloodMoon();
          room.world.monsterSystem._spawnNightWave(true);
          io.to(room.code).emit('chat:message', { system: true, text: 'Host summoned a BLOOD MOON siege!' });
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

    // === IN-GAME GM / ADMIN SANDBOX ACTIONS (STRICT SERVER AUTHORIZATION) ===
    socket.on('admin:action', (payload, cb) => {
      const reply = (res) => typeof cb === 'function' && cb(res);
      const ctx = activeContext();
      if (!ctx) return reply({ ok: false, error: 'Must be inside an active world.' });

      const freshUser = repo.findUserById(user.id);
      const isServerAdmin = freshUser && (freshUser.role || 'player') === 'admin';
      const isRoomHost = ctx.room.hostUserId === user.id;
      if (!isServerAdmin && !isRoomHost) {
        return reply({ ok: false, error: 'GM Panel requires Room Host or Server Admin role.' });
      }

      const { room, world, player } = ctx;
      const action = String(payload?.action || '');
      const logGm = (act, target = room.code, details = '') => {
        repo.addAuditLog({
          actorUserId: user.id,
          actorName: freshUser?.username || user.username,
          category: 'gm',
          action: act,
          target,
          details
        });
      };

      if (action === 'set_time') {
        const preset = payload?.preset;
        if (preset === 'day') {
          world.survivalSystem.timeOfDay = 0.34;
          world.survivalSystem.bloodMoonOverride = false;
        } else if (preset === 'dusk') {
          world.survivalSystem.timeOfDay = 0.68;
        } else if (preset === 'night') {
          world.survivalSystem.timeOfDay = 0.78;
        } else {
          return reply({ ok: false, error: 'Invalid time preset.' });
        }
        io.to(room.code).emit('chat:message', { system: true, text: `[GM] ${player.name} set time to ${preset.toUpperCase()}.` });
        logGm('GM_SET_TIME', room.code, preset);
        return reply({ ok: true, message: `Time set to ${preset.toUpperCase()}!` });
      }

      if (action === 'set_weather') {
        const w = String(payload?.weather || '');
        if (!['clear', 'rain', 'snow', 'sandstorm', 'fog'].includes(w)) {
          return reply({ ok: false, error: 'Invalid weather type.' });
        }
        world.survivalSystem.weather = w;
        io.to(room.code).emit('world:weather', { weather: w });
        io.to(room.code).emit('chat:message', { system: true, text: `[GM] ${player.name} set weather to ${w.toUpperCase()}.` });
        logGm('GM_SET_WEATHER', room.code, w);
        return reply({ ok: true, message: `Weather set to ${w.toUpperCase()}!` });
      }

      if (action === 'trigger_bloodmoon') {
        world.survivalSystem.triggerBloodMoon();
        world.monsterSystem._spawnNightWave(true);
        logGm('GM_BLOODMOON', room.code, 'Triggered Blood Moon siege');
        return reply({ ok: true, message: 'BLOOD MOON siege unleashed!' });
      }

      if (action === 'spawn_wave') {
        world.monsterSystem._spawnNightWave(world.survivalSystem.isBloodMoon());
        logGm('GM_SPAWN_WAVE', room.code, 'Spawned raid wave');
        return reply({ ok: true, message: 'Spawned an incoming raid wave!' });
      }

      if (action === 'summon_boss') {
        const res = world.monsterSystem.summonBiomeBossNear(player, payload?.bossType || null);
        if (res.ok) logGm('GM_SUMMON_BOSS', room.code, payload?.bossType || 'nearest');
        return reply(res);
      }

      if (action === 'clear_monsters') {
        const removed = world.monsterSystem.clearRegularMonsters();
        io.to(room.code).emit('chat:message', { system: true, text: `[GM] ${player.name} cleared ${removed} monsters.` });
        logGm('GM_CLEAR_MONSTERS', room.code, `${removed} removed`);
        return reply({ ok: true, removed, message: `Cleared ${removed} non-boss monsters!` });
      }

      if (action === 'broadcast') {
        const text = String(payload?.text || '').trim().slice(0, 200);
        const type = ['info', 'success', 'warning', 'danger'].includes(payload?.type) ? payload.type : 'warning';
        if (!text) return reply({ ok: false, error: 'Announcement text is empty.' });
        io.to(room.code).emit('world:announcement', { text: `[GM] ${text}`, type });
        io.to(room.code).emit('chat:message', { system: true, text: `[GM BROADCAST] ${text}` });
        logGm('GM_BROADCAST', room.code, text);
        return reply({ ok: true, message: 'Announcement broadcasted!' });
      }

      if (action === 'toggle_gm') {
        const flag = String(payload?.flag || '');
        if (!['godMode', 'freeBuild', 'noCooldown'].includes(flag)) {
          return reply({ ok: false, error: 'Invalid GM flag.' });
        }
        if (!player.gm) player.gm = { godMode: false, freeBuild: false, noCooldown: false };
        player.gm[flag] = !player.gm[flag];
        if (flag === 'godMode' && player.gm.godMode) {
          player.hp = player.maxHp;
          player.stamina = player.maxStamina;
          player.hunger = player.maxHunger;
          player.thirst = player.maxThirst;
          player.poisonUntil = 0;
        }
        if (flag === 'noCooldown' && player.gm.noCooldown) {
          player.skillCooldownUntil = 0;
        }
        logGm('GM_TOGGLE', player.name, `${flag}=${player.gm[flag]}`);
        return reply({ ok: true, gm: player.gm, message: `${flag}: ${player.gm[flag] ? 'ON' : 'OFF'}` });
      }

      if (action === 'give_item') {
        const itemId = String(payload?.itemId || '');
        const qty = Math.max(1, Math.min(99, Number(payload?.quantity) || 1));
        if (!ITEMS[itemId]) return reply({ ok: false, error: `Unknown item: ${itemId}` });
        const target = payload?.targetPlayerId ? world.players.get(Number(payload.targetPlayerId)) : player;
        if (!target) return reply({ ok: false, error: 'Target player not found.' });
        world.inventorySystem.addItem(target, itemId, qty);
        world.emitPlayerInventory(target);
        world.savePlayerAsync(target);
        logGm('GM_GIVE_ITEM', target.name, `${itemId} x${qty}`);
        return reply({ ok: true, message: `Gave ${qty}x ${ITEMS[itemId].name} to ${target.name}!` });
      }

      if (action === 'give_pack') {
        const pack = String(payload?.pack || 'materials');
        const bundles = {
          materials: [['wood', 99], ['stone', 99], ['iron_ore', 99], ['gold_ore', 99], ['crystal', 99], ['coal', 99], ['fiber', 99], ['slime_gel', 99], ['rare_material', 20]],
          towers: [['archer_tower', 2], ['cannon_tower', 2], ['magic_tower', 2], ['ice_tower', 2], ['fire_tower', 2], ['tesla_tower', 2], ['venom_tower', 2], ['ballista_tower', 2], ['aura_tower', 2], ['solar_tower', 2]],
          gear: [['dragon_blade', 1], ['iron_armor', 1], ['pickaxe', 1], ['axe', 1], ['healing_potion', 10], ['cooked_meat', 10]]
        };
        const list = bundles[pack];
        if (!list) return reply({ ok: false, error: 'Unknown starter pack.' });
        for (const [id, qty] of list) {
          world.inventorySystem.addItem(player, id, qty);
        }
        world.emitPlayerInventory(player);
        world.savePlayerAsync(player);
        logGm('GM_GIVE_PACK', player.name, pack);
        return reply({ ok: true, message: `Granted ${pack.toUpperCase()} bundle!` });
      }

      if (action === 'level_up') {
        const target = payload?.targetPlayerId ? world.players.get(Number(payload.targetPlayerId)) : player;
        if (!target) return reply({ ok: false, error: 'Target player not found.' });
        const needed = world.combatSystem.xpNeededForLevel(target.level) - target.xp;
        world.combatSystem.awardXp(target, Math.max(needed, 50));
        logGm('GM_LEVEL_UP', target.name, `Now Lv.${target.level}`);
        return reply({ ok: true, level: target.level, message: `${target.name} leveled up to Lv.${target.level}!` });
      }

      if (action === 'heal_player') {
        const target = payload?.targetPlayerId ? world.players.get(Number(payload.targetPlayerId)) : player;
        if (!target) return reply({ ok: false, error: 'Target player not found.' });
        if (!target.alive) world.combatSystem.respawnPlayer(target);
        target.hp = target.maxHp;
        target.stamina = target.maxStamina;
        target.hunger = target.maxHunger;
        target.thirst = target.maxThirst;
        target.poisonUntil = 0;
        world.emitRoomEvent('vfx:heal', { x: target.x, y: target.y, amount: target.maxHp });
        logGm('GM_HEAL', target.name, 'Full vitals restored');
        return reply({ ok: true, message: `Restored ${target.name} to full health & vitals!` });
      }

      if (action === 'teleport') {
        const preset = String(payload?.preset || 'spawn');
        let tx = WORLD_PIXEL_SIZE / 2;
        let ty = WORLD_PIXEL_SIZE / 2;
        let label = 'Spawn Plaza';

        if (preset === 'core') {
          const core = world.buildingSystem.getBaseCore();
          if (!core) return reply({ ok: false, error: 'No Sanctuary Core placed yet.' });
          tx = core.x;
          ty = core.y + 44;
          label = 'Sanctuary Core';
        } else if (preset === 'biome') {
          const biomeCoords = {
            green_forest: [80, 80, 'Green Forest'],
            snow_mountain: [36, 36, 'Snow Mountain'],
            desert: [36, 124, 'Desert & Oasis'],
            dark_swamp: [124, 124, 'Dark Swamp'],
            ancient_dungeon: [124, 36, 'Ancient Dungeon']
          };
          const bc = biomeCoords[payload?.key];
          if (!bc) return reply({ ok: false, error: 'Unknown biome destination.' });
          tx = bc[0] * TILE_SIZE + 16;
          ty = bc[1] * TILE_SIZE + 16;
          label = bc[2];
        } else if (preset === 'landmark') {
          const lm = world.generator.titanLandmarks.find((l) => l.id === payload?.key) || world.generator.titanLandmarks[0];
          tx = lm.tileX * TILE_SIZE + 16;
          ty = lm.tileY * TILE_SIZE + 16;
          label = lm.name;
        } else if (preset === 'boss') {
          const sh = world.generator.bossShrines.find((s) => s.bossType === payload?.key) || world.generator.bossShrines[0];
          tx = sh.x;
          ty = sh.y + 64;
          label = `${sh.biome.replace(/_/g, ' ')} Boss Shrine`;
        } else if (preset === 'player') {
          const target = world.players.get(Number(payload?.targetPlayerId));
          if (!target) return reply({ ok: false, error: 'Target player not found.' });
          tx = target.x + 28;
          ty = target.y;
          label = target.name;
        }

        player.x = Math.max(64, Math.min(WORLD_PIXEL_SIZE - 64, tx));
        player.y = Math.max(64, Math.min(WORLD_PIXEL_SIZE - 64, ty));
        player.sentChunks.clear();
        world._streamNearbyChunksForPlayer(player);
        logGm('GM_TELEPORT', player.name, label);
        return reply({ ok: true, x: player.x, y: player.y, message: `Warped to ${label}!` });
      }

      if (action === 'summon_player') {
        const target = world.players.get(Number(payload?.targetPlayerId));
        if (!target) return reply({ ok: false, error: 'Target player not found.' });
        target.x = Math.max(64, Math.min(WORLD_PIXEL_SIZE - 64, player.x + 32));
        target.y = Math.max(64, Math.min(WORLD_PIXEL_SIZE - 64, player.y));
        target.sentChunks.clear();
        world._streamNearbyChunksForPlayer(target);
        logGm('GM_SUMMON_PLAYER', target.name, `Summoned to ${player.name}`);
        return reply({ ok: true, message: `Summoned ${target.name} to your location!` });
      }

      if (action === 'mute_player') {
        const targetUserId = Number(payload?.targetUserId);
        const minutes = Math.max(0, Math.min(1440, Number(payload?.minutes) || 0));
        if (!targetUserId || targetUserId === user.id) return reply({ ok: false, error: 'Invalid target user.' });
        const targetUser = repo.findUserById(targetUserId);
        if (!targetUser) return reply({ ok: false, error: 'User not found.' });
        repo.setUserMute(targetUserId, minutes > 0 ? Date.now() + minutes * 60000 : 0);
        logGm(minutes > 0 ? 'GM_MUTE' : 'GM_UNMUTE', targetUser.username, `${minutes} min`);
        return reply({ ok: true, message: minutes > 0 ? `Muted ${targetUser.username} for ${minutes}m.` : `Unmuted ${targetUser.username}.` });
      }

      if (action === 'kick_player') {
        const targetUserId = Number(payload?.targetUserId);
        if (!targetUserId || targetUserId === user.id) return reply({ ok: false, error: 'Cannot kick yourself.' });
        const res = roomManager.kickMember(room.code, room.hostUserId, targetUserId);
        if (res.ok) logGm('GM_KICK', `user#${targetUserId}`, room.code);
        return reply(res);
      }

      if (action === 'ban_player') {
        if (!isServerAdmin) return reply({ ok: false, error: 'Only Server Admins can ban accounts.' });
        const targetUserId = Number(payload?.targetUserId);
        if (!targetUserId || targetUserId === user.id) return reply({ ok: false, error: 'Cannot ban yourself.' });
        const targetUser = repo.findUserById(targetUserId);
        if (!targetUser) return reply({ ok: false, error: 'User not found.' });
        const reason = String(payload?.reason || 'Banned in-game by Admin').slice(0, 120);
        repo.setUserBan(targetUserId, true, reason);
        adminService?.disconnectUserSockets(targetUserId, `Banned: ${reason}`);
        logGm('GM_BAN', targetUser.username, reason);
        return reply({ ok: true, message: `Banned ${targetUser.username}!` });
      }

      if (action === 'room_lock') {
        room.locked = Boolean(payload?.locked);
        roomManager.broadcastRoomState(room);
        logGm('GM_ROOM_LOCK', room.code, `locked=${room.locked}`);
        return reply({ ok: true, locked: room.locked, message: room.locked ? 'Room LOCKED.' : 'Room UNLOCKED.' });
      }

      if (action === 'set_difficulty') {
        const diff = String(payload?.difficulty || '');
        if (!['easy', 'normal', 'hard'].includes(diff)) return reply({ ok: false, error: 'Invalid difficulty.' });
        room.settings.difficulty = diff;
        world.settings.difficulty = diff;
        roomManager.broadcastRoomState(room);
        logGm('GM_DIFFICULTY', room.code, diff);
        return reply({ ok: true, difficulty: diff, message: `Difficulty set to ${diff.toUpperCase()}!` });
      }

      return reply({ ok: false, error: `Unknown GM action: ${action}` });
    });

    socket.on('disconnect', () => {
      roomManager.leaveRoom(socket);
    });
  });
}

module.exports = registerSocketHandlers;
