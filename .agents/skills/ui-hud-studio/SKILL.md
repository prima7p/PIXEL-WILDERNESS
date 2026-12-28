---
name: ui-hud-studio
description: >-
  Workflow for designing, updating, or fixing 128-Bit HUD elements, custom pixel
  UI components (buttons, toggles, sliders, radios, scrollbars, toasts), in-game
  modals (Inventory [I], Compendium [K], World Atlas [M], Crafting [C], Shop [T]),
  drag-and-drop states, and UI micro-FX in PIXEL WILDERNESS. Activate when editing
  HTML panels, CSS styles, HUD3D, Panels3D, or MenuController3D.
---

# 128-Bit UI, HUD & Interactive Micro-FX Studio

## Core Design, Layering & Accessibility Rules
- **Zero OS Default Controls:** Use custom 128-Bit styling in `client/src/styles/main.css` for all buttons (`.px-btn` 4-state 2.5D bevel + `:disabled` diagonal hatch), sliders (dynamic gold fill + `.range-val-pill` live `%`), toggles (`input.px-toggle`), radio chips (`.radio-chip`), dropdowns, scrollbars, and toasts (status icon badge + countdown progress bar).
- **Modal Layering Invariant:** `#modal-backdrop` (`z-index: 44`) sits beneath `.game-modal` (`z-index: 50`, above `.screen-overlay` `z-index: 40` so Settings/Credits never overlap behind Main Menu!).
- **Shape + Symbol + Color (Never Color Alone):**
  - Valid Drop / Success: Cyan highlight + `✓`
  - Invalid Drop / Error: Crimson dashed border + `✖` (+ subtle horizontal shake)
  - Stat Comparison: `▲+N` green vs `▼-N` red; Toast badges: `✓ / ✖ / ⚠ / ✦`
- **Strict Low-Spec & Reduced-Motion Overrides:** Every new CSS keyframe, glow, `box-shadow`, or transform animation MUST have clean disable rules under `body.perf-low` and `body.reduced-motion` (preserve `body.perf-low .pixel-panel { box-shadow: none !important; }` for `lowNoGlow`!).
- **DOM Binding Integrity (Test 1):** Every `document.getElementById('id')` in `client/src/**/*.ts` MUST have an exact `id="id"` in `client/index.html`. Keep hotbar/resource HUD zero-GC (reuse DOM nodes, no per-frame `innerHTML` rebuilds).

## Standard Edit Sequence
1. `client/index.html` — modal markup, `data-dock-ico`, and exact DOM IDs.
2. `client/src/styles/main.css` — 128-Bit styles, 3-theme support (`classic/neon/obsidian`), `content-visibility: auto` on long lists, & `perf-low` / `reduced-motion` overrides.
3. `client/src/ui/Panels3D.ts` or `HUD3D.ts` — bind state, rarity accents, pooled micro-FX, and zero-GC updates.
4. `client/src/ui/MenuController3D.ts` — modal hooks, button `_runBtnState()`, hotkeys (`[H]` is exclusively Mount in `GameWorld3D.ts`, `[F]` eat, `[X]` potion).

## Verification
- Run `npm run typecheck; npm run build; npm test; npm run test:lowspec`.
