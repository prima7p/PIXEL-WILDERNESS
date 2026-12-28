---
name: creature-animation-studio
description: >-
  Standards and workflow for designing or upgrading 3D Hero equipment/animations,
  31 wildlife/monster species, 5 Colossal Bosses, hit-flash/elemental VFX, and 2D
  creature sprite parity in PIXEL WILDERNESS. Activate when editing VoxelPlayer,
  VoxelMonster, MonsterSystem, monsters.js, or 2D creature sprites.
---

# Creature, Hero & Animation Studio (128-Bit 3D + 2D)

## Visual & Animation Standards
- **3/4 Top-Down Depth:** Every Hero (`VoxelPlayer.ts`) and Creature (`VoxelMonster.ts`) MUST have a grounded `contactShadow` disc (`depthWrite: false`, scaled dynamically on jump/hover/mount) disposed cleanly in `dispose()`.
- **Equipment Silhouettes (`VoxelPlayer.ts`):** Every weapon (`wooden_sword`, `stone_sword`, `iron_sword`, `mythril_sword`, `dragon_blade`, `bow`) and armor (`leather_armor`, `iron_armor`, `obsidian_armor`) must have a distinct 3D silhouette/emissive core visible from Top-Down camera.
- **Boss & Companion Presence (`VoxelMonster.ts`):**
  - Colossal Bosses (`isBoss`): element-colored ground aura ring + 3 orbiting elemental rune crystals (`bossOrbs`) + safe 16-direction summon offset (`MonsterSystem._findSafeSpawnNear`).
  - Tamed companions (`disposition === 'tamed'`): cyan ground halo ring + `🐺` nameplate prefix.
- **Hit-Flash & Elemental Isolation:** NEVER mutate shared `VoxelModels.mat()` instances directly. Always call `_ensureOwnMaterials()` lazily per monster instance before applying white Hit-Flash or `❄ Slow` (cyan) / `🔥 Burn` (orange) emissive tints, and dispose all cloned materials in `dispose()`.
- **Readable Motion Curves:** Separate Idle breathing, Patrol step, Chase/Flee forward lean, Attack lunge (`state === 'attack'`), Hovering float (`crystal_wisp`, `young_wyvern`, `ancient_dragon`), and Slime squash-and-stretch.

## Sync Checklist (3D + Server + 2D)
1. `server/config/monsters.js` — species stats, disposition, biome pool, and expansion loot drops.
2. `server/systems/MonsterSystem.js` — soft anti-stacking separation, wall-slide steering, and 5-min Boss respawn timer.
3. `client/src/monsters/VoxelMonster.ts` — 3D voxel geometry, contact shadow, animations, and material cleanup.
4. `public/src/managers/AssetGenerator.js` — matching `mon_<type>` sprite inside `_generateMonstersAndBosses32()` so `/2d` has zero missing species textures.

## Verification
- Run `npm run typecheck; npm run build; npm test`.
