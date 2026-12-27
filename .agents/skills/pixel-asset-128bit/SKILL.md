---
name: pixel-asset-128bit
description: >-
  Standards and workflow for creating or upgrading 128-Bit pixel art textures,
  item/status icons, spritesheets, 9-slice UI frames, and low-poly 3D voxel
  models in PIXEL WILDERNESS. Activate when adding or modifying icons, tile
  textures, PNG assets, or 3D meshes.
---

# Pixel Asset 128-Bit Workflow

## Visual Rules
- **Sharp Pixels Always:** Use `THREE.NearestFilter` (no blur/mipmap) on all 3D textures and `image-rendering: pixelated` on UI canvases/images.
- **Consistent Lighting:** Top-left (NW) warm highlight + bottom-right (SE) cool shadow + `1px` dark ink outline (`#0b1120` or `#0c1220`) on all item & status icons.
- **3D Surface Grain:** Untextured voxel meshes must use `VoxelModels.mat()` so they inherit the shared `128×128` pixel-grain map + bumpMap (never flat plastic).

## Where to Edit
1. **Tile Textures & Item Icons:** `client/src/core/TextureFactory.ts`
   - Add new tile keys (`tile_13`..`tile_N`) inside `getVoxelMaterial()`.
   - Add new item icons inside `_generateItemIcons128()` (`32×32` logical grid auto-outlined and upscaled 4× to `128×128`).
2. **3D Resource / Building / Tower Meshes:** `client/src/world/VoxelModels.ts`
   - Add resource shapes inside `createResourceMesh(type)`.
3. **HUD Status Icons (16×16 → 48×48):** `client/src/ui/HUD3D.ts` (`_buildStatusIcons128()`).
   - Shape-coded frames: **Rounded Emblem** = Vital, **Shield/Hex** = Positive Buff, **Notched Diamond/Square** = Debuff.
4. **Static PNG Assets (`client/public/assets/`):**
   - Use `scripts/upgrade-all-128bit.mjs` (`npm run generate:128bit-all`) when regenerating PNGs.
   - If 9-slice UI PNG dimensions change, verify `border-image-slice` values in `client/src/styles/main.css`.

## Verification
- Run `npm run typecheck; npm run build` and confirm zero broken asset paths or TS errors.
