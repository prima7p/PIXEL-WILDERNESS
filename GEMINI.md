# PIXEL WILDERNESS 3D — Agent Guide (Token-Efficient)

## Environment & Stack
- **OS / Shell:** Windows PowerShell 5.1 — chain commands with `;` and check `$LASTEXITCODE` (never `&&` or POSIX flags like `head`/`grep`/`rm -rf`).
- **Client 3D:** Three.js + TypeScript + Vite (`client/`, dev port `:5173`).
- **Server:** Node.js + Express + Socket.IO + SQLite (`server/`, dev port `:3000`).

## Core Commands
- Dev (server + client): `npm run dev`
- Full verification: `npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm test`

## Core File Map (Go directly — avoid broad repo scans)
- `server/config/gameConfig.js` — `1024×1024` world (`64×64` chunks), tiles `0..16`, 5 biomes, classes, speeds.
- `server/config/items.js` & `recipes.js` — item catalog (ores, herbals, foods, elixirs, gear, buildings, towers) & recipes.
- `server/config/monsters.js` — 31 species (passive/neutral/hostile/boss), daytime wildlife vs night pools.
- `server/systems/WorldGenerator.js` — 9 Regions (`R1–R9`), 4 Sub-Biomes, 9 Waystones, 4 Wave Portals, 4 Chokepoints.
- `server/systems/ResourceSystem.js` & `InventorySystem.js` — gather nodes, drops, backpack, equip, sort.
- `server/sockets/socketHandler.js` — all Socket.IO handlers, shop trades, & `/slash` commands.
- `client/index.html` & `client/src/styles/main.css` — DOM structure & 9-slice/128-Bit UI styles.
- `client/src/core/TextureFactory.ts` & `client/src/world/VoxelModels.ts` — 128-Bit PBR textures, item icons & 3D voxel models.
- `client/src/chunks/ChunkManager.ts` — instanced 3D terrain, sub-biome props, bridges, curbs, & distant chunk pruning.
- `client/src/ui/HUD3D.ts` — 128-Bit vital status icons, status tray, minimap, compass, & 3-style `256×256` terrain atlas.
- `client/src/ui/Panels3D.ts` & `MenuController3D.ts` — Inventory Studio `[I]`, Codex `[K]`, World Atlas `[M]`, Shop `[T]`, hotkeys.
- `tests/game.test.js` — 7 end-to-end tests (Test 1 checks every `getElementById()` in `client/src/` exists in `client/index.html`).

## Token-Saving & Quality Rules
- Never read `node_modules/`, `dist/`, `data/`, `package-lock.json`, or binary assets unless explicitly requested.
- Use targeted line ranges (`StartLine`/`EndLine`) on large files (`Panels3D.ts`, `GameWorld3D.ts`, `main.css`) and batch independent reads/edits in parallel.
- **Hard Invariant 1:** Every `getElementById('id')` in `client/src/**/*.ts` must have a matching `id="id"` in `client/index.html`.
- **Hard Invariant 2:** Every resource node `type` emitted by `WorldGenerator.js` must exist in `RESOURCE_NODE_DEFS` (`ResourceSystem.js`).
- Reply concisely in Indonesian; do not `git commit` or `git push` unless the user asks.
- For detailed multi-step workflows, activate the matching skill under `.agents/skills/`.
