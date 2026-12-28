---
name: visual-vfx-lighting-director
description: >-
  Art direction and workflow for 128-Bit visual themes (Classic, Neon 128-Bit,
  Obsidian), Day/Night lighting, biome fog, weather atmosphere, and 3D Combat VFX
  (weapon slash arcs, boss danger zones, hitstop, particles) in PIXEL WILDERNESS.
  Activate when editing VFXManager, LightingController, or combat/weather visuals.
---

# Visual Art Direction, Lighting & 3D VFX Director

## Palette & Theme Consistency
- **Core Palette:** Deep Charcoal (`#0b101d` / `#131b29`), Warm Amber Gold (`#f59e0b` / `#fde047`), and Luminous Cyan (`#22d3ee` / `#38bdf8`).
- **3 Live Themes (`LightingController.ts` & `main.css`):**
  - `classic`: Warm wood/bronze bevels, golden sunset dusk, soft warm campfire glow.
  - `neon`: Cyber indigo-violet panels, dual cyan/magenta rim lights, cyan accents.
  - `obsidian`: Volcanic dark obsidian-purple panels, molten orange-crimson accents.
- Always update all 3 theme variants whenever styling new HUD panels, buttons, or lighting accents.

## Combat & World VFX Rules (`VFXManager.ts` + `GameWorld3D.ts`)
- **Readability Priority:** Action VFX (weapon slash arc, boss crimson-gold AoE warning zone, hit flash, damage numbers) must read more clearly than ambient weather/spores, and NEVER cover HUD bars or block character silhouette.
- **Weapon-Coded Slash Trails:** Match `spawnWeaponSlashArc()` color to `weaponId` (`dragon_blade` molten orange, `mythril_sword` sky cyan, `iron_sword` steel silver, `stone_sword` slate, default amber).
- **Safe Presets & Comfort Mode:**
  - Respect `PresetLimits` (`low`, `medium`, `high`): `low` MUST spawn **0 particles, 0 sprites, 0 rings, 0 screen shake**.
  - Respect `reducedMotion` (Mode Nyaman): disable hitstop, harsh white flashes (use soft amber flash), and camera shake.

## Verification
- Run `npm run typecheck; npm run build; npm run test:lowspec` (confirm `lowNoParticles`, `lowNoGlow`, and `lowNoShake` all PASS).
