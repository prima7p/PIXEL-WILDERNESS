# PIXEL WILDERNESS 3D — Agent Guide (Token-Efficient)

## Environment & Stack
- **OS / Shell:** Windows PowerShell 5.1 — chain commands with `;` and check `$LASTEXITCODE` (never `&&` or POSIX flags like `head`/`grep`/`rm -rf`).
- **Client 3D:** Three.js + TypeScript + Vite (`client/`, dev port `:5173`).
- **Server:** Node.js + Express + Socket.IO + SQLite (`server/`, dev port `:3000`).

## Core Commands
- Dev (server + client): `npm run dev`
- Full verification + Low-Spec Gate: `npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run test:lowspec`

## Core File Map (Go directly — avoid broad repo scans)
- `server/config/gameConfig.js` — `1024×1024` world (`64×64` chunks), tiles `0..16`, 5 biomes, classes, speeds.
- `server/config/items.js` & `recipes.js` — item catalog (ores, herbals, foods, elixirs, gear, buildings, towers) & recipes.
- `server/config/monsters.js` — 31 species (passive/neutral/hostile/boss), daytime wildlife vs night pools.
- `server/systems/WorldGenerator.js` — 9 Regions (`R1–R9`), 4 Sub-Biomes, 9 Waystones, 4 Wave Portals, 4 Chokepoints.
- `server/systems/ResourceSystem.js` & `InventorySystem.js` — gather nodes, drops, backpack, equip, sort.
- `server/sockets/socketHandler.js` — all Socket.IO handlers, shop trades, & `/slash` commands.
- `client/index.html` & `client/src/styles/main.css` — DOM structure & 9-slice/128-Bit UI styles.
- `client/src/core/TextureFactory.ts` & `Renderer.ts` — `512×512` Terrain Texture Atlas, 60 `64×64` 2× Retina item icons, WebGL `BasicShadowMap` + Adaptive DPR.
- `client/src/world/VoxelModels.ts`, `VoxelPlayer.ts`, `VoxelMonster.ts` — 128-Bit 3D Hero gear, 31 wildlife/monsters, 5 Bosses with orbiting runes, & contact shadows.
- `client/src/chunks/ChunkManager.ts` & `GameWorld3D.ts` — merged chunk hidden-face culling, True `THREE.Frustum` culling, Zero-GC 60 FPS loop, & 3D Combat VFX (`VFXManager.ts`).
- `client/src/ui/HUD3D.ts`, `Panels3D.ts`, `MenuController3D.ts` — 18 `48×48` status crests, 14 `40×40` dock pixel icons, Inventory Studio `[I]`, Codex `[K]`, World Atlas `[M]`, Shop `[T]`.
- `public/src/managers/AssetGenerator.js` — 2D Edition (`/2d`) tiles, flora, items, and all 31 creature sprites.
- `tests/game.test.js` & `tests/lowspec-benchmark.js` — 7 E2E tests + 12-check Pre-Demo Low-Spec 60 FPS Gate.

## Token-Saving & Quality Rules
- Never read `node_modules/`, `dist/`, `data/`, `package-lock.json`, or binary assets unless explicitly requested.
- Use targeted line ranges (`StartLine`/`EndLine`) on large files (`Panels3D.ts`, `GameWorld3D.ts`, `main.css`) and batch independent reads/edits in parallel.
- **Hard Invariant 1:** Every `getElementById('id')` in `client/src/**/*.ts` must have a matching `id="id"` in `client/index.html`.
- **Hard Invariant 2:** Every resource node `type` emitted by `WorldGenerator.js` must exist in `RESOURCE_NODE_DEFS` (`ResourceSystem.js`).
- Reply concisely in Indonesian; do not `git commit` or `git push` unless the user asks.
- For detailed workflows, activate the matching skill under `.agents/skills/` (`pixel-asset-128bit`, `ui-hud-studio`, `creature-animation-studio`, `visual-vfx-lighting-director`, `webgl-60fps-optimizer`, `world-biome-builder`, `verify-and-release`).
