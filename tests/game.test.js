const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { io: ioClient } = require('socket.io-client');
const { createGameServer } = require('../server/server');
const WorldGenerator = require('../server/systems/WorldGenerator');

function connectClient(baseUrl, token) {
  return new Promise((resolve, reject) => {
    const sock = ioClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false
    });
    sock.once('connect', () => resolve(sock));
    sock.once('connect_error', reject);
  });
}

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });
}

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
    socket.once(event, (data) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

async function postJson(baseUrl, urlPath, body, token = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });
  return { status: res.status, data: await res.json() };
}

test('Pixel Wilderness Full End-to-End, Frontend Integrity & 4-Player Multiplayer Suite', async (t) => {
  const server = createGameServer({ dbPath: ':memory:' });
  await new Promise((resolve) => server.httpServer.listen(0, '127.0.0.1', resolve));
  const port = server.httpServer.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  t.after(async () => {
    await server.close();
  });

  await t.test('1. Frontend ES imports and HTML DOM bindings have zero missing references', () => {
    const html = fs.readFileSync(path.resolve(__dirname, '../public/index.html'), 'utf8');
    const htmlIds = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));

    const jsFiles = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.js')) jsFiles.push(full);
      }
    };
    walk(path.resolve(__dirname, '../public/src'));

    const missingImports = [];
    const missingIds = [];
    for (const file of jsFiles) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
        const target = path.resolve(path.dirname(file), m[1]);
        if (!fs.existsSync(target)) missingImports.push(`${path.basename(file)} -> ${m[1]}`);
      }
      for (const m of src.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
        if (!htmlIds.has(m[1])) missingIds.push(`${path.basename(file)} -> #${m[1]}`);
      }
    }

    assert.deepEqual(missingImports, [], 'No broken relative ES module imports');
    assert.deepEqual(missingIds, [], 'No missing DOM element IDs in index.html');
  });

  await t.test('2. Deterministic World Generation covers all 5 Biomes and 5 Boss Shrines', () => {
    const genA = new WorldGenerator(777888);
    const genB = new WorldGenerator(777888);
    const overviewA = genA.getOverviewMap();
    const overviewB = genB.getOverviewMap();

    assert.deepEqual(overviewA.biomes, overviewB.biomes, 'Same seed must generate identical worlds');
    const uniqueBiomes = new Set(overviewA.biomes);
    for (const expected of ['green_forest', 'snow_mountain', 'desert', 'dark_swamp', 'ancient_dungeon']) {
      assert.ok(uniqueBiomes.has(expected), `World should include biome ${expected}`);
    }
    assert.equal(genA.bossShrines.length, 5, 'Should define all 5 Biome Boss shrines');
    assert.equal(genA.titanLandmarks.length, 5, 'Should define all 5 128x128 Titan Landmarks');
    for (const lm of genA.titanLandmarks) {
      assert.equal(genA.isSolidTile(lm.tileX, lm.tileY), false, `Titan Landmark ${lm.id} must be walkable`);
    }
    assert.equal(genA.getBiomeAtTile(80, 80), 'green_forest', 'Center spawn must be Green Forest');
    assert.equal(genA.isSolidTile(80, 80), false, 'Center spawn plaza must be walkable');
  });

  let tokens = [];

  await t.test('3. Auth Registration, Password Hashing (no plaintext), and Login for 4 Players', async () => {
    const names = ['HeroAlpha', 'RangerBeta', 'MageGamma', 'BuilderDelta'];
    const classes = ['knight', 'ranger', 'mage', 'builder'];
    for (let i = 0; i < 4; i++) {
      const reg = await postJson(baseUrl, '/api/auth/register', {
        username: names[i],
        password: `secretPass_${i}`,
        characterClass: classes[i],
        skinColor: 'emerald'
      });
      assert.equal(reg.status, 201);
      assert.ok(reg.data.token);
      tokens.push(reg.data.token);
    }

    // Verify password is NEVER stored in plaintext in SQLite
    const rawRow = server.repo.findUserByUsername('HeroAlpha');
    assert.notEqual(rawRow.password_hash, 'secretPass_0');
    assert.ok(rawRow.salt && rawRow.salt.length >= 16);

    // Bad password rejected, good login succeeds
    const badLogin = await postJson(baseUrl, '/api/auth/login', { username: 'HeroAlpha', password: 'wrong' });
    assert.equal(badLogin.status, 401);
    const goodLogin = await postJson(baseUrl, '/api/auth/login', { username: 'HeroAlpha', password: 'secretPass_0' });
    assert.equal(goodLogin.status, 200);
  });

  let sockets = [];
  let roomCode;

  await t.test('4. 4-Player Multiplayer Room Lobby, Max-Player Limit, Host Start, and Snapshot Sync', async () => {
    for (let i = 0; i < 4; i++) {
      sockets.push(await connectClient(baseUrl, tokens[i]));
    }

    const createRes = await emitAck(sockets[0], 'room:create', {
      name: '4-Player Survival Base',
      seed: 424242,
      maxPlayers: 4,
      difficulty: 'normal',
      dayLengthSec: 240
    });
    assert.equal(createRes.ok, true);
    roomCode = createRes.room.code;

    // Players 2, 3, 4 join lobby
    for (let i = 1; i < 4; i++) {
      const joinRes = await emitAck(sockets[i], 'room:join', { roomCode });
      assert.equal(joinRes.ok, true);
      assert.equal(joinRes.room.players.length, i + 1);
    }

    // Non-host cannot start game
    const badStart = await emitAck(sockets[1], 'room:start');
    assert.equal(badStart.ok, false);

    // Host starts game — all 4 receive world:init
    const inits = sockets.map((s) => waitForEvent(s, 'world:init'));
    const startRes = await emitAck(sockets[0], 'room:start');
    assert.equal(startRes.ok, true);
    await Promise.all(inits);

    const snap = await waitForEvent(sockets[3], 'world:snapshot');
    assert.equal(snap.players.length, 4, 'All 4 players must synchronize cleanly with zero duplicates');
  });

  await t.test('5. Anti-Cheat, Inventory Drag-Drop, Storage Chest, Crafting, All 6 Towers, Bosses & Quests', async () => {
    const room = server.roomManager.rooms.get(roomCode);
    const world = room.world;
    const p1 = world.players.get(world.socketToPlayerId.get(sockets[0].id));

    // Anti-cheat movement check rejects teleport speed hack
    assert.equal(world.validateMovementSpeed(p1, p1.x + 1500, p1.y, 0.1), false);
    assert.equal(world.validateMovementSpeed(p1, p1.x + 12, p1.y, 0.1), true);

    // Chat broadcast across room
    const chatWait = waitForEvent(sockets[2], 'chat:message');
    assert.equal((await emitAck(sockets[0], 'chat:send', { text: 'Defend the base!' })).ok, true);
    assert.equal((await chatWait).text, 'Defend the base!');

    // Inventory drag-and-drop move/swap + equip weapon
    assert.equal((await emitAck(sockets[0], 'inventory:move', { fromIndex: 0, toIndex: 10 })).ok, true);
    assert.equal(p1.inventory.slots[10]?.itemId, 'wooden_sword');
    const equipRes = await emitAck(sockets[0], 'inventory:use', { slotIndex: 10 });
    assert.equal(equipRes.ok, true);
    assert.equal(p1.equipment.weapon, 'wooden_sword');

    // Crafting validation: reject without ingredients, succeed with ingredients
    assert.equal((await emitAck(sockets[0], 'crafting:craft', { recipeId: 'craft_dragon_blade' })).ok, false);
    const craftWeapon = await emitAck(sockets[0], 'crafting:craft', { recipeId: 'craft_wooden_sword' });
    assert.equal(craftWeapon.ok, true);

    // Claim completed "craft_weapon" quest reward!
    const claimRes = await emitAck(sockets[0], 'quest:claim', { questCode: 'craft_weapon' });
    assert.equal(claimRes.ok, true);

    // Give P1 materials to test Storage Chest + ALL 6 Tower types (pin at cleared spawn plaza center)
    p1.x = 80 * 32 + 16;
    p1.y = 80 * 32 + 16;
    for (const [id, qty] of [['wood', 90], ['stone', 90], ['iron_ore', 80], ['gold_ore', 60], ['crystal', 80], ['coal', 60], ['fiber', 40]]) {
      world.inventorySystem.addItem(p1, id, qty);
    }

    const gx = Math.floor(p1.x / 32) + 1;
    const gy = Math.floor(p1.y / 32);

    // Place Storage Chest + deposit & withdraw
    const chestRes = await emitAck(sockets[0], 'building:place', { type: 'storage_chest', gridX: gx, gridY: gy });
    assert.equal(chestRes.ok, true);
    // Reject overlapping build
    assert.equal((await emitAck(sockets[0], 'building:place', { type: 'wooden_wall', gridX: gx, gridY: gy })).ok, false);
    // Reject non-owner demolishing
    assert.equal((await emitAck(sockets[1], 'building:demolish', { uid: chestRes.building.uid })).ok, false);

    // Place ALL 6 Defensive Towers
    const allSixTowers = ['archer_tower', 'cannon_tower', 'magic_tower', 'ice_tower', 'fire_tower', 'tesla_tower'];
    const placedTowers = [];
    for (let i = 0; i < allSixTowers.length; i++) {
      const r = await emitAck(sockets[0], 'building:place', {
        type: allSixTowers[i],
        gridX: gx + 1 + (i % 3),
        gridY: gy + Math.floor(i / 3)
      });
      assert.equal(r.ok, true, `Must place ${allSixTowers[i]}`);
      placedTowers.push(r.building);
    }

    // Upgrade Archer Tower & change targeting mode
    const upgRes = await emitAck(sockets[0], 'building:upgrade', { uid: placedTowers[0].uid });
    assert.equal(upgRes.ok, true);
    assert.equal(upgRes.building.level, 2);
    assert.equal((await emitAck(sockets[0], 'tower:setMode', { uid: placedTowers[0].uid, mode: 'strongest' })).ok, true);

    // Spawn monsters near all 6 towers and verify automatic targeting + ice slow + fire burn + damage!
    const towerFiredWait = waitForEvent(sockets[1], 'tower:fired', 3000);
    const tankMonster = world.monsterSystem.spawnMonster('snow_golem', (gx + 2) * 32 + 48, gy * 32 + 16);
    const initialHp = tankMonster.hp;
    await towerFiredWait;
    await new Promise((r) => setTimeout(r, 200));
    assert.ok(tankMonster.hp < initialHp || !world.monsterSystem.monsters.has(tankMonster.uid), 'Towers must damage monster');

    // Verify Bosses exist in world (all 5 Biome Bosses)
    const bosses = Array.from(world.monsterSystem.monsters.values()).filter((m) => m.isBoss);
    assert.equal(bosses.length, 5, 'All 5 biome bosses must exist in the world');
  });

  await t.test('6. Sanctuary Core, Floor Traps, Tower Synergies, Class Skills, Level-Up Perks & Blood Moon Raids', async () => {
    const room = server.roomManager.rooms.get(roomCode);
    const world = room.world;
    const p1 = world.players.get(world.socketToPlayerId.get(sockets[0].id)); // knight
    const p4 = world.players.get(world.socketToPlayerId.get(sockets[3].id)); // builder (engineer)

    // Ensure players have plenty of resources for core + traps + upgrade
    for (const [id, qty] of [['wood', 60], ['stone', 60], ['iron_ore', 40], ['crystal', 30], ['slime_gel', 20], ['coal', 20]]) {
      world.inventorySystem.addItem(p1, id, qty);
    }

    const gx = Math.floor(p1.x / 32) - 2;
    const gy = Math.floor(p1.y / 32) - 1;

    // 1. Sanctuary Base Core (unique per world + upgrades boost global tower damage)
    const coreRes = await emitAck(sockets[0], 'building:place', { type: 'base_core', gridX: gx, gridY: gy });
    assert.equal(coreRes.ok, true, 'Must place Sanctuary Core');
    const dupCore = await emitAck(sockets[0], 'building:place', { type: 'base_core', gridX: gx - 1, gridY: gy });
    assert.equal(dupCore.ok, false, 'Must reject second Sanctuary Core');

    const coreUpg = await emitAck(sockets[0], 'building:upgrade', { uid: coreRes.building.uid });
    assert.equal(coreUpg.ok, true);
    assert.ok(world.buildingSystem.getCoreTowerDamageMultiplier() > 1.0, 'Upgraded Core boosts tower damage');

    // Claim Heart of Defense quest
    const coreQuest = await emitAck(sockets[0], 'quest:claim', { questCode: 'build_core' });
    assert.equal(coreQuest.ok, true);

    // 2. Floor Traps (Spike Trap + Slime Tar Trap) + Watch Torch
    const spikeRes = await emitAck(sockets[0], 'building:place', { type: 'spike_trap', gridX: gx, gridY: gy + 1 });
    const slimeRes = await emitAck(sockets[0], 'building:place', { type: 'slime_trap', gridX: gx + 1, gridY: gy + 1 });
    const torchRes = await emitAck(sockets[0], 'building:place', { type: 'torch', gridX: gx - 1, gridY: gy });
    assert.equal(spikeRes.ok, true);
    assert.equal(slimeRes.ok, true);
    assert.equal(torchRes.ok, true);

    const trapTarget = world.monsterSystem.spawnMonster('snow_golem', spikeRes.building.x, spikeRes.building.y);
    const hpBeforeSpike = trapTarget.hp;
    world.buildingSystem.update(Date.now() + 1000);
    assert.ok(trapTarget.hp < hpBeforeSpike, 'Spike Trap must damage monster stepping on it');

    trapTarget.x = slimeRes.building.x;
    trapTarget.y = slimeRes.building.y;
    world.buildingSystem.update(Date.now() + 2000);
    assert.ok(trapTarget.slowUntil > Date.now(), 'Slime Tar Trap must slow monster');

    // 3. Tower Elemental Synergies (Rain + Tesla Storm Boost & Cannon + Slowed Shatter +40%)
    const tesla = Array.from(world.buildingSystem.buildings.values()).find((b) => b.type === 'tesla_tower');
    const cannon = Array.from(world.buildingSystem.buildings.values()).find((b) => b.type === 'cannon_tower');
    world.survivalSystem.weather = 'clear';
    const clearStats = world.towerSystem.getEffectiveStats(tesla, Date.now());
    world.survivalSystem.weather = 'rain';
    const rainStats = world.towerSystem.getEffectiveStats(tesla, Date.now());
    assert.equal(rainStats.chainCount, clearStats.chainCount + 2, 'Rain adds +2 Tesla chains');
    assert.ok(rainStats.damage > clearStats.damage, 'Rain boosts Tesla damage');

    const shatterWait = waitForEvent(sockets[0], 'vfx:synergy', 3000);
    const chilledFoe = world.monsterSystem.spawnMonster('snow_golem', cannon.x + 30, cannon.y);
    chilledFoe.slowUntil = Date.now() + 5000;
    const baseCannonStats = world.towerSystem.getEffectiveStats(cannon, Date.now());
    world.towerSystem._applyTowerHit(cannon, chilledFoe, baseCannonStats.damage, baseCannonStats, p1, Date.now());
    const synergyEv = await shatterWait;
    assert.equal(synergyEv.kind, 'shatter', 'Cannon hit on slowed monster triggers Shatter synergy');

    // 4. Active Class Skills for all 4 classes + cooldown enforcement + Engineer Overdrive repair
    tesla.hp = Math.max(10, tesla.maxHp - 80);
    p4.x = tesla.x + 20;
    p4.y = tesla.y + 20;

    const knightSkill = await emitAck(sockets[0], 'player:skill', { targetX: p1.x + 50, targetY: p1.y });
    const rangerSkill = await emitAck(sockets[1], 'player:skill', { targetX: p1.x + 80, targetY: p1.y });
    const mageSkill = await emitAck(sockets[2], 'player:skill', { targetX: p1.x + 60, targetY: p1.y });
    const engSkill = await emitAck(sockets[3], 'player:skill', { targetX: tesla.x, targetY: tesla.y });
    assert.equal(knightSkill.ok, true);
    assert.ok(p1.shieldUntil > Date.now(), 'Knight Aegis Slam grants shield');
    assert.equal(rangerSkill.ok, true);
    assert.equal(mageSkill.ok, true);
    assert.equal(engSkill.ok, true);
    assert.ok(engSkill.repaired >= 1 && engSkill.overclocked >= 1, 'Engineer Overdrive repairs & overclocks towers');
    assert.ok(tesla.overdriveUntil > Date.now(), 'Overdrive flag active on tower');

    const cdReject = await emitAck(sockets[0], 'player:skill', { targetX: p1.x + 50, targetY: p1.y });
    assert.equal(cdReject.ok, false, 'Skill cooldown must block immediate recast');

    // 5. Level-Up Roguelite Perk Cards (Offer 3 choices -> pick 1 -> persisted)
    const offerWait = waitForEvent(sockets[0], 'player:perk_offer', 3000);
    world.combatSystem.awardXp(p1, 500);
    const offer = await offerWait;
    assert.equal(offer.choices.length, 3, 'Level-up must offer 3 perk choices');
    const chosenId = offer.choices[0].id;
    const pickRes = await emitAck(sockets[0], 'perk:choose', { perkId: chosenId });
    assert.equal(pickRes.ok, true);
    assert.equal(p1.stats.perks[chosenId], 1, 'Chosen perk rank must be applied');

    // 6. Blood Moon Raid Wave via host /bloodmoon command (respect 350ms chat rate limit from test 5)
    await new Promise((r) => setTimeout(r, 380));
    const raidWait = waitForEvent(sockets[1], 'world:raid_alert', 3000);
    const bmChat = await emitAck(sockets[0], 'chat:send', { text: '/bloodmoon' });
    assert.equal(bmChat.ok, true);
    const raidAlert = await raidWait;
    assert.equal(raidAlert.isBloodMoon, true);
    assert.equal(world.survivalSystem.isBloodMoon(), true);
    const hasSiege = Array.from(world.monsterSystem.monsters.values()).some((m) => m.type === 'siege_golem');
    assert.equal(hasSiege, true, 'Blood Moon wave must spawn Siege Demolisher');
    // 7. 128x128 Titan Landmark interaction (Blessing loot, XP, discovery & cooldown enforcement)
    const forestLm = world.generator.titanLandmarks[0];
    p1.x = forestLm.tileX * 32 + 16;
    p1.y = forestLm.tileY * 32 + 16;
    const blessWait = waitForEvent(sockets[1], 'vfx:landmark_blessing', 3000);
    const lmRes = await emitAck(sockets[0], 'landmark:interact', { landmarkId: forestLm.id });
    assert.equal(lmRes.ok, true, 'Communing with Titan Landmark must succeed');
    assert.ok((lmRes.gained || []).length >= 2, 'Titan Landmark must award relic loot');
    const blessEv = await blessWait;
    assert.equal(blessEv.landmarkId, forestLm.id);
    assert.ok(p1.stats.discoveredLandmarks.includes(forestLm.id), 'Must record landmark discovery');
    const lmCd = await emitAck(sockets[0], 'landmark:interact', { landmarkId: forestLm.id });
    assert.equal(lmCd.ok, false, 'Landmark recharge cooldown must block immediate reuse');
  });

  await t.test('7. SQLite Save/Load Persistence & Clean Reconnect without Entity Duplication', async () => {
    const saveRes = await emitAck(sockets[0], 'game:save');
    assert.equal(saveRes.ok, true);

    const room = server.roomManager.rooms.get(roomCode);
    const savedBuildings = server.repo.loadBuildings(room.world.worldId);
    assert.ok(savedBuildings.length >= 7, 'Storage chest + all 6 towers must persist in SQLite');

    // Disconnect Player 2 & reconnect -> verify player count restores cleanly to 4 without duplicates
    sockets[1].disconnect();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(room.world.players.size, 3);

    const sock2Re = await connectClient(baseUrl, tokens[1]);
    const rejoin = await emitAck(sock2Re, 'room:join', { roomCode });
    assert.equal(rejoin.ok, true);
    assert.equal(room.world.players.size, 4, 'Reconnected player restores cleanly without duplication');

    for (const s of [sockets[0], sock2Re, sockets[2], sockets[3]]) s.disconnect();
  });

  await t.test('8. 5-Character RPG Pack (Mage, Warrior, Archer, Rogue, Knight) Portraits, Stats & Skills', async () => {
    // 1. Verify all 5 RPG Pack character portrait PNGs + Blacksmith exist and are registered in manifest.json
    const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../public/assets/manifest.json'), 'utf8'));
    for (const clsId of ['mage', 'warrior', 'ranger', 'rogue', 'knight', 'builder']) {
      const rel = manifest.ui?.[`portrait_${clsId}`];
      assert.ok(rel, `manifest.json ui.portrait_${clsId} must be defined`);
      const fullPath = path.resolve(__dirname, '../public', rel.replace(/^\//, ''));
      assert.ok(fs.existsSync(fullPath), `Portrait PNG must exist on disk: ${rel}`);
    }

    // 2. Register Warrior & Rogue accounts and verify stats + Whirlwind Cleave + Shadow Dash in a live room
    const regWarrior = await postJson(baseUrl, '/api/auth/register', {
      username: 'WarriorPack',
      password: 'warriorPass1',
      characterClass: 'warrior',
      skinColor: 'crimson'
    });
    const regRogue = await postJson(baseUrl, '/api/auth/register', {
      username: 'RoguePack',
      password: 'roguePass1',
      characterClass: 'rogue',
      skinColor: 'violet'
    });
    assert.equal(regWarrior.status, 201);
    assert.equal(regRogue.status, 201);

    const wSock = await connectClient(baseUrl, regWarrior.data.token);
    const rSock = await connectClient(baseUrl, regRogue.data.token);

    const roomRes = await emitAck(wSock, 'room:create', {
      name: 'RPG Pack Arena',
      seed: 987654,
      maxPlayers: 4,
      difficulty: 'normal',
      autoStart: true
    });
    assert.equal(roomRes.ok, true);
    const arenaCode = roomRes.room.code;

    const rJoin = await emitAck(rSock, 'room:join', { roomCode: arenaCode });
    assert.equal(rJoin.ok, true);

    const arenaWorld = server.roomManager.rooms.get(arenaCode).world;
    const pWarrior = arenaWorld.players.get(arenaWorld.socketToPlayerId.get(wSock.id));
    const pRogue = arenaWorld.players.get(arenaWorld.socketToPlayerId.get(rSock.id));

    assert.equal(pWarrior.characterClass, 'warrior');
    assert.equal(pRogue.characterClass, 'rogue');
    assert.ok(pWarrior.maxHp >= 120, 'Warrior gets +20 Max HP bonus');

    // Test Warrior Whirlwind Cleave (AoE damage + lifesteal)
    pWarrior.hp = Math.max(20, pWarrior.maxHp - 40);
    const hpBeforeCleave = pWarrior.hp;
    const foe1 = arenaWorld.monsterSystem.spawnMonster('snow_golem', pWarrior.x + 48, pWarrior.y);
    const foe1Hp = foe1.hp;
    const cleaveRes = await emitAck(wSock, 'player:skill', { targetX: foe1.x, targetY: foe1.y });
    assert.equal(cleaveRes.ok, true, 'Warrior Whirlwind Cleave must succeed');
    assert.equal(cleaveRes.skill, 'warrior_cleave');
    assert.ok(foe1.hp < foe1Hp, 'Whirlwind Cleave must damage nearby enemy');
    assert.ok(pWarrior.hp > hpBeforeCleave, 'Whirlwind Cleave must heal Warrior via lifesteal');

    // Test Rogue Shadow Dash (dash + guaranteed crit slice + venom burn)
    const startX = pRogue.x;
    const foe2 = arenaWorld.monsterSystem.spawnMonster('snow_golem', pRogue.x + 70, pRogue.y);
    const foe2Hp = foe2.hp;
    const dashRes = await emitAck(rSock, 'player:skill', { targetX: pRogue.x + 140, targetY: pRogue.y });
    assert.equal(dashRes.ok, true, 'Rogue Shadow Dash must succeed');
    assert.equal(dashRes.skill, 'rogue_dash');
    assert.ok(pRogue.x > startX + 30, 'Shadow Dash must dash forward toward target');
    assert.ok(foe2.hp < foe2Hp, 'Shadow Dash must slice enemy along dash path');
    assert.ok(foe2.burnUntil > Date.now(), 'Shadow Dash must inflict venom/burn DoT');

    // 3. Verify all 4 new towers (total 10 towers): Venom Spire, Heavy Ballista, Warhorn Beacon, Solar Prism
    for (const [id, qty] of [['wood', 100], ['stone', 100], ['iron_ore', 80], ['gold_ore', 80], ['crystal', 80], ['slime_gel', 60], ['fiber', 60], ['coal', 60]]) {
      arenaWorld.inventorySystem.addItem(pWarrior, id, qty);
    }
    const baseGx = Math.floor(pWarrior.x / 32) - 2;
    const baseGy = Math.floor(pWarrior.y / 32) - 1;

    const venomRes = await emitAck(wSock, 'building:place', { type: 'venom_tower', gridX: baseGx, gridY: baseGy });
    const ballistaRes = await emitAck(wSock, 'building:place', { type: 'ballista_tower', gridX: baseGx + 1, gridY: baseGy });
    const auraRes = await emitAck(wSock, 'building:place', { type: 'aura_tower', gridX: baseGx + 2, gridY: baseGy });
    const solarRes = await emitAck(wSock, 'building:place', { type: 'solar_tower', gridX: baseGx + 3, gridY: baseGy });
    const fireRes = await emitAck(wSock, 'building:place', { type: 'fire_tower', gridX: baseGx, gridY: baseGy + 1 });

    assert.equal(venomRes.ok, true, 'Must place Venom Spire');
    assert.equal(ballistaRes.ok, true, 'Must place Heavy Ballista');
    assert.equal(auraRes.ok, true, 'Must place Warhorn Beacon');
    assert.equal(solarRes.ok, true, 'Must place Solar Prism');
    assert.equal(fireRes.ok, true, 'Must place Fire Tower');

    // Verify Warhorn Beacon Aura buffs adjacent Ballista range & speed
    const ballistaObj = arenaWorld.buildingSystem.buildings.get(ballistaRes.building.uid);
    const ballistaStats = arenaWorld.towerSystem.getEffectiveStats(ballistaObj, Date.now());
    assert.equal(ballistaStats.auraBuffed, true, 'Warhorn Beacon must buff nearby Ballista');
    assert.ok(ballistaStats.range > 345, 'Warhorn Beacon must increase nearby tower range');

    // Verify Venom Spire applies poison + armor shred, then Fire Tower triggers TOXIC BLAST (+45%)
    const venomObj = arenaWorld.buildingSystem.buildings.get(venomRes.building.uid);
    const fireObj = arenaWorld.buildingSystem.buildings.get(fireRes.building.uid);
    const toxicFoe = arenaWorld.monsterSystem.spawnMonster('snow_golem', venomObj.x + 40, venomObj.y);
    const venomStats = arenaWorld.towerSystem.getEffectiveStats(venomObj, Date.now());
    arenaWorld.towerSystem._applyTowerHit(venomObj, toxicFoe, venomStats.damage, venomStats, pWarrior, Date.now());
    assert.ok(toxicFoe.poisonUntil > Date.now(), 'Venom Spire must poison target');
    assert.ok(toxicFoe.armorShredUntil > Date.now(), 'Venom Spire must shred enemy armor');

    const toxicBlastWait = waitForEvent(wSock, 'vfx:synergy', 3000);
    const fireStats = arenaWorld.towerSystem.getEffectiveStats(fireObj, Date.now());
    arenaWorld.towerSystem._applyTowerHit(fireObj, toxicFoe, fireStats.damage, fireStats, pWarrior, Date.now());
    const toxicEv = await toxicBlastWait;
    assert.equal(toxicEv.kind, 'toxic_blast', 'Fire Tower hitting poisoned target triggers TOXIC BLAST synergy');

    // Verify Heavy Ballista pierces multiple lined-up foes in a single shot
    const lineA = arenaWorld.monsterSystem.spawnMonster('snow_golem', ballistaObj.x + 64, ballistaObj.y);
    const lineB = arenaWorld.monsterSystem.spawnMonster('snow_golem', ballistaObj.x + 128, ballistaObj.y);
    const hpA = lineA.hp;
    const hpB = lineB.hp;
    arenaWorld.towerSystem._fireTower(ballistaObj, lineA, ballistaStats, Date.now());
    assert.ok(lineA.hp < hpA && lineB.hp < hpB, 'Heavy Ballista bolt must pierce multiple enemies in a line');

    // Verify Solar Prism ramps damage on repeated consecutive laser ticks against same target
    const solarObj = arenaWorld.buildingSystem.buildings.get(solarRes.building.uid);
    const solarStats = arenaWorld.towerSystem.getEffectiveStats(solarObj, Date.now());
    const solarDummy = arenaWorld.monsterSystem.spawnMonster('snow_golem', solarObj.x + 60, solarObj.y);
    const sHp0 = solarDummy.hp;
    arenaWorld.towerSystem._fireTower(solarObj, solarDummy, solarStats, Date.now());
    const dmgTick1 = sHp0 - solarDummy.hp;
    arenaWorld.towerSystem._fireTower(solarObj, solarDummy, solarStats, Date.now() + 500);
    const sHp2 = solarDummy.hp;
    arenaWorld.towerSystem._fireTower(solarObj, solarDummy, solarStats, Date.now() + 1000);
    const dmgTick3 = sHp2 - solarDummy.hp;
    assert.ok(dmgTick3 > dmgTick1, 'Solar Prism laser must ramp damage on locked target');

    wSock.disconnect();
    rSock.disconnect();
  });

  await t.test('9. Admin Dashboard API, Role Enforcement, Ban/Mute, Live Modifiers, Audit Log & In-Game GM Sandbox', async () => {
    // 1. Dedicated /admin HTML route serves cleanly
    const adminPageRes = await fetch(`${baseUrl}/admin`);
    assert.equal(adminPageRes.status, 200);
    assert.ok((await adminPageRes.text()).includes('SERVER ADMIN'));

    // 2. Non-admin player token MUST be rejected with 403 on /api/admin/overview
    const nonAdminRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${tokens[0]}` }
    });
    assert.equal(nonAdminRes.status, 403, 'Non-admin user must be blocked from Admin API');

    // 3. Default Server Admin logs in & updates Live Balance Modifiers
    const adminLogin = await postJson(baseUrl, '/api/auth/login', { username: 'admin', password: 'admin1234' });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    const adminToken = adminLogin.data.token;

    const modRes = await postJson(
      baseUrl,
      '/api/admin/modifiers',
      { xpMult: 3.0, monsterHpMult: 1.5, monsterDmgMult: 1.25, bloodMoonIntervalDays: 2 },
      adminToken
    );
    assert.equal(modRes.status, 200);
    assert.equal(server.adminService.modifiers.xpMult, 3.0);
    assert.equal(server.adminService.modifiers.bloodMoonIntervalDays, 2);

    // 4. In-Game GM Sandbox: Non-host regular player blocked; Admin/Host allowed
    const regVictim = await postJson(baseUrl, '/api/auth/register', {
      username: 'NormalPlayer9',
      password: 'playerPass9',
      characterClass: 'mage',
      skinColor: 'emerald'
    });
    assert.equal(regVictim.status, 201);
    const victimUserId = regVictim.data.user.id;

    const aSock = await connectClient(baseUrl, adminToken);
    const vSock = await connectClient(baseUrl, regVictim.data.token);

    const gmRoom = await emitAck(aSock, 'room:create', { name: 'GM Sandbox', seed: 111222, autoStart: true });
    assert.equal(gmRoom.ok, true);
    const gmCode = gmRoom.room.code;
    assert.equal((await emitAck(vSock, 'room:join', { roomCode: gmCode })).ok, true);

    const gmWorld = server.roomManager.rooms.get(gmCode).world;
    const pAdmin = gmWorld.players.get(gmWorld.socketToPlayerId.get(aSock.id));

    // Non-host regular player rejected on admin:action
    const deniedGm = await emitAck(vSock, 'admin:action', { action: 'toggle_gm', flag: 'godMode' });
    assert.equal(deniedGm.ok, false, 'Regular non-host player cannot execute GM actions');

    // Admin enables God Mode, Free Build, and No Cooldown
    assert.equal((await emitAck(aSock, 'admin:action', { action: 'toggle_gm', flag: 'godMode' })).ok, true);
    assert.equal((await emitAck(aSock, 'admin:action', { action: 'toggle_gm', flag: 'freeBuild' })).ok, true);
    assert.equal((await emitAck(aSock, 'admin:action', { action: 'toggle_gm', flag: 'noCooldown' })).ok, true);

    // God Mode blocks damage
    const hpBeforeHit = pAdmin.hp;
    gmWorld.combatSystem.damagePlayer(pAdmin, 999, null, Date.now());
    assert.equal(pAdmin.hp, hpBeforeHit, 'God Mode must block all incoming damage');

    // Free Build places expensive Solar Prism even with empty backpack!
    pAdmin.inventory.slots.fill(null);
    const freeSolar = await emitAck(aSock, 'building:place', {
      type: 'solar_tower',
      gridX: Math.floor(pAdmin.x / 32) + 1,
      gridY: Math.floor(pAdmin.y / 32)
    });
    assert.equal(freeSolar.ok, true, 'Free Build must allow building Solar Prism with zero materials');

    // No Cooldown allows back-to-back Class Skills immediately
    assert.equal((await emitAck(aSock, 'player:skill', { targetX: pAdmin.x + 50, targetY: pAdmin.y })).ok, true);
    assert.equal((await emitAck(aSock, 'player:skill', { targetX: pAdmin.x + 50, targetY: pAdmin.y })).ok, true);

    // Teleport to Ancient Dungeon biome & Clear Monsters
    const tpRes = await emitAck(aSock, 'admin:action', { action: 'teleport', preset: 'biome', key: 'ancient_dungeon' });
    assert.equal(tpRes.ok, true);
    assert.ok(pAdmin.x > 3000 && pAdmin.y < 2000, 'Teleport must move player into Ancient Dungeon quadrant');

    // 5. Moderation: Mute blocks chat, Ban disconnects & blocks login, Unban restores login
    const muteRes = await postJson(baseUrl, `/api/admin/users/${victimUserId}/mute`, { minutes: 10 }, adminToken);
    assert.equal(muteRes.status, 200);
    const mutedChat = await emitAck(vSock, 'chat:send', { text: 'Hello while muted' });
    assert.equal(mutedChat.ok, false, 'Muted player must be blocked from chatting');

    const banRes = await postJson(
      baseUrl,
      `/api/admin/users/${victimUserId}/ban`,
      { banned: true, reason: 'Griefing test' },
      adminToken
    );
    assert.equal(banRes.status, 200);
    const bannedLogin = await postJson(baseUrl, '/api/auth/login', { username: 'NormalPlayer9', password: 'playerPass9' });
    assert.equal(bannedLogin.status, 403, 'Banned user must be blocked from logging in');

    // Unban restores login
    assert.equal((await postJson(baseUrl, `/api/admin/users/${victimUserId}/ban`, { banned: false }, adminToken)).status, 200);
    assert.equal((await postJson(baseUrl, '/api/auth/login', { username: 'NormalPlayer9', password: 'playerPass9' })).status, 200);

    // 6. Audit Log captures Balance, GM, Moderation, and Anti-Cheat (from Test #5) events!
    const auditRes = await fetch(`${baseUrl}/api/admin/audit?limit=50`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(auditRes.status, 200);
    const auditData = await auditRes.json();
    const categories = new Set((auditData.logs || []).map((l) => l.category));
    assert.ok(categories.has('balance'), 'Audit log must record balance modifier updates');
    assert.ok(categories.has('gm'), 'Audit log must record in-game GM actions');
    assert.ok(categories.has('moderation'), 'Audit log must record moderation actions');
    assert.ok(categories.has('anticheat'), 'Audit log must record anti-cheat alerts');

    aSock.disconnect();
    vSock.disconnect();
  });
});
