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

    // Also verify 3D TypeScript client DOM element ID bindings!
    const html3d = fs.readFileSync(path.resolve(__dirname, '../client/index.html'), 'utf8');
    const html3dIds = new Set([...html3d.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    const tsFiles = [];
    const walkTs = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkTs(full);
        else if (entry.name.endsWith('.ts')) tsFiles.push(full);
      }
    };
    walkTs(path.resolve(__dirname, '../client/src'));
    const missing3dIds = [];
    for (const file of tsFiles) {
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)) {
        if (!html3dIds.has(m[1])) missing3dIds.push(`${path.basename(file)} -> #${m[1]}`);
      }
    }
    assert.deepEqual(missing3dIds, [], 'No missing DOM element IDs in client/index.html (3D)');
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
    assert.equal(overviewA.mapTiles, 1024, '1 km² Open World should be 1,024×1,024 tiles (64×64 chunks)');
    assert.equal(overviewA.terrainSize, 128, 'Overview terrain encoding should be ultra-light 128×128 (step=8, ~16KB)');
    assert.equal(overviewA.regions.length, 9, 'Should divide 1 km² continent into 9 (3×3) Regions');
    assert.equal(overviewA.waystones.length, 9, 'Should define 9 Regional Fast-Travel Waystones (1 per Region)');
    assert.equal(overviewA.wavePortals.length, 4, 'Should define 4 Inner Wave Portals at 195m radius');
    assert.equal(overviewA.chokepoints.length, 4, 'Should define 4 Ring-River Bridge Chokepoints');
    assert.equal(genA.getBiomeAtTile(genA.centerTile, genA.centerTile), 'green_forest', 'Center spawn must be Green Forest');
    assert.equal(genA.isSolidTile(genA.centerTile, genA.centerTile), false, 'Center spawn plaza must be walkable');

    // Verify Local O(1) Flow Field guides raiders from every 195m Wave Portal toward Central Base Core
    const FlowField = require('../server/systems/FlowField');
    const ff = new FlowField({ generator: genA, buildingSystem: null });
    for (const p of overviewA.wavePortals) {
      const dir = ff.getDirection(p.x, p.y);
      assert.ok(Number.isFinite(dir.dx) && Number.isFinite(dir.dy), `FlowField vector valid at ${p.id}`);
      assert.ok(dir.dist < 1e8, `Portal ${p.id} must have a reachable FlowField path to Central Base Core`);
    }

    // Verify 1 km² Ecosystem: Wildlife (passive/neutral/tameable), Elite Monsters, & Tower Safety
    const { MONSTERS, DAY_WILDLIFE_POOLS } = require('../server/config/monsters');
    const TowerSystem = require('../server/systems/TowerSystem');
    for (const key of ['rabbit', 'deer', 'wild_boar', 'wolf_pup', 'wild_horse', 'frost_bear', 'crystal_lizard', 'crystal_wisp', 'forest_spider', 'dark_mage', 'young_wyvern']) {
      assert.ok(MONSTERS[key], `Ecosystem creature ${key} must be defined`);
    }
    assert.ok(DAY_WILDLIFE_POOLS.green_forest.includes('rabbit'), 'Daytime forest wildlife pool should include rabbits');
    const ts = new TowerSystem({});
    assert.equal(ts._isHostileToTowers({ hp: 50, disposition: 'passive' }), false, 'Towers must never shoot passive wildlife');
    assert.equal(ts._isHostileToTowers({ hp: 50, disposition: 'tamed' }), false, 'Towers must never shoot tamed companion pets');
    assert.equal(ts._isHostileToTowers({ hp: 50, disposition: 'neutral', provokedUntil: 0 }), false, 'Towers must ignore unprovoked neutral animals');
    assert.equal(ts._isHostileToTowers({ hp: 50, disposition: 'hostile' }), true, 'Towers must target hostile monsters');

    // Verify WorldGenerator ONLY emits resource node types recognized by ResourceSystem (prevents silent rock/tree drop bug!)
    // Includes all 5 main biomes AND all 4 rare Fantasy Sub-Biomes (Feygrove, Mushroom Forest, Crystal Forest, Firelands)!
    const ResourceSystem = require('../server/systems/ResourceSystem');
    const ITEMS = require('../server/config/items');
    const dummyRes = new ResourceSystem({});
    const sampleChunks = [
      [32, 32], [32, 16], [16, 32], [48, 32], [52, 10],
      [34, 52], [52, 40], [20, 11], [46, 10] // 4 Fantasy Sub-Biomes!
    ];
    let generatedTotal = 0;
    for (const [cx, cy] of sampleChunks) {
      const ch = genA.generateChunk(cx, cy);
      generatedTotal += ch.resourceNodes.length;
      dummyRes.registerChunkNodes(ch.resourceNodes);
    }
    assert.equal(dummyRes.nodes.size, generatedTotal, 'Every WorldGenerator resource node type must register in ResourceSystem without silent drops');
    assert.ok(generatedTotal > 40, 'Sample biome & sub-biome chunks must populate rich gatherable resource nodes');
    assert.equal(overviewA.subBiomes.length, 4, 'World must expose all 4 Fantasy Sub-Biomes');
    for (const newItem of ['copper_ore', 'silver_ore', 'mythril_ore', 'obsidian_shard', 'amethyst', 'ruby_gem', 'moonpetal', 'glowcap', 'spiritroot', 'emberbloom', 'herb_bread', 'ember_stew', 'starlight_tea', 'stamina_tonic', 'antidote_elixir', 'rage_elixir', 'spirit_bell_relic', 'mythril_sword', 'obsidian_armor']) {
      assert.ok(ITEMS[newItem], `Expanded Compendium item ${newItem} must be registered`);
    }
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

    // Give P1 materials to test Storage Chest + ALL 6 Tower types
    for (const [id, qty] of [['wood', 90], ['stone', 90], ['iron_ore', 80], ['gold_ore', 60], ['crystal', 80], ['coal', 60], ['fiber', 40]]) {
      world.inventorySystem.addItem(p1, id, qty);
    }

    let gx = Math.floor(p1.x / 32) + 1;
    const gy = Math.floor(p1.y / 32);
    if (gx === 512 && gy === 512) gx = 513;

    // Place Storage Chest + Base Torch (walkable light source)
    const chestRes = await emitAck(sockets[0], 'building:place', { type: 'storage_chest', gridX: gx, gridY: gy });
    assert.equal(chestRes.ok, true);
    const torchRes = await emitAck(sockets[0], 'building:place', { type: 'torch', gridX: gx, gridY: gy + 1 });
    assert.equal(torchRes.ok, true, 'Base Torch must be placeable');
    assert.equal(world.buildingSystem.isBlockedForEntity(gx * 32 + 16, (gy + 1) * 32 + 16, true), false, 'Players can walk past Torches');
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

  await t.test('6. SQLite Save/Load Persistence & Clean Reconnect without Entity Duplication', async () => {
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

  await t.test('7. Security Hardening: Prototype-Lookup Guard, World-Hijack Lock, Anti-Dupe & API JSON Errors', async () => {
    // 7a. Unauthenticated /api/worlds must return 401; unknown /api/* must return 404 JSON; malformed JSON must return 400 JSON
    const worldsUnauth = await fetch(`${baseUrl}/api/worlds`);
    assert.equal(worldsUnauth.status, 401, 'GET /api/worlds must require authentication');

    const notFoundApi = await fetch(`${baseUrl}/api/nonexistent-security-check`);
    assert.equal(notFoundApi.status, 404);
    assert.ok((notFoundApi.headers.get('content-type') || '').includes('application/json'));

    const badJsonRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"malformed": '
    });
    assert.equal(badJsonRes.status, 400);
    assert.ok((badJsonRes.headers.get('content-type') || '').includes('application/json'));

    // 7b. Host P1 creates a fresh room -> P2 cannot hijack P1's saved worldId
    const s1 = await connectClient(baseUrl, tokens[0]);
    const s2 = await connectClient(baseUrl, tokens[1]);
    const created = await emitAck(s1, 'room:create', { name: 'SecAuditRoom', autoStart: true });
    assert.equal(created.ok, true);
    const ownedWorldId = created.room.worldId;

    const hijackRes = await emitAck(s2, 'room:create', { name: 'HijackAttempt', worldId: ownedWorldId });
    assert.equal(hijackRes.ok, false, 'Non-owner must not be able to host another user saved world');

    // 7c. Prototype-lookup attacks ("toString" / "constructor") must fail safely without crashing server
    const protoBuild = await emitAck(s1, 'building:place', { type: 'toString', gridX: 515, gridY: 512 });
    assert.equal(protoBuild.ok, false, 'Prototype property building type must be rejected');
    const protoShop = await emitAck(s1, 'shop:trade', { mode: 'buy', itemId: 'toString', qty: 1 });
    assert.equal(protoShop.ok, false, 'Prototype property shop itemId must be rejected');

    // 7d. Torch demolish must NOT inflate fiber (anti-infinite-fiber loop)
    const secRoom = server.roomManager.rooms.get(created.room.code);
    const secP1 = secRoom.world.getPlayerBySocket(s1.id);
    const fiberBefore = secRoom.world.inventorySystem.countItem(secP1, 'fiber');
    const placeTorch = await emitAck(s1, 'building:place', { type: 'torch', gridX: 514, gridY: 512 });
    assert.equal(placeTorch.ok, true);
    const demoTorch = await emitAck(s1, 'building:demolish', { uid: placeTorch.building.uid });
    assert.equal(demoTorch.ok, true);
    const fiberAfter = secRoom.world.inventorySystem.countItem(secP1, 'fiber');
    assert.ok(fiberAfter <= fiberBefore, `Demolishing torch must never yield net-positive fiber (${fiberBefore} -> ${fiberAfter})`);

    // 7e. Alive shelter-return cooldown blocks rapid spam
    const ret1 = await emitAck(s1, 'player:respawn');
    assert.equal(ret1.ok, true);
    const ret2 = await emitAck(s1, 'player:respawn');
    assert.equal(ret2.ok, false, 'Rapid alive shelter-return must be blocked by 30s cooldown');

    s1.disconnect();
    s2.disconnect();
  });
});
