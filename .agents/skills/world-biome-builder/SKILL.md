---
name: world-biome-builder
description: >-
  End-to-end checklist for adding new biomes, sub-biomes, terrain tiles,
  gatherable flora/ore nodes, items, crafting recipes, or ecosystem creatures
  across server and client in PIXEL WILDERNESS. Activate whenever expanding
  world generation, resources, or RPG loot.
---

# World, Sub-Biome & RPG Content Checklist

Follow this exact order so server validation, 3D rendering, World Atlas, and tests stay 100% synchronized:

1. **Tile / Biome Constants (`server/config/gameConfig.js`):**
   - Register new tile IDs in `TILES` (base-36 safe up to `35`). Keep walkable tiles out of `SOLID_TILES` so `FlowField.js` paths stay clear.
2. **Items & Recipes (`server/config/items.js`, `server/config/recipes.js`):**
   - Define item `id`, `name`, `category`, `rarity`, `maxStack`, stats, and `description`.
   - If adding new consumable effects (e.g., `staminaRestore`), handle them in `server/systems/InventorySystem.js`.
3. **Gatherable Resource Nodes (`server/systems/ResourceSystem.js`):**
   - Register every new node `type` in `RESOURCE_NODE_DEFS` with `name`, `maxHp`, `preferredTool`, `respawnMs`, `xp`, and `drops`.
4. **World Generation (`server/systems/WorldGenerator.js`):**
   - Use deterministic `hash2D` / `fbm2D` with `this.seed` (Test 2 asserts deterministic output!).
   - Keep `getBiomeAtTile()` returning the 5 canonical biomes; express sub-biomes via `subBiomes` + dedicated tile IDs so quests/bosses remain intact.
   - Emit ONLY node types registered in step 3.
5. **Client 3D & Atlas Sync:**
   - `client/src/core/TextureFactory.ts`: add tile texture + 128-Bit item icons.
   - `client/src/world/VoxelModels.ts`: add 3D voxel model for each new resource node.
   - `client/src/chunks/ChunkManager.ts`: add instanced biome/sub-biome ground props.
   - `client/src/ui/HUD3D.ts`: add map colors for new tile IDs across all 3 map styles (`atlas`, `parchment`, `tactical`).
6. **Lock with Test:**
   - Update `tests/game.test.js` Test 2 sample chunks/items if adding new zones or core items, then run `npm test`.
