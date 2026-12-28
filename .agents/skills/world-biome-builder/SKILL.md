---
name: world-biome-builder
description: >-
  End-to-end checklist for adding new biomes, sub-biomes, terrain tiles,
  gatherable flora/ore nodes, items, crafting recipes, merchant wares, or
  ecosystem creatures across server, 3D client, and 2D client in PIXEL WILDERNESS.
  Activate whenever expanding world generation, resources, or RPG loot.
---

# World, Sub-Biome & RPG Content Checklist

Follow this exact order so server validation, 3D rendering, Terrain Atlas, 2D Edition, and tests stay 100% synchronized:

1. **Tile / Biome Constants (`server/config/gameConfig.js`):**
   - Register new tile IDs in `TILES` (base-36 safe up to `35`). Keep walkable tiles out of `SOLID_TILES` so `FlowField.js` paths stay clear.
2. **Items, Recipes & Shop (`server/config/items.js`, `recipes.js`, `socketHandler.js`):**
   - Define item `id`, `name`, `category`, `rarity`, `maxStack`, stats, and `description`.
   - Handle new consumable effects in `server/systems/InventorySystem.js` and add new wares to `SHOP_BUY` / `SHOP_SELL` in `server/sockets/socketHandler.js` + `client/src/ui/Panels3D.ts`.
3. **Gatherable Resource Nodes (`server/systems/ResourceSystem.js`):**
   - Register every new node `type` in `RESOURCE_NODE_DEFS` (Hard Invariant 2!).
4. **World Generation (`server/systems/WorldGenerator.js`):**
   - Use deterministic `hash2D` / `fbm2D` with `this.seed` (Test 2 asserts deterministic output!).
   - Keep `getBiomeAtTile()` returning the 5 canonical biomes; express sub-biomes via `subBiomes` + dedicated tile IDs so quests/bosses remain intact.
5. **Client 3D, Atlas & 2D Parity:**
   - `client/src/core/TextureFactory.ts`: add tile texture, register static tile ID in `terrainAtlasIds`, and add `32×32 → 64×64` 128-Bit item icons.
   - `client/src/world/VoxelModels.ts` & `client/src/chunks/ChunkManager.ts`: add 3D resource model + instanced biome props (skip decorative props in `low` preset).
   - `client/src/ui/HUD3D.ts`: add map colors across all 3 World Atlas styles (`atlas`, `parchment`, `tactical`).
   - `public/src/managers/AssetGenerator.js`: add matching `/2d` tile, flora, item, and creature sprites.
6. **Lock with Tests:**
   - Run `npm run typecheck; npm run build; npm test; npm run test:lowspec`.
