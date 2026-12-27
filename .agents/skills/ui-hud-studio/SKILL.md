---
name: ui-hud-studio
description: >-
  Workflow for designing, updating, or fixing HUD elements, in-game modals
  (Inventory [I], Compendium [K], World Atlas [M], Crafting [C], Shop [T]),
  drag-and-drop states, and UI VFX in PIXEL WILDERNESS. Activate when editing
  HTML panels, CSS styles, HUD3D, Panels3D, or MenuController3D.
---

# UI, HUD & Interactive VFX Workflow

## Core Design & Accessibility Rules
- **Shape + Symbol + Color (Never Color Alone):**
  - Valid Drop / Success: Cyan highlight + `✓`
  - Invalid Drop / Error: Crimson dashed border + `✖` (+ subtle horizontal shake)
  - Stat Comparison: `▲+N` green vs `▼-N` red
  - Status Icons: Shield frame = Buff, Notched Red/Violet frame = Debuff
- **Reduced Motion Compliance:** Any new CSS keyframe animation (shake, flash, pulse, glint) MUST have a `body.reduced-motion` override in `client/src/styles/main.css`.
- **DOM Binding Integrity (Test 1):** Every `document.getElementById('foo')` in `client/src/**/*.ts` MUST have an exact `id="foo"` element in `client/index.html`.

## Standard Edit Sequence
1. `client/index.html` — add/update modal markup, buttons, and exact DOM IDs.
2. `client/src/styles/main.css` — add compact, responsive pixel-art styles & `body.reduced-motion` rules.
3. `client/src/ui/Panels3D.ts` or `HUD3D.ts` — bind listeners, render state, and trigger micro-VFX (`_burstSlotVfx`, `_flashPaperDoll`).
4. `client/src/ui/MenuController3D.ts` — wire modal open hooks (`openModal`) and keyboard hotkeys if adding a new modal.
5. `client/src/main.ts` — refresh open modal on `world:snapshot` or `inventory:update` if needed.

## Verification
- Run `npm run typecheck; npm run build; npm test` (Test 1 automatically verifies zero missing HTML DOM IDs!).
