---
name: pixel-asset-128bit
description: >-
  Standards and workflow for creating or upgrading 128-Bit pixel art textures,
  JRPG item/status/dock icons, spritesheets, 9-slice UI frames, and low-poly 3D
  voxel models in PIXEL WILDERNESS. Activate when adding or modifying icons, tile
  textures, PNG assets, or 3D meshes.
---

# Pixel Asset 128-Bit Workflow

## Visual & Icon Craft Rules
- **Sharp Pixels Always:** Use `THREE.NearestFilter` (no blur/mipmap) on all 3D textures and `image-rendering: pixelated` on UI canvases/images.
- **2× Integer Retina Icon Pipeline (Crisp + Fast Decode):**
  - **60 Item Icons (`TextureFactory.ts`):** `32×32` handcrafted silhouette grid → selective dark ink outline `#0b101d` + soft 2.5D ground drop shadow + warm NW bevel + cool SE shade + white specular (`+`) → output at **`64×64`** (exact 2:1 ratio for `32px` slots, zero moiré & 4× faster decode). Never reuse identical shapes across weapon/armor/potion tiers.
  - **18 HUD Status Crests (`HUD3D.ts` `_buildStatusIcons128()`):** `24×24` → **`48×48`** shape-coded emblems (**Bronze-Gold Crest** = Vital, **Emerald Shield** = Buff, **Crimson-Gold Jagged Badge** = Debuff).
  - **14 HUD Dock Icons (`HUD3D.ts` `_mountDockIcons128()`):** `20×20` → **`40×40`** custom pixel art via `<img class="dock-px-ico" data-dock-ico="...">` (NO plain OS emojis on HUD buttons!).
- **Manifest Overrides (`client/public/assets/manifest.json`):** Keep `"icons": {}` unless supplying verified sharp 128-Bit PNG replacements (never let low-res legacy PNGs overwrite `TextureFactory.ts`).
- **3D Surface Grain:** Untextured voxel meshes must use `VoxelModels.mat()` so they inherit the shared `128×128` pixel-grain map + bumpMap (never flat plastic).

## Where to Edit
1. **Tile Textures, Terrain Atlas & Item Icons:** `client/src/core/TextureFactory.ts` (register new static ground tiles in `terrainAtlasIds` too!).
2. **3D Resource / Building / Tower Meshes:** `client/src/world/VoxelModels.ts`.
3. **HUD Status & Dock Icons:** `client/src/ui/HUD3D.ts`.
4. **2D Edition Parity:** `public/src/managers/AssetGenerator.js` (tiles, flora, items, & all 31 species).

## Verification
- Run `npm run typecheck; npm run build; npm test; npm run test:lowspec`.
