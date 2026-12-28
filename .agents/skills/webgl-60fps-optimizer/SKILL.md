---
name: webgl-60fps-optimizer
description: >-
  Performance engineering rules for keeping PIXEL WILDERNESS at locked 60 FPS with
  zero stuttering on integrated GPUs (Intel UHD / 8GB RAM). Covers 512x512 Terrain
  Texture Atlas, merged chunk hidden-face culling, True THREE.Frustum culling,
  Zero-GC render loops, Adaptive DPR, BasicShadowMap, and Low-Spec Gate checks.
  Activate when optimizing FPS, chunks, renderer, shaders, or memory usage.
---

# WebGL 60 FPS & Anti-Stutter Optimizer

## Non-Negotiable Performance Invariants
1. **128-Bit Terrain Texture Atlas (`TextureFactory.ts` + `ChunkManager.ts`):**
   - Static terrain/wall tiles (`tile_0..16` except liquids `2, 4, 8`) pack into ONE `512×512` `NearestFilter` atlas (`4×4` of `128×128`) with UV epsilon `0.0012`.
   - Build each chunk via merged `BufferGeometry` with **hidden-face culling** (top face + exposed sides only; zero bottom/buried faces) and flag `userData.ownGeo = true` so `pruneDistantChunks()` / `clearAll()` always disposes it.
   - Liquids (`tile_2`, `tile_4`, `tile_8`) use flat 2-triangle `waterPlaneGeo` (`InstancedMesh`) with UV scrolling.
2. **True Camera Frustum Culling (`GameWorld3D.ts` + `ChunkManager.ts`):**
   - Cull chunks, resources, monsters, buildings, loot, waystones, and portals using BOTH distance AND `THREE.Frustum.intersectsSphere()` via reusable scratch `_cullSphere`.
   - Skip `update()` / `AnimationMixer` ticks on any entity where `.visible === false`.
3. **Zero-GC 60 FPS Render Loop:**
   - NEVER allocate `new THREE.Vector3()`, `{ x, z }`, `key.split(',').map()`, or call recursive `getObjectByName()` inside `_loop()` or culling ticks. Pre-allocate scratch objects and cache mesh refs on spawn.
4. **GPU Acceleration & UI Fast Paint (`Renderer.ts` + `main.css`):**
   - `WebGLRenderer({ antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false })` + `THREE.BasicShadowMap`.
   - Adaptive DPR caps: `LOW = 1.0`, `MEDIUM = 1.15`, `HIGH = 1.5`.
   - Use `2×` integer Retina icon outputs (`64×64` for `32×32` slots) and `content-visibility: auto` on long modal lists (`.codex-card`, `.recipe-row`, `.quest-card`).

## Verification Gate
- Run `npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run test:lowspec` and verify **`OVERALL PRE-DEMO LOW GATE: PASS ✓`** (12/12 checks, `LOW` ~60 FPS, low draw calls & triangles).
