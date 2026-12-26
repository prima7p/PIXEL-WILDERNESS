/**
 * Pixel Wilderness 3D — Full 54-Model AAA-Motion Pixel-Art Voxel `.glb` Generator
 *
 * Every single one of the 54 entities in Pixel Wilderness 3D has dense, smooth-eased
 * glTF 2.0 keyframe animations (translation, quaternion rotation, and squash-and-stretch scale):
 * - 4 Hero Classes: 8 unique class-choreographed clips (`Idle, Walk, Run, Attack, Gather, Build, Hurt, Death`)
 * - 20 Monsters & 5 Bosses: 4 archetype-specific clips (`Idle, Walk/Chase, Attack, Hurt`)
 * - 16 Buildings & 6 Towers: living `Idle` motion (dancing flames, spinning crystals, turret scans, swaying crops)
 * - 14 Resource Nodes: organic wind sway, shimmering crystals, and breathing/looking wildlife
 *
 * Run: `npm run generate:models` or `node scripts/generate-voxel-glb.mjs --sync-manifest`
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PixelAtlas, GLBModelBuilder, addCommonTiles, bakeTrack, bell, easeInOut } from './lib/glbBuilder.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '../client/public/assets/models');
const MANIFEST_PATH = path.resolve(__dirname, '../client/public/assets/manifest.json');
const TAU = Math.PI * 2;

// ============================================================================
// PART A: 4 HERO CLASSES (`ranger`, `knight`, `mage`, `builder`) — 8 Smooth Clips
// ============================================================================
function addHeroAnimations(glb, kind, nodes) {
  const { rootIdx, bodyIdx, headIdx, capeIdx, leftArmIdx, rightArmIdx, leftLegIdx, rightLegIdx } = nodes;

  // 1. IDLE — natural breathing + subtle torso sway + curious head glance + cape billow
  glb.addAnimation('Idle', [
    bakeTrack(bodyIdx, 'translation', 1.8, 16, (u) => [0, 0.48 + Math.sin(u * TAU) * 0.032, 0]),
    bakeTrack(bodyIdx, 'rotation', 1.8, 16, (u) => [Math.sin(u * TAU) * 0.03, Math.sin(u * TAU) * 0.04, Math.cos(u * TAU) * 0.02]),
    bakeTrack(bodyIdx, 'scale', 1.8, 16, (u) => {
      const b = Math.sin(u * TAU) * 0.022;
      return [1 - b * 0.5, 1 + b, 1 - b * 0.5];
    }),
    bakeTrack(headIdx, 'rotation', 1.8, 16, (u) => [Math.sin(u * TAU) * 0.04, Math.sin(u * TAU) * 0.14, 0]),
    bakeTrack(capeIdx, 'rotation', 1.8, 16, (u) => [0.16 + Math.sin(u * TAU - 0.8) * 0.09, 0, Math.sin(u * TAU) * 0.04]),
    bakeTrack(leftArmIdx, 'rotation', 1.8, 16, (u) => [0.06 + Math.sin(u * TAU) * 0.07, 0, 0.08 + Math.cos(u * TAU) * 0.04]),
    bakeTrack(rightArmIdx, 'rotation', 1.8, 16, (u) => [-0.14 - Math.sin(u * TAU) * 0.07, 0, -0.08 - Math.cos(u * TAU) * 0.04])
  ]);

  // 2. WALK — athletic double-bounce stride + counter-torso yaw twist + trailing cape
  glb.addAnimation('Walk', [
    bakeTrack(leftLegIdx, 'rotation', 0.72, 16, (u) => [Math.sin(u * TAU) * 0.68, 0, 0]),
    bakeTrack(rightLegIdx, 'rotation', 0.72, 16, (u) => [-Math.sin(u * TAU) * 0.68, 0, 0]),
    bakeTrack(leftArmIdx, 'rotation', 0.72, 16, (u) => [-Math.sin(u * TAU) * 0.56, 0, 0.07]),
    bakeTrack(rightArmIdx, 'rotation', 0.72, 16, (u) => [Math.sin(u * TAU) * 0.52 - 0.12, 0, -0.07]),
    bakeTrack(bodyIdx, 'translation', 0.72, 16, (u) => [Math.sin(u * TAU) * 0.025, 0.48 + Math.abs(Math.sin(u * TAU)) * 0.075, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.72, 16, (u) => [0.06, -Math.sin(u * TAU) * 0.14, Math.sin(u * TAU) * 0.045]),
    bakeTrack(headIdx, 'rotation', 0.72, 16, (u) => [-0.04, Math.sin(u * TAU) * 0.10, -Math.sin(u * TAU) * 0.03]),
    bakeTrack(capeIdx, 'rotation', 0.72, 16, (u) => [0.32 + Math.abs(Math.sin(u * TAU - 0.5)) * 0.18, 0, Math.sin(u * TAU) * 0.08])
  ]);

  // 3. RUN — dynamic forward sprint lean + high drive + dramatic streaming cape
  glb.addAnimation('Run', [
    bakeTrack(leftLegIdx, 'rotation', 0.46, 16, (u) => [Math.sin(u * TAU) * 1.05, 0, 0]),
    bakeTrack(rightLegIdx, 'rotation', 0.46, 16, (u) => [-Math.sin(u * TAU) * 1.05, 0, 0]),
    bakeTrack(leftArmIdx, 'rotation', 0.46, 16, (u) => [-Math.sin(u * TAU) * 0.96 - 0.15, 0, 0.12]),
    bakeTrack(rightArmIdx, 'rotation', 0.46, 16, (u) => [Math.sin(u * TAU) * 0.88 - 0.25, 0, -0.12]),
    bakeTrack(bodyIdx, 'translation', 0.46, 16, (u) => [Math.sin(u * TAU) * 0.035, 0.47 + Math.abs(Math.sin(u * TAU)) * 0.11, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.46, 16, (u) => [0.24 + Math.abs(Math.cos(u * TAU)) * 0.05, -Math.sin(u * TAU) * 0.22, Math.sin(u * TAU) * 0.07]),
    bakeTrack(headIdx, 'rotation', 0.46, 16, (u) => [-0.18, Math.sin(u * TAU) * 0.16, 0]),
    bakeTrack(capeIdx, 'rotation', 0.46, 16, (u) => [0.68 + Math.sin(u * TAU * 2) * 0.16, 0, Math.sin(u * TAU) * 0.12])
  ]);

  // 4. ATTACK — UNIQUE PER CLASS!
  if (kind === 'ranger') {
    // Sideways archer stance -> tense bow draw -> crisp release recoil
    glb.addAnimation('Attack', [
      bakeTrack(bodyIdx, 'rotation', 0.46, 16, (u) => {
        const draw = bell(u, 0.35, 0.35);
        const snap = bell(u, 0.72, 0.26);
        return [-0.06 * snap, -0.52 * draw + 0.12 * snap, 0];
      }),
      bakeTrack(rightArmIdx, 'rotation', 0.46, 16, (u) => {
        const aim = bell(u, 0.42, 0.42);
        const recoil = bell(u, 0.72, 0.24);
        return [-1.45 * aim - 0.25 * recoil, -0.35 * aim, -0.12 * recoil];
      }),
      bakeTrack(leftArmIdx, 'rotation', 0.46, 16, (u) => {
        const pull = bell(u, 0.42, 0.36);
        const release = bell(u, 0.72, 0.26);
        return [-1.35 * pull + 0.45 * release, 0.65 * pull, 0.2 * release];
      }),
      bakeTrack(capeIdx, 'rotation', 0.46, 16, (u) => [0.22 + bell(u, 0.70, 0.3) * 0.38, 0, 0])
    ]);
  } else if (kind === 'knight') {
    // Heroic shield brace + high wind-up -> powerful diagonal broadsword cleave + follow-through
    glb.addAnimation('Attack', [
      bakeTrack(bodyIdx, 'rotation', 0.48, 16, (u) => {
        const wind = bell(u, 0.24, 0.24);
        const slash = bell(u, 0.60, 0.32);
        return [-0.14 * wind + 0.26 * slash, -0.45 * wind + 0.58 * slash, 0.08 * slash];
      }),
      bakeTrack(rightArmIdx, 'rotation', 0.48, 16, (u) => {
        const wind = bell(u, 0.25, 0.25);
        const strike = bell(u, 0.58, 0.30);
        return [-2.35 * wind + 0.42 * strike - 0.2, 0.35 * strike, -0.45 * wind + 0.35 * strike];
      }),
      bakeTrack(leftArmIdx, 'rotation', 0.48, 16, (u) => {
        const brace = bell(u, 0.52, 0.45);
        return [-0.95 * brace, 0.55 * brace, 0.15 * brace];
      }),
      bakeTrack(capeIdx, 'rotation', 0.48, 16, (u) => [0.18 + bell(u, 0.62, 0.32) * 0.55, 0, 0])
    ]);
  } else if (kind === 'mage') {
    // Arcane staff lift + skyward energy charge + forward spell burst!
    glb.addAnimation('Attack', [
      bakeTrack(bodyIdx, 'translation', 0.52, 16, (u) => [0, 0.48 + bell(u, 0.36, 0.34) * 0.14, 0]),
      bakeTrack(bodyIdx, 'rotation', 0.52, 16, (u) => [-0.18 * bell(u, 0.32, 0.30) + 0.22 * bell(u, 0.68, 0.28), 0, 0]),
      bakeTrack(rightArmIdx, 'rotation', 0.52, 16, (u) => {
        const charge = bell(u, 0.34, 0.32);
        const cast = bell(u, 0.68, 0.28);
        return [-2.45 * charge - 1.25 * cast, 0, -0.25 * charge];
      }),
      bakeTrack(leftArmIdx, 'rotation', 0.52, 16, (u) => {
        const charge = bell(u, 0.36, 0.34);
        const cast = bell(u, 0.68, 0.28);
        return [-1.9 * charge - 1.1 * cast, 0.35 * cast, 0.38 * charge];
      }),
      bakeTrack(capeIdx, 'rotation', 0.52, 16, (u) => [0.20 + bell(u, 0.68, 0.32) * 0.65, 0, 0])
    ]);
  } else {
    // Engineer heavy two-handed overhead wrench/hammer slam!
    glb.addAnimation('Attack', [
      bakeTrack(bodyIdx, 'rotation', 0.50, 16, (u) => [-0.22 * bell(u, 0.28, 0.28) + 0.36 * bell(u, 0.62, 0.28), 0, 0]),
      bakeTrack(bodyIdx, 'scale', 0.50, 16, (u) => {
        const impact = bell(u, 0.62, 0.18);
        return [1 + impact * 0.10, 1 - impact * 0.10, 1 + impact * 0.10];
      }),
      bakeTrack(rightArmIdx, 'rotation', 0.50, 16, (u) => [-2.55 * bell(u, 0.28, 0.28) + 0.28 * bell(u, 0.62, 0.26), 0, -0.15 * bell(u, 0.28, 0.28)]),
      bakeTrack(leftArmIdx, 'rotation', 0.50, 16, (u) => [-2.25 * bell(u, 0.28, 0.28) + 0.20 * bell(u, 0.62, 0.26), 0.25 * bell(u, 0.5, 0.4), 0.15 * bell(u, 0.28, 0.28)])
    ]);
  }

  // 5. GATHER — rhythmic wind-up + crisp impact dip (chopping wood / mining ore)
  glb.addAnimation('Gather', [
    bakeTrack(rightArmIdx, 'rotation', 0.50, 16, (u) => [-2.15 * bell(u, 0.30, 0.30) + 0.15 * bell(u, 0.68, 0.24) - 0.25, 0, -0.12]),
    bakeTrack(leftArmIdx, 'rotation', 0.50, 16, (u) => [-1.35 * bell(u, 0.30, 0.30) - 0.15, 0.30, 0.10]),
    bakeTrack(bodyIdx, 'rotation', 0.50, 16, (u) => [-0.14 * bell(u, 0.30, 0.28) + 0.28 * bell(u, 0.66, 0.26), -0.18 * bell(u, 0.30, 0.28) + 0.16 * bell(u, 0.66, 0.26), 0]),
    bakeTrack(bodyIdx, 'translation', 0.50, 16, (u) => [0, 0.48 - bell(u, 0.66, 0.22) * 0.06, 0])
  ]);

  // 6. BUILD — brisk energetic double-tap hammering motion
  glb.addAnimation('Build', [
    bakeTrack(rightArmIdx, 'rotation', 0.48, 16, (u) => {
      const tap1 = bell(u, 0.25, 0.22);
      const tap2 = bell(u, 0.72, 0.22);
      return [-1.65 * (tap1 + tap2) - 0.35, 0, -0.1];
    }),
    bakeTrack(bodyIdx, 'rotation', 0.48, 16, (u) => [0.16 + Math.sin(u * TAU * 2) * 0.08, 0, 0]),
    bakeTrack(headIdx, 'rotation', 0.48, 16, (u) => [0.22, Math.sin(u * TAU) * 0.08, 0])
  ]);

  // 7. HURT — snappy knockback stagger + head snap + elastic squash recovery
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.34, 12, (u) => [-0.42 * bell(u, 0.30, 0.30), 0.18 * bell(u, 0.30, 0.30), 0.12 * bell(u, 0.30, 0.30)]),
    bakeTrack(bodyIdx, 'scale', 0.34, 12, (u) => {
      const p = bell(u, 0.28, 0.25);
      return [1 + p * 0.16, 1 - p * 0.14, 1 + p * 0.16];
    }),
    bakeTrack(headIdx, 'rotation', 0.34, 12, (u) => [-0.35 * bell(u, 0.34, 0.32), 0, 0]),
    bakeTrack(leftArmIdx, 'rotation', 0.34, 12, (u) => [-0.65 * bell(u, 0.30, 0.30), 0, 0.55 * bell(u, 0.30, 0.30)]),
    bakeTrack(rightArmIdx, 'rotation', 0.34, 12, (u) => [-0.65 * bell(u, 0.30, 0.30), 0, -0.55 * bell(u, 0.30, 0.30)])
  ]);

  // 8. DEATH — dramatic stumble backward -> collapse flat with splayed limbs
  glb.addAnimation('Death', [
    bakeTrack(rootIdx, 'rotation', 0.55, 16, (u) => [-easeInOut(u) * (Math.PI / 2), 0, Math.sin(u * Math.PI) * 0.15]),
    bakeTrack(rootIdx, 'translation', 0.55, 16, (u) => [0, easeInOut(u) * 0.20, -easeInOut(u) * 0.35]),
    bakeTrack(leftArmIdx, 'rotation', 0.55, 16, (u) => [-easeInOut(u) * 0.8, 0, easeInOut(u) * 0.75]),
    bakeTrack(rightArmIdx, 'rotation', 0.55, 16, (u) => [-easeInOut(u) * 0.6, 0, -easeInOut(u) * 0.85]),
    bakeTrack(leftLegIdx, 'rotation', 0.55, 16, (u) => [0, 0, easeInOut(u) * 0.18]),
    bakeTrack(rightLegIdx, 'rotation', 0.55, 16, (u) => [0, 0, -easeInOut(u) * 0.18])
  ]);
}

function buildHeroClass(kind) {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);

  const pal = {
    ranger: { main: '#2d6a3e', hi: '#3f8f54', dark: '#1a4225', tunic: '#7c4a26', accent: '#eab308', boots: '#4a2d18', glow: [0.3, 0.9, 0.5] },
    knight: { main: '#94a3b8', hi: '#cbd5e1', dark: '#475569', tunic: '#64748b', accent: '#dc2626', boots: '#334155', glow: [0.95, 0.3, 0.2] },
    mage: { main: '#4c2c8c', hi: '#7c4dff', dark: '#291552', tunic: '#3b2070', accent: '#f59e0b', boots: '#2e1d12', glow: [0.3, 0.85, 1.0] },
    builder: { main: '#d97706', hi: '#fbbf24', dark: '#92400e', tunic: '#7c4a26', accent: '#38bdf8', boots: '#452815', glow: [0.22, 0.8, 1.0] }
  }[kind];

  atlas.defineTile('cloth', ({ fill, px }) => {
    fill(pal.main); px(0, 0, 16, 3, pal.hi); px(0, 12, 16, 4, pal.dark); px(4, 4, 8, 6, pal.hi);
  });
  atlas.defineTile('cape', ({ fill, px }) => {
    fill(pal.dark); px(0, 0, 16, 2, pal.hi); px(6, 2, 4, 12, pal.main); px(0, 14, 16, 2, pal.accent);
  });
  atlas.defineTile('tunic', ({ fill, px }) => {
    fill(pal.tunic); px(0, 0, 16, 3, pal.main); px(0, 10, 16, 3, '#3b2210'); px(6, 10, 4, 3, pal.accent);
    px(2, 3, 2, 7, pal.dark); px(12, 3, 2, 7, pal.dark);
  });
  atlas.defineTile('face', ({ fill, px }) => {
    if (kind === 'knight') {
      fill('#94a3b8'); px(0, 0, 16, 3, '#cbd5e1'); px(2, 6, 12, 3, '#0f172a');
      px(7, 6, 2, 8, '#334155'); px(4, 11, 2, 2, '#1e293b'); px(10, 11, 2, 2, '#1e293b');
      return;
    }
    fill('#f0c299'); px(0, 0, 16, 4, pal.main); px(2, 4, 12, 2, '#5e3a20');
    px(3, 7, 3, 3, '#1e293b'); px(4, 7, 1, 1, '#ffffff');
    px(10, 7, 3, 3, '#1e293b'); px(11, 7, 1, 1, '#ffffff');
    px(6, 12, 4, 1, '#c98a63');
  });
  atlas.defineTile('boots', ({ fill, px }) => { fill(pal.boots); px(0, 0, 16, 4, pal.tunic); px(0, 13, 16, 3, '#1c120a'); });
  atlas.defineTile('sleeve', ({ fill, px }) => { fill(pal.main); px(0, 10, 16, 4, pal.boots); px(0, 14, 16, 2, kind === 'knight' ? '#cbd5e1' : '#f0c299'); });
  atlas.defineTile('accent_glow', ({ fill, px }) => { fill(pal.accent); px(3, 3, 10, 10, '#ffffff'); });

  const glb = new GLBModelBuilder(kind, atlas);
  const glowMat = glb.addEmissiveMaterial(`${kind}_glow`, pal.glow);
  const rootIdx = glb.addNode({ name: `${kind}_root` });

  const torso = glb.mesh(0);
  torso.addBox(0.46, 0.56, 0.28, 0, 0.28, 0, { front: 'tunic', back: 'cape', side: 'tunic', top: 'cloth', bottom: 'boots' });
  if (kind === 'ranger') {
    torso.addBox(0.14, 0.42, 0.12, 0.14, 0.34, -0.2, 'boots', [0, 0, -0.35]);
    torso.addBox(0.05, 0.14, 0.05, 0.22, 0.56, -0.2, 'iron', [0, 0, -0.35]);
    torso.addBox(0.05, 0.14, 0.05, 0.17, 0.58, -0.21, 'gold', [0, 0, -0.35]);
  } else if (kind === 'knight') {
    torso.addBox(0.50, 0.34, 0.34, 0, 0.36, 0, 'iron');
  } else if (kind === 'mage') {
    torso.addBox(0.50, 0.22, 0.34, 0, 0.08, 0, 'cloth');
  } else {
    torso.addBox(0.32, 0.34, 0.16, 0, 0.32, -0.21, 'plank');
    torso.addBox(0.10, 0.18, 0.10, 0.10, 0.52, -0.22, 'iron');
  }
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, translation: [0, 0.48, 0], primitives: [torso] });

  const head = glb.mesh(0);
  const headGlow = glb.mesh(glowMat);
  head.addBox(0.44, 0.42, 0.42, 0, 0.22, 0, { front: 'face', back: 'cloth', side: 'cloth', top: 'cloth', bottom: 'boots' });
  if (kind === 'ranger') {
    head.addBox(0.50, 0.14, 0.48, 0, 0.42, -0.02, 'cloth');
    head.addBox(0.30, 0.14, 0.22, 0, 0.36, -0.26, 'cape');
  } else if (kind === 'knight') {
    head.addBox(0.48, 0.46, 0.46, 0, 0.24, 0, { front: 'face', side: 'iron', back: 'iron', top: 'iron', bottom: 'dark_stone' });
    head.addBox(0.12, 0.24, 0.44, 0, 0.56, -0.04, 'accent_glow');
  } else if (kind === 'mage') {
    head.addBox(0.74, 0.09, 0.74, 0, 0.42, 0, 'cloth');
    head.addBox(0.44, 0.14, 0.44, 0, 0.52, 0, 'gold');
    head.addBox(0.34, 0.24, 0.34, 0, 0.68, -0.04, 'cloth', [-0.15, 0, 0]);
    head.addBox(0.18, 0.22, 0.18, 0, 0.88, -0.10, 'cloth', [-0.28, 0, 0]);
  } else {
    head.addBox(0.50, 0.20, 0.48, 0, 0.40, 0, 'cloth');
    headGlow.addBox(0.14, 0.12, 0.08, -0.11, 0.38, 0.24, 'accent_glow');
    headGlow.addBox(0.14, 0.12, 0.08, 0.11, 0.38, 0.24, 'accent_glow');
  }
  const headIdx = glb.addNode({ name: 'head', parent: bodyIdx, translation: [0, 0.56, 0], primitives: [head, headGlow] });

  const cape = glb.mesh(0);
  cape.addBox(0.48, 0.62, 0.06, 0, -0.31, 0, 'cape');
  const capeIdx = glb.addNode({ name: 'cape', parent: bodyIdx, translation: [0, 0.54, -0.17], rotation: [0.16, 0, 0], primitives: [cape] });

  const lArm = glb.mesh(0);
  lArm.addBox(0.18, 0.16, 0.22, 0, -0.04, 0, kind === 'knight' ? 'iron' : 'cloth');
  lArm.addBox(0.15, 0.46, 0.16, 0, -0.26, 0, 'sleeve');
  if (kind === 'knight') {
    lArm.addBox(0.10, 0.52, 0.42, -0.12, -0.30, 0.14, 'iron');
    lArm.addBox(0.12, 0.20, 0.18, -0.13, -0.30, 0.14, 'gold');
  }
  const leftArmIdx = glb.addNode({ name: 'leftArm', parent: bodyIdx, translation: [-0.32, 0.50, 0], primitives: [lArm] });

  const rArm = glb.mesh(0);
  const rArmGlow = glb.mesh(glowMat);
  rArm.addBox(0.18, 0.16, 0.22, 0, -0.04, 0, kind === 'knight' ? 'iron' : 'cloth');
  rArm.addBox(0.15, 0.46, 0.16, 0, -0.26, 0, 'sleeve');
  if (kind === 'ranger') {
    rArm.addBox(0.06, 0.64, 0.07, 0, -0.44, 0.24, 'bark');
    rArm.addBox(0.05, 0.14, 0.14, 0, -0.14, 0.18, 'plank');
    rArm.addBox(0.05, 0.14, 0.14, 0, -0.74, 0.18, 'plank');
  } else if (kind === 'knight') {
    rArm.addBox(0.08, 0.08, 0.24, 0, -0.42, 0.10, 'bark');
    rArm.addBox(0.28, 0.08, 0.08, 0, -0.42, 0.22, 'gold');
    rArm.addBox(0.12, 0.06, 0.72, 0, -0.42, 0.60, 'iron');
  } else if (kind === 'mage') {
    rArm.addBox(0.08, 1.32, 0.08, 0, -0.10, 0.20, 'bark');
    rArmGlow.addBox(0.20, 0.26, 0.20, 0, 0.62, 0.20, 'accent_glow');
  } else {
    rArm.addBox(0.07, 0.07, 0.56, 0, -0.42, 0.24, 'bark');
    rArm.addBox(0.24, 0.20, 0.18, 0, -0.42, 0.54, 'iron');
  }
  const rightArmIdx = glb.addNode({ name: 'rightArm', parent: bodyIdx, translation: [0.32, 0.50, 0], primitives: [rArm, rArmGlow] });

  const leg = glb.mesh(0);
  leg.addBox(0.18, 0.48, 0.20, 0, -0.24, 0, 'boots');
  const leftLegIdx = glb.addNode({ name: 'leftLeg', parent: rootIdx, translation: [-0.12, 0.48, 0], primitives: [leg] });
  const rightLegIdx = glb.addNode({ name: 'rightLeg', parent: rootIdx, translation: [0.12, 0.48, 0], primitives: [leg] });

  addHeroAnimations(glb, kind, { rootIdx, bodyIdx, headIdx, capeIdx, leftArmIdx, rightArmIdx, leftLegIdx, rightLegIdx });
  return glb.buildGLB();
}

// ============================================================================
// PART B: ALL 16 BUILDINGS & DEFENSIVE TOWERS (WITH LIVING `Idle` ANIMATIONS)
// ============================================================================
function addSubtleIdlePulse(glb, nodeIdx, amp = 0.012, period = 2.6) {
  glb.addAnimation('Idle', [
    bakeTrack(nodeIdx, 'scale', period, 12, (u) => {
      const s = Math.sin(u * TAU) * amp;
      return [1 - s * 0.4, 1 + s, 1 - s * 0.4];
    })
  ]);
}

function addFlameAnimation(glb, flameIdx, period = 0.72) {
  glb.addAnimation('Idle', [
    bakeTrack(flameIdx, 'scale', period, 16, (u) => {
      const w1 = Math.sin(u * TAU);
      const w2 = Math.sin(u * TAU * 2 + 0.7);
      const sy = 1.0 + w1 * 0.16 + w2 * 0.09;
      const sxz = 1.0 - w1 * 0.06 + Math.cos(u * TAU * 2) * 0.04;
      return [sxz, sy, sxz];
    }),
    bakeTrack(flameIdx, 'rotation', period, 16, (u) => [
      Math.sin(u * TAU * 2) * 0.07,
      Math.sin(u * TAU) * 0.22,
      Math.cos(u * TAU) * 0.07
    ])
  ]);
}

function addCrystalOrbitAnimation(glb, crystalIdx, baseY, period = 2.4) {
  glb.addAnimation('Idle', [
    bakeTrack(crystalIdx, 'translation', period, 20, (u) => [0, baseY + Math.sin(u * TAU) * 0.14, 0]),
    bakeTrack(crystalIdx, 'rotation', period, 20, (u) => [Math.sin(u * TAU) * 0.10, u * TAU, Math.cos(u * TAU) * 0.08]),
    bakeTrack(crystalIdx, 'scale', period, 20, (u) => {
      const p = 1 + Math.sin(u * TAU * 2) * 0.06;
      return [p, p, p];
    })
  ]);
}

function buildWoodenWall() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  const glb = new GLBModelBuilder('wooden_wall', atlas);
  const m = glb.mesh(0);
  for (const lx of [-0.37, -0.125, 0.125, 0.37]) {
    m.addBox(0.22, 0.96, 0.24, lx, 0.48, 0, { top: 'log_end', bottom: 'log_end', side: 'bark' });
    m.addBox(0.14, 0.18, 0.16, lx, 1.05, 0, 'plank');
  }
  m.addBox(1.0, 0.14, 0.30, 0, 0.34, 0, 'plank');
  m.addBox(1.0, 0.14, 0.30, 0, 0.76, 0, 'plank');
  const rootIdx = glb.addNode({ name: 'wooden_wall_root', primitives: [m] });
  addSubtleIdlePulse(glb, rootIdx, 0.006, 3.2);
  return glb.buildGLB();
}

function buildStoneWall() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  const glb = new GLBModelBuilder('stone_wall', atlas);
  const m = glb.mesh(0);
  m.addBox(1.0, 1.12, 0.92, 0, 0.56, 0, 'stone');
  m.addBox(1.0, 0.14, 0.98, 0, 0.07, 0, 'dark_stone');
  for (const [cx, cz, tile] of [[-0.32, -0.28, 'stone'], [0.32, 0.28, 'stone'], [0.32, -0.28, 'dark_stone'], [-0.32, 0.28, 'dark_stone']]) {
    m.addBox(0.32, 0.24, 0.32, cx, 1.24, cz, tile);
  }
  const rootIdx = glb.addNode({ name: 'stone_wall_root', primitives: [m] });
  addSubtleIdlePulse(glb, rootIdx, 0.004, 3.6);
  return glb.buildGLB();
}

function buildGate() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  const glb = new GLBModelBuilder('gate', atlas);
  const m = glb.mesh(0);
  m.addBox(0.24, 1.38, 0.32, -0.38, 0.69, 0, 'bark');
  m.addBox(0.24, 1.38, 0.32, 0.38, 0.69, 0, 'bark');
  m.addBox(1.02, 0.24, 0.36, 0, 1.36, 0, 'bark');
  const rootIdx = glb.addNode({ name: 'gate_root', primitives: [m] });

  const door = glb.mesh(0);
  door.addBox(0.56, 0.92, 0.14, 0, 0.48, 0, 'plank');
  door.addBox(0.56, 0.10, 0.18, 0, 0.32, 0, 'iron');
  door.addBox(0.56, 0.10, 0.18, 0, 0.72, 0, 'iron');
  door.addBox(0.10, 0.12, 0.20, 0.14, 0.52, 0, 'gold');
  const doorIdx = glb.addNode({ name: 'gate_door', parent: rootIdx, primitives: [door] });
  glb.addAnimation('Idle', [
    bakeTrack(doorIdx, 'rotation', 3.0, 12, (u) => [0, Math.sin(u * TAU) * 0.03, 0])
  ]);
  return glb.buildGLB();
}

function buildFloor() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  const glb = new GLBModelBuilder('floor', atlas);
  const m = glb.mesh(0);
  m.addBox(1.0, 0.12, 1.0, 0, 0.06, 0, 'plank');
  const rootIdx = glb.addNode({ name: 'floor_root', primitives: [m] });
  addSubtleIdlePulse(glb, rootIdx, 0.002, 4.0);
  return glb.buildGLB();
}

function buildRoof() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('roof_red', ({ fill, px, S }) => {
    fill('#a83c2f');
    for (let y = 0; y < S; y += 4) {
      px(0, y, S, 1, '#5e1e17'); px(0, y + 1, S, 1, '#cf594a');
      for (let x = y % 8 === 0 ? 0 : 4; x < S; x += 8) px(x, y, 1, 4, '#73251d');
    }
  });
  const glb = new GLBModelBuilder('roof', atlas);
  const m = glb.mesh(0);
  m.addBox(1.06, 0.16, 1.06, 0, 1.76, 0, 'roof_red');
  m.addBox(0.76, 0.16, 0.76, 0, 1.92, 0, 'roof_red');
  m.addBox(0.44, 0.16, 0.44, 0, 2.08, 0, 'roof_red');
  const rootIdx = glb.addNode({ name: 'roof_root', primitives: [m] });
  addSubtleIdlePulse(glb, rootIdx, 0.005, 3.2);
  return glb.buildGLB();
}

function buildStorageChest() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('chest_wood', ({ fill, px, border }) => {
    fill('#a3652e'); border('#4a2910');
    px(1, 5, 14, 1, '#5e3516'); px(1, 10, 14, 1, '#5e3516');
    px(2, 2, 12, 2, '#c98647'); px(2, 7, 12, 2, '#b87639');
  });
  const glb = new GLBModelBuilder('storage_chest', atlas);
  const base = glb.mesh(0);
  base.addBox(0.76, 0.36, 0.56, 0, 0.18, 0, 'chest_wood');
  base.addBox(0.08, 0.36, 0.60, -0.26, 0.18, 0, 'dark_stone');
  base.addBox(0.08, 0.36, 0.60, 0.26, 0.18, 0, 'dark_stone');
  const rootIdx = glb.addNode({ name: 'storage_chest_root', primitives: [base] });

  // Articulated hinged lid with gentle periodic peek/breathe!
  const lid = glb.mesh(0);
  lid.addBox(0.78, 0.16, 0.58, 0, 0.08, 0.28, 'chest_wood');
  lid.addBox(0.72, 0.09, 0.46, 0, 0.20, 0.28, 'chest_wood');
  lid.addBox(0.08, 0.22, 0.60, -0.26, 0.11, 0.28, 'dark_stone');
  lid.addBox(0.08, 0.22, 0.60, 0.26, 0.11, 0.28, 'dark_stone');
  lid.addBox(0.14, 0.18, 0.08, 0, 0.02, 0.57, 'gold');
  const lidIdx = glb.addNode({ name: 'lid', parent: rootIdx, translation: [0, 0.36, -0.28], primitives: [lid] });
  glb.addAnimation('Idle', [
    bakeTrack(lidIdx, 'rotation', 3.4, 16, (u) => [-bell(u, 0.5, 0.18) * 0.14, 0, 0])
  ]);
  return glb.buildGLB();
}

function buildWorkbench() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('bench_top', ({ fill, px, border }) => {
    fill('#b87c45'); border('#4d2e14'); px(2, 2, 12, 12, '#c98d53');
    px(5, 2, 1, 12, '#6b4124'); px(10, 2, 1, 12, '#6b4124');
    px(2, 5, 12, 1, '#6b4124'); px(2, 10, 12, 1, '#6b4124');
  });
  const glb = new GLBModelBuilder('workbench', atlas);
  const m = glb.mesh(0);
  m.addBox(0.92, 0.16, 0.80, 0, 0.62, 0, { top: 'bench_top', side: 'plank', bottom: 'bark' });
  for (const [lx, lz] of [[-0.34, -0.28], [0.34, -0.28], [-0.34, 0.28], [0.34, 0.28]]) m.addBox(0.14, 0.54, 0.14, lx, 0.27, lz, 'bark');
  m.addBox(0.68, 0.08, 0.56, 0, 0.20, 0, 'plank');
  m.addBox(0.28, 0.16, 0.18, -0.18, 0.78, 0.04, 'dark_stone');
  const rootIdx = glb.addNode({ name: 'workbench_root', primitives: [m] });

  const hammer = glb.mesh(0);
  hammer.addBox(0.06, 0.06, 0.32, 0, 0.03, 0, 'bark');
  hammer.addBox(0.14, 0.10, 0.10, 0, 0.04, 0.14, 'iron');
  const hammerIdx = glb.addNode({ name: 'hammer', parent: rootIdx, translation: [0.20, 0.71, -0.02], rotation: [0, 0.35, 0], primitives: [hammer] });
  glb.addAnimation('Idle', [
    bakeTrack(hammerIdx, 'translation', 2.8, 12, (u) => [0.20, 0.71 + bell(u, 0.5, 0.2) * 0.03, -0.02])
  ]);
  return glb.buildGLB();
}

function buildCampfire() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('ash', ({ noise }) => noise(['#27272a', '#3f3f46', '#18181b', '#52525b'], 11));
  atlas.defineTile('ember', ({ fill, px }) => { fill('#7c2d12'); px(2, 2, 4, 4, '#f97316'); px(9, 4, 4, 3, '#fb923c'); px(6, 6, 4, 4, '#fde047'); });
  atlas.defineTile('flame_outer', ({ fill, px }) => { fill('#f97316'); px(0, 11, 16, 5, '#ea580c'); px(2, 3, 12, 7, '#fb923c'); px(4, 0, 8, 4, '#fde047'); });
  atlas.defineTile('flame_core', ({ fill, px }) => { fill('#fde047'); px(3, 3, 10, 10, '#fef08a'); px(5, 5, 6, 6, '#ffffff'); });

  const glb = new GLBModelBuilder('campfire', atlas);
  const glowMat = glb.addEmissiveMaterial('campfire_glow', [1.0, 0.58, 0.14]);
  const base = glb.mesh(0);
  base.addBox(0.62, 0.06, 0.62, 0, 0.03, 0, 'ash');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const h = i % 2 === 0 ? 0.16 : 0.13;
    base.addBox(0.18, h, 0.18, Math.cos(a) * 0.37, h / 2, Math.sin(a) * 0.37, i % 2 === 0 ? 'stone' : 'dark_stone', [0, -a, 0]);
  }
  const logFaces = { front: 'log_end', back: 'log_end', side: 'bark', top: 'bark', bottom: 'bark' };
  base.addBox(0.14, 0.13, 0.58, 0, 0.12, 0, logFaces, [0, Math.PI / 4, 0]);
  base.addBox(0.14, 0.13, 0.58, 0, 0.16, 0, logFaces, [0, -Math.PI / 4, 0]);
  const embers = glb.mesh(glowMat);
  embers.addBox(0.36, 0.05, 0.36, 0, 0.065, 0, 'ember');
  const rootIdx = glb.addNode({ name: 'campfire_root', primitives: [base, embers] });

  const flame = glb.mesh(glowMat);
  flame.addBox(0.28, 0.26, 0.28, 0, 0.13, 0, 'flame_outer');
  flame.addBox(0.18, 0.22, 0.18, 0, 0.33, 0, 'flame_core');
  flame.addBox(0.10, 0.16, 0.10, 0.03, 0.48, -0.02, 'flame_core');
  flame.addBox(0.08, 0.12, 0.08, -0.11, 0.28, 0.09, 'flame_outer');
  const flameIdx = glb.addNode({ name: 'flame', parent: rootIdx, translation: [0, 0.22, 0], primitives: [flame] });
  addFlameAnimation(glb, flameIdx, 0.68);
  return glb.buildGLB();
}

function buildTorch() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('flame_outer', ({ fill, px }) => { fill('#f97316'); px(2, 2, 12, 8, '#fb923c'); px(4, 0, 8, 4, '#fde047'); });
  atlas.defineTile('flame_core', ({ fill, px }) => { fill('#fde047'); px(4, 4, 8, 8, '#ffffff'); });
  const glb = new GLBModelBuilder('torch', atlas);
  const glowMat = glb.addEmissiveMaterial('torch_glow', [1.0, 0.62, 0.16]);
  const base = glb.mesh(0);
  base.addBox(0.26, 0.10, 0.26, 0, 0.05, 0, 'stone');
  base.addBox(0.14, 0.88, 0.14, 0, 0.50, 0, 'bark');
  base.addBox(0.22, 0.14, 0.22, 0, 0.96, 0, 'dark_stone');
  const rootIdx = glb.addNode({ name: 'torch_root', primitives: [base] });
  const flame = glb.mesh(glowMat);
  flame.addBox(0.18, 0.22, 0.18, 0, 0.11, 0, 'flame_outer');
  flame.addBox(0.11, 0.16, 0.11, 0, 0.26, 0, 'flame_core');
  const flameIdx = glb.addNode({ name: 'flame', parent: rootIdx, translation: [0, 1.02, 0], primitives: [flame] });
  addFlameAnimation(glb, flameIdx, 0.60);
  return glb.buildGLB();
}

function buildFarmPlot() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('soil', ({ fill, px, S }) => {
    fill('#54351e');
    for (let y = 0; y < S; y += 4) { px(0, y, S, 1, '#331e0f'); px(0, y + 1, S, 2, '#6b4528'); }
  });
  atlas.defineTile('crop_leaf', ({ noise }) => noise(['#2f8539', '#4ade80', '#22632a', '#5ed169'], 23));
  const glb = new GLBModelBuilder('farm_plot', atlas);
  const base = glb.mesh(0);
  base.addBox(0.98, 0.14, 0.98, 0, 0.07, 0, { top: 'soil', side: 'plank', bottom: 'bark' });
  const rootIdx = glb.addNode({ name: 'farm_plot_root', primitives: [base] });
  const crops = glb.mesh(0);
  for (const [cx, cz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24]]) {
    crops.addBox(0.22, 0.22, 0.22, cx, 0.11, cz, 'crop_leaf');
    crops.addBox(0.14, 0.12, 0.14, cx, 0.26, cz, 'crop_leaf');
  }
  const animIdx = glb.addNode({ name: 'anim', parent: rootIdx, translation: [0, 0.14, 0], primitives: [crops] });
  glb.addAnimation('Idle', [
    bakeTrack(animIdx, 'rotation', 2.4, 16, (u) => [Math.sin(u * TAU) * 0.06, 0, Math.cos(u * TAU) * 0.07]),
    bakeTrack(animIdx, 'scale', 2.4, 16, (u) => [1, 1 + Math.sin(u * TAU * 2) * 0.04, 1])
  ]);
  return glb.buildGLB();
}

function buildArcherTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('roof_red', ({ fill, px, S }) => {
    fill('#a83c2f');
    for (let y = 0; y < S; y += 4) {
      px(0, y, S, 1, '#5e1e17'); px(0, y + 1, S, 1, '#cf594a');
      for (let x = y % 8 === 0 ? 0 : 4; x < S; x += 8) px(x, y, 1, 4, '#73251d');
    }
  });
  const glb = new GLBModelBuilder('archer_tower', atlas);
  const base = glb.mesh(0);
  base.addBox(0.94, 0.30, 0.94, 0, 0.15, 0, 'stone');
  for (const [lx, lz] of [[-0.32, -0.32], [0.32, -0.32], [-0.32, 0.32], [0.32, 0.32]]) base.addBox(0.16, 1.30, 0.16, lx, 0.95, lz, 'bark');
  base.addBox(0.68, 0.88, 0.68, 0, 0.74, 0, 'plank');
  base.addBox(0.98, 0.14, 0.98, 0, 1.54, 0, 'plank');
  base.addBox(0.12, 0.24, 0.94, -0.42, 1.72, 0, 'plank');
  base.addBox(0.12, 0.24, 0.94, 0.42, 1.72, 0, 'plank');
  base.addBox(0.94, 0.24, 0.12, 0, 1.72, -0.42, 'plank');
  base.addBox(0.94, 0.24, 0.12, 0, 1.72, 0.42, 'plank');
  for (const [px2, pz2] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) base.addBox(0.10, 0.68, 0.10, px2, 2.04, pz2, 'bark');
  base.addBox(1.06, 0.16, 1.06, 0, 2.42, 0, 'roof_red');
  base.addBox(0.76, 0.16, 0.76, 0, 2.58, 0, 'roof_red');
  base.addBox(0.42, 0.16, 0.42, 0, 2.74, 0, 'roof_red');
  base.addBox(0.14, 0.14, 0.14, 0, 2.88, 0, 'gold');
  const rootIdx = glb.addNode({ name: 'archer_tower_root', primitives: [base] });

  const turretPivot = glb.addNode({ name: 'turretHead', parent: rootIdx, translation: [0, 1.76, 0] });
  const turret = glb.mesh(0);
  turret.addBox(0.16, 0.14, 0.64, 0, 0.08, 0.06, 'bark');
  turret.addBox(0.66, 0.08, 0.10, 0, 0.10, 0.22, 'plank');
  turret.addBox(0.06, 0.06, 0.72, 0, 0.15, 0.18, 'iron');
  const crossbowIdx = glb.addNode({ name: 'crossbow', parent: turretPivot, primitives: [turret] });
  // Gentle sentry radar scan on child node so turretHead yaw stays free for aiming!
  glb.addAnimation('Idle', [
    bakeTrack(crossbowIdx, 'rotation', 3.6, 16, (u) => [Math.sin(u * TAU * 2) * 0.04, Math.sin(u * TAU) * 0.38, 0])
  ]);
  return glb.buildGLB();
}

function buildCannonTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  const glb = new GLBModelBuilder('cannon_tower', atlas);
  const base = glb.mesh(0);
  base.addBox(1.00, 0.38, 1.00, 0, 0.19, 0, 'dark_stone');
  base.addBox(0.80, 1.12, 0.80, 0, 0.94, 0, 'stone');
  base.addBox(0.98, 0.20, 0.98, 0, 1.58, 0, 'dark_stone');
  for (const [cx, cz] of [[-0.40, -0.40], [0.40, -0.40], [-0.40, 0.40], [0.40, 0.40]]) base.addBox(0.20, 0.22, 0.20, cx, 1.78, cz, 'stone');
  const rootIdx = glb.addNode({ name: 'cannon_tower_root', primitives: [base] });

  const turretPivot = glb.addNode({ name: 'turretHead', parent: rootIdx, translation: [0, 1.68, 0] });
  const turret = glb.mesh(0);
  turret.addBox(0.56, 0.34, 0.56, 0, 0.17, 0, 'obsidian');
  turret.addBox(0.28, 0.28, 0.86, 0, 0.30, 0.36, 'obsidian', [-0.12, 0, 0]);
  turret.addBox(0.32, 0.32, 0.10, 0, 0.33, 0.58, 'gold', [-0.12, 0, 0]);
  turret.addBox(0.32, 0.32, 0.10, 0, 0.27, 0.16, 'iron', [-0.12, 0, 0]);
  const barrelIdx = glb.addNode({ name: 'barrel', parent: turretPivot, primitives: [turret] });
  glb.addAnimation('Idle', [
    bakeTrack(barrelIdx, 'rotation', 4.2, 16, (u) => [Math.sin(u * TAU) * 0.04, Math.sin(u * TAU) * 0.28, 0])
  ]);
  return glb.buildGLB();
}

function buildMagicTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('arcane_stone', ({ fill, px }) => {
    fill('#3b2f5c'); px(0, 0, 16, 1, '#1e1633'); px(0, 8, 16, 1, '#1e1633');
    px(7, 0, 1, 8, '#1e1633'); px(2, 2, 4, 2, '#5a488a'); px(5, 11, 6, 2, '#a855f7');
  });
  atlas.defineTile('arcane_crystal', ({ fill, px }) => {
    fill('#a855f7'); px(0, 0, 16, 5, '#e9d5ff'); px(2, 5, 6, 7, '#c084fc'); px(10, 8, 6, 8, '#6b21a8');
  });
  const glb = new GLBModelBuilder('magic_tower', atlas);
  const glowMat = glb.addEmissiveMaterial('arcane_glow', [0.78, 0.35, 1.0]);
  const base = glb.mesh(0);
  base.addBox(0.96, 0.32, 0.96, 0, 0.16, 0, 'dark_stone');
  base.addBox(0.72, 1.08, 0.72, 0, 0.86, 0, 'arcane_stone');
  base.addBox(0.88, 0.18, 0.88, 0, 1.48, 0, 'dark_stone');
  for (const [sx, sz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) {
    base.addBox(0.14, 0.38, 0.14, sx, 1.72, sz, 'arcane_stone');
    base.addBox(0.10, 0.12, 0.10, sx, 1.96, sz, 'gold');
  }
  const rootIdx = glb.addNode({ name: 'magic_tower_root', primitives: [base] });
  const cry = glb.mesh(glowMat);
  cry.addBox(0.32, 0.56, 0.32, 0, 0, 0, 'arcane_crystal');
  cry.addBox(0.20, 0.18, 0.20, 0, 0.36, 0, 'arcane_crystal');
  cry.addBox(0.20, 0.18, 0.20, 0, -0.36, 0, 'arcane_crystal');
  const cryIdx = glb.addNode({ name: 'crystal', parent: rootIdx, translation: [0, 2.25, 0], primitives: [cry] });
  addCrystalOrbitAnimation(glb, cryIdx, 2.25, 2.4);
  return glb.buildGLB();
}

function buildIceTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('frost_brick', ({ fill, px }) => {
    fill('#4780a8'); px(0, 0, 16, 1, '#1e4263'); px(0, 8, 16, 1, '#1e4263');
    px(8, 0, 1, 8, '#1e4263'); px(2, 2, 5, 2, '#93d5fc'); px(10, 10, 4, 3, '#bae6fd');
  });
  atlas.defineTile('frost_crystal', ({ fill, px }) => {
    fill('#38bdf8'); px(0, 0, 16, 5, '#e0f2fe'); px(3, 5, 6, 7, '#7dd3fc'); px(10, 9, 6, 7, '#0284c7');
  });
  const glb = new GLBModelBuilder('ice_tower', atlas);
  const glowMat = glb.addEmissiveMaterial('frost_glow', [0.25, 0.8, 1.0]);
  const base = glb.mesh(0);
  base.addBox(0.96, 0.32, 0.96, 0, 0.16, 0, 'stone');
  base.addBox(0.74, 1.12, 0.74, 0, 0.88, 0, 'frost_brick');
  base.addBox(0.92, 0.18, 0.92, 0, 1.52, 0, 'frost_brick');
  for (const [sx, sz] of [[-0.36, -0.36], [0.36, -0.36], [-0.36, 0.36], [0.36, 0.36]]) base.addBox(0.16, 0.44, 0.16, sx, 1.78, sz, 'frost_crystal');
  const rootIdx = glb.addNode({ name: 'ice_tower_root', primitives: [base] });
  const cry = glb.mesh(glowMat);
  cry.addBox(0.34, 0.62, 0.34, 0, 0, 0, 'frost_crystal');
  cry.addBox(0.18, 0.22, 0.18, 0, 0.40, 0, 'frost_crystal');
  cry.addBox(0.18, 0.22, 0.18, 0, -0.40, 0, 'frost_crystal');
  const cryIdx = glb.addNode({ name: 'crystal', parent: rootIdx, translation: [0, 2.30, 0], primitives: [cry] });
  addCrystalOrbitAnimation(glb, cryIdx, 2.30, 2.8);
  return glb.buildGLB();
}

function buildFireTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('charred_brick', ({ fill, px }) => {
    fill('#4a2424'); px(0, 0, 16, 1, '#1f0d0d'); px(0, 8, 16, 1, '#1f0d0d'); px(7, 0, 1, 8, '#1f0d0d'); px(3, 11, 5, 2, '#dc2626');
  });
  atlas.defineTile('blaze', ({ fill, px }) => { fill('#ef4444'); px(2, 2, 12, 8, '#f97316'); px(4, 0, 8, 5, '#fde047'); });
  const glb = new GLBModelBuilder('fire_tower', atlas);
  const glowMat = glb.addEmissiveMaterial('fire_glow', [1.0, 0.42, 0.08]);
  const base = glb.mesh(0);
  base.addBox(0.96, 0.32, 0.96, 0, 0.16, 0, 'obsidian');
  base.addBox(0.76, 1.12, 0.76, 0, 0.88, 0, 'charred_brick');
  base.addBox(0.96, 0.22, 0.96, 0, 1.54, 0, 'obsidian');
  base.addBox(0.74, 0.10, 0.74, 0, 1.66, 0, 'blaze');
  const rootIdx = glb.addNode({ name: 'fire_tower_root', primitives: [base] });
  const flame = glb.mesh(glowMat);
  flame.addBox(0.46, 0.44, 0.46, 0, 0.22, 0, 'blaze');
  flame.addBox(0.28, 0.36, 0.28, 0, 0.56, 0, 'blaze');
  flame.addBox(0.14, 0.22, 0.14, 0, 0.82, 0, 'blaze');
  const flameIdx = glb.addNode({ name: 'flame', parent: rootIdx, translation: [0, 1.68, 0], primitives: [flame] });
  addFlameAnimation(glb, flameIdx, 0.64);
  return glb.buildGLB();
}

function buildTeslaTower() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('copper', ({ fill, px }) => { fill('#d97706'); px(0, 0, 16, 4, '#fbbf24'); px(0, 12, 16, 4, '#78350f'); });
  atlas.defineTile('plasma', ({ fill, px }) => { fill('#38bdf8'); px(2, 2, 12, 12, '#7dd3fc'); px(5, 5, 6, 6, '#ffffff'); });
  const glb = new GLBModelBuilder('tesla_tower', atlas);
  const glowMat = glb.addEmissiveMaterial('tesla_glow', [0.35, 0.85, 1.0]);
  const base = glb.mesh(0);
  base.addBox(0.96, 0.34, 0.96, 0, 0.17, 0, 'dark_stone');
  base.addBox(0.72, 1.06, 0.72, 0, 0.87, 0, 'iron');
  base.addBox(0.86, 0.16, 0.86, 0, 1.48, 0, 'obsidian');
  base.addBox(0.18, 0.96, 0.18, 0, 2.02, 0, 'iron');
  base.addBox(0.72, 0.10, 0.72, 0, 1.78, 0, 'copper');
  base.addBox(0.58, 0.10, 0.58, 0, 2.04, 0, 'copper');
  base.addBox(0.44, 0.10, 0.44, 0, 2.28, 0, 'copper');
  const rootIdx = glb.addNode({ name: 'tesla_tower_root', primitives: [base] });

  const orb = glb.mesh(glowMat);
  orb.addBox(0.36, 0.36, 0.36, 0, 0, 0, 'plasma');
  orb.addBox(0.46, 0.14, 0.14, 0, 0, 0, 'plasma');
  orb.addBox(0.14, 0.14, 0.46, 0, 0, 0, 'plasma');
  const orbIdx = glb.addNode({ name: 'anim', parent: rootIdx, translation: [0, 2.66, 0], primitives: [orb] });
  glb.addAnimation('Idle', [
    bakeTrack(orbIdx, 'rotation', 1.4, 20, (u) => [u * TAU, u * TAU * 2, 0]),
    bakeTrack(orbIdx, 'scale', 1.4, 20, (u) => {
      const s = 1 + Math.sin(u * TAU * 3) * 0.16;
      return [s, s, s];
    })
  ]);
  return glb.buildGLB();
}

// ============================================================================
// PART C: ALL 20 MONSTERS & 5 BOSSES (4 ARCHETYPE-TAILORED FLUID CLIPS EACH)
// ============================================================================
function buildSlime(name, { outer, hi, eye }) {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('outer', ({ noise, px }) => { noise([outer, hi, outer], 19); px(2, 2, 4, 3, '#ffffff', 220); });
  atlas.defineTile('core', ({ fill, px }) => { fill(hi); px(3, 3, 10, 10, '#ffffff'); });
  atlas.defineTile('eye', ({ fill }) => fill(eye));

  const glb = new GLBModelBuilder(name, atlas);
  const jellyMat = glb.addTranslucentMaterial(`${name}_jelly`, 0.84);
  const rootIdx = glb.addNode({ name: `${name}_root` });

  const inner = glb.mesh(0);
  inner.addBox(0.34, 0.30, 0.34, 0, 0.30, 0, 'core');
  inner.addBox(0.10, 0.10, 0.08, -0.15, 0.36, 0.36, 'eye');
  inner.addBox(0.10, 0.10, 0.08, 0.15, 0.36, 0.36, 'eye');
  const jelly = glb.mesh(jellyMat);
  jelly.addBox(0.74, 0.60, 0.74, 0, 0.30, 0, 'outer');
  jelly.addBox(0.56, 0.12, 0.56, 0, 0.64, 0, 'outer');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, primitives: [inner, jelly] });

  // True jelly squash & stretch!
  glb.addAnimation('Idle', [
    bakeTrack(bodyIdx, 'scale', 1.2, 16, (u) => {
      const s = Math.sin(u * TAU) * 0.12;
      return [1 - s * 0.7, 1 + s, 1 - s * 0.7];
    }),
    bakeTrack(bodyIdx, 'translation', 1.2, 16, (u) => [0, Math.max(0, Math.sin(u * TAU)) * 0.08, 0])
  ]);
  glb.addAnimation('Walk', [
    bakeTrack(bodyIdx, 'translation', 0.58, 16, (u) => {
      const air = Math.max(0, Math.sin((u - 0.15) * Math.PI / 0.75));
      return [0, air * 0.44, 0];
    }),
    bakeTrack(bodyIdx, 'scale', 0.58, 16, (u) => {
      const crouch = bell(u, 0.12, 0.16) + bell(u, 0.90, 0.14);
      const stretch = bell(u, 0.48, 0.28);
      return [1 + crouch * 0.26 - stretch * 0.18, 1 - crouch * 0.28 + stretch * 0.28, 1 + crouch * 0.26 - stretch * 0.18];
    })
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(bodyIdx, 'translation', 0.48, 16, (u) => [0, bell(u, 0.52, 0.32) * 0.36, -bell(u, 0.22, 0.2) * 0.14 + bell(u, 0.58, 0.28) * 0.42]),
    bakeTrack(bodyIdx, 'scale', 0.48, 16, (u) => {
      const wind = bell(u, 0.20, 0.20);
      const lunge = bell(u, 0.55, 0.24);
      return [1 + wind * 0.32 - lunge * 0.18, 1 - wind * 0.32 + lunge * 0.16, 1 + wind * 0.2 + lunge * 0.34];
    })
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'scale', 0.34, 12, (u) => {
      const p = bell(u, 0.35, 0.35);
      return [1 + p * 0.38, 1 - p * 0.42, 1 + p * 0.38];
    })
  ]);
  return glb.buildGLB();
}

function buildHumanoidMonster(name, spec) {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('skin', ({ noise }) => noise([spec.skin, spec.skinHi, spec.skinDark], 67));
  atlas.defineTile('face', ({ fill, px }) => {
    fill(spec.skin);
    px(2, 5, 4, 3, spec.eye); px(10, 5, 4, 3, spec.eye);
    px(4, 11, 8, 2, '#111827');
    if (spec.skull) { px(6, 9, 4, 2, '#111827'); px(5, 11, 1, 2, '#ffffff'); px(8, 11, 1, 2, '#ffffff'); px(11, 11, 1, 2, '#ffffff'); }
  });
  atlas.defineTile('armor', ({ fill, px }) => { fill(spec.armor); px(0, 0, 16, 3, spec.armorHi); px(0, 11, 16, 5, spec.armorDark); });

  const glb = new GLBModelBuilder(name, atlas);
  const rootIdx = glb.addNode({ name: `${name}_root` });
  const body = glb.mesh(0);
  body.addBox(0.44, 0.50, 0.28, 0, 0.25, 0, 'armor');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, translation: [0, 0.38, 0], primitives: [body] });

  const head = glb.mesh(0);
  head.addBox(0.44, 0.40, 0.40, 0, 0.20, 0, { front: 'face', side: 'skin', back: 'skin', top: 'skin', bottom: 'skin' });
  if (spec.ears) { head.addBox(0.22, 0.10, 0.08, -0.30, 0.24, 0, 'skin', [0, 0, 0.3]); head.addBox(0.22, 0.10, 0.08, 0.30, 0.24, 0, 'skin', [0, 0, -0.3]); }
  if (spec.horns) { head.addBox(0.10, 0.28, 0.10, -0.22, 0.48, 0, 'iron', [0, 0, 0.25]); head.addBox(0.10, 0.28, 0.10, 0.22, 0.48, 0, 'iron', [0, 0, -0.25]); }
  if (spec.turban) { head.addBox(0.50, 0.18, 0.48, 0, 0.38, 0, 'armor'); head.addBox(0.12, 0.14, 0.12, 0, 0.46, 0.24, 'gold'); }
  const headIdx = glb.addNode({ name: 'head', parent: bodyIdx, translation: [0, 0.50, 0], primitives: [head] });

  const lArm = glb.mesh(0);
  lArm.addBox(0.14, 0.40, 0.14, 0, -0.20, 0, 'skin');
  if (spec.shield) lArm.addBox(0.08, 0.44, 0.38, -0.10, -0.26, 0.12, spec.shield);
  const leftArmIdx = glb.addNode({ name: 'leftArm', parent: bodyIdx, translation: [-0.30, 0.44, 0], primitives: [lArm] });

  const rArm = glb.mesh(0);
  rArm.addBox(0.14, 0.40, 0.14, 0, -0.20, 0, 'skin');
  rArm.addBox(0.07, 0.07, 0.88, 0, -0.34, 0.28, 'bark');
  rArm.addBox(0.12, 0.08, 0.32, 0, -0.34, 0.78, spec.weaponTile || 'iron');
  const rightArmIdx = glb.addNode({ name: 'rightArm', parent: bodyIdx, translation: [0.30, 0.44, 0], primitives: [rArm] });

  const leg = glb.mesh(0);
  leg.addBox(0.15, 0.38, 0.16, 0, -0.19, 0, 'armor');
  const leftLegIdx = glb.addNode({ name: 'leftLeg', parent: rootIdx, translation: [-0.12, 0.38, 0], primitives: [leg] });
  const rightLegIdx = glb.addNode({ name: 'rightLeg', parent: rootIdx, translation: [0.12, 0.38, 0], primitives: [leg] });

  const isZombie = name === 'swamp_zombie';
  const isHeavy = name === 'dark_knight';

  glb.addAnimation('Idle', [
    bakeTrack(bodyIdx, 'translation', 1.4, 16, (u) => [0, 0.38 + Math.sin(u * TAU) * 0.035, 0]),
    bakeTrack(bodyIdx, 'rotation', 1.4, 16, (u) => [isZombie ? 0.18 : 0.05, Math.sin(u * TAU) * 0.07, isZombie ? Math.sin(u * TAU) * 0.08 : 0]),
    bakeTrack(headIdx, 'rotation', 1.4, 16, (u) => [Math.sin(u * TAU) * 0.06, Math.sin(u * TAU) * 0.18, isZombie ? 0.14 : 0]),
    bakeTrack(leftArmIdx, 'rotation', 1.4, 16, (u) => [isZombie ? -1.35 + Math.sin(u * TAU) * 0.14 : Math.sin(u * TAU) * 0.08, 0, 0.10]),
    bakeTrack(rightArmIdx, 'rotation', 1.4, 16, (u) => [isZombie ? -1.25 - Math.sin(u * TAU) * 0.14 : -0.18 - Math.sin(u * TAU) * 0.08, 0, -0.10])
  ]);
  glb.addAnimation('Walk', [
    bakeTrack(leftLegIdx, 'rotation', isHeavy ? 0.76 : 0.56, 16, (u) => [Math.sin(u * TAU) * (isZombie ? 0.52 : 0.82), 0, 0]),
    bakeTrack(rightLegIdx, 'rotation', isHeavy ? 0.76 : 0.56, 16, (u) => [-Math.sin(u * TAU) * (isZombie ? 0.42 : 0.82), 0, 0]),
    bakeTrack(bodyIdx, 'translation', isHeavy ? 0.76 : 0.56, 16, (u) => [Math.sin(u * TAU) * (isZombie ? 0.05 : 0.025), 0.38 + Math.abs(Math.sin(u * TAU)) * 0.075, 0]),
    bakeTrack(bodyIdx, 'rotation', isHeavy ? 0.76 : 0.56, 16, (u) => [isZombie ? 0.26 : 0.14, -Math.sin(u * TAU) * 0.18, Math.sin(u * TAU) * (isZombie ? 0.16 : 0.06)]),
    bakeTrack(leftArmIdx, 'rotation', isHeavy ? 0.76 : 0.56, 16, (u) => [isZombie ? -1.45 + Math.sin(u * TAU) * 0.18 : -Math.sin(u * TAU) * 0.62, 0, 0.1]),
    bakeTrack(rightArmIdx, 'rotation', isHeavy ? 0.76 : 0.56, 16, (u) => [isZombie ? -1.35 - Math.sin(u * TAU) * 0.18 : Math.sin(u * TAU) * 0.58 - 0.25, 0, -0.1])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(rightArmIdx, 'rotation', 0.46, 16, (u) => [-2.25 * bell(u, 0.28, 0.28) + 0.35 * bell(u, 0.62, 0.28) - 0.15, 0.2 * bell(u, 0.62, 0.28), -0.25 * bell(u, 0.28, 0.28)]),
    bakeTrack(leftArmIdx, 'rotation', 0.46, 16, (u) => [isZombie ? -2.0 * bell(u, 0.3, 0.3) - 0.6 : -0.75 * bell(u, 0.5, 0.4), 0.35 * bell(u, 0.5, 0.4), 0.15]),
    bakeTrack(bodyIdx, 'rotation', 0.46, 16, (u) => [-0.15 * bell(u, 0.25, 0.25) + 0.32 * bell(u, 0.62, 0.28), -0.35 * bell(u, 0.25, 0.25) + 0.45 * bell(u, 0.62, 0.28), 0])
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.32, 12, (u) => [-0.42 * bell(u, 0.32, 0.32), 0, 0.18 * bell(u, 0.32, 0.32)]),
    bakeTrack(bodyIdx, 'scale', 0.32, 12, (u) => { const p = bell(u, 0.3, 0.3); return [1 + p * 0.16, 1 - p * 0.14, 1 + p * 0.16]; })
  ]);
  return glb.buildGLB();
}

function buildWolf(name, { fur, furHi, furDark, eye }) {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('fur', ({ noise }) => noise([fur, furHi, furDark], 51));
  atlas.defineTile('fur_hi', ({ fill, px }) => { fill(furHi); px(0, 12, 16, 4, fur); });
  atlas.defineTile('face', ({ fill, px }) => { fill(fur); px(2, 5, 3, 3, eye); px(11, 5, 3, 3, eye); px(6, 10, 4, 3, '#111827'); });
  const glb = new GLBModelBuilder(name, atlas);
  const rootIdx = glb.addNode({ name: `${name}_root` });

  const body = glb.mesh(0);
  body.addBox(0.42, 0.38, 0.88, 0, 0.48, 0, 'fur');
  body.addBox(0.46, 0.42, 0.36, 0, 0.54, 0.26, 'fur_hi');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, primitives: [body] });

  const head = glb.mesh(0);
  head.addBox(0.36, 0.34, 0.36, 0, 0.12, 0.12, { front: 'face', side: 'fur', back: 'fur', top: 'fur', bottom: 'fur_hi' });
  head.addBox(0.20, 0.18, 0.24, 0, 0.04, 0.36, 'fur_hi');
  head.addBox(0.10, 0.16, 0.08, -0.12, 0.34, 0.08, 'fur');
  head.addBox(0.10, 0.16, 0.08, 0.12, 0.34, 0.08, 'fur');
  const headIdx = glb.addNode({ name: 'head', parent: bodyIdx, translation: [0, 0.58, 0.38], primitives: [head] });

  const tail = glb.mesh(0);
  tail.addBox(0.14, 0.14, 0.46, 0, 0, -0.22, 'fur_hi', [0.35, 0, 0]);
  const tailIdx = glb.addNode({ name: 'tail', parent: bodyIdx, translation: [0, 0.56, -0.44], primitives: [tail] });

  const leg = glb.mesh(0);
  leg.addBox(0.12, 0.34, 0.12, 0, -0.17, 0, 'fur');
  const fl = glb.addNode({ name: 'frontLeftLeg', parent: rootIdx, translation: [-0.15, 0.34, 0.30], primitives: [leg] });
  const fr = glb.addNode({ name: 'frontRightLeg', parent: rootIdx, translation: [0.15, 0.34, 0.30], primitives: [leg] });
  const bl = glb.addNode({ name: 'backLeftLeg', parent: rootIdx, translation: [-0.15, 0.34, -0.30], primitives: [leg] });
  const br = glb.addNode({ name: 'backRightLeg', parent: rootIdx, translation: [0.15, 0.34, -0.30], primitives: [leg] });

  glb.addAnimation('Idle', [
    bakeTrack(tailIdx, 'rotation', 0.8, 12, (u) => [0.12, Math.sin(u * TAU) * 0.42, 0]),
    bakeTrack(headIdx, 'rotation', 1.6, 16, (u) => [Math.sin(u * TAU) * 0.08, Math.sin(u * TAU) * 0.18, 0]),
    bakeTrack(bodyIdx, 'translation', 1.6, 16, (u) => [0, Math.sin(u * TAU) * 0.025, 0])
  ]);
  // Fluid quadruped gallop!
  glb.addAnimation('Walk', [
    bakeTrack(fl, 'rotation', 0.42, 16, (u) => [Math.sin(u * TAU) * 0.88, 0, 0]),
    bakeTrack(fr, 'rotation', 0.42, 16, (u) => [Math.sin(u * TAU + 0.45) * 0.88, 0, 0]),
    bakeTrack(bl, 'rotation', 0.42, 16, (u) => [-Math.sin(u * TAU + 0.2) * 0.88, 0, 0]),
    bakeTrack(br, 'rotation', 0.42, 16, (u) => [-Math.sin(u * TAU + 0.65) * 0.88, 0, 0]),
    bakeTrack(bodyIdx, 'translation', 0.42, 16, (u) => [0, Math.max(0, Math.sin(u * TAU)) * 0.12, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.42, 16, (u) => [Math.cos(u * TAU) * 0.14, 0, 0]),
    bakeTrack(tailIdx, 'rotation', 0.42, 16, (u) => [Math.sin(u * TAU) * 0.22, Math.cos(u * TAU) * 0.25, 0])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(bodyIdx, 'translation', 0.44, 16, (u) => [0, bell(u, 0.45, 0.30) * 0.28, -bell(u, 0.18, 0.18) * 0.16 + bell(u, 0.52, 0.28) * 0.44]),
    bakeTrack(bodyIdx, 'rotation', 0.44, 16, (u) => [0.22 * bell(u, 0.18, 0.18) - 0.18 * bell(u, 0.50, 0.28), 0, 0]),
    bakeTrack(headIdx, 'rotation', 0.44, 16, (u) => [0.25 * bell(u, 0.55, 0.24), 0, 0])
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.32, 12, (u) => [-0.28 * bell(u, 0.3, 0.3), 0, 0.22 * bell(u, 0.3, 0.3)])
  ]);
  return glb.buildGLB();
}

function buildScorpion() {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('shell', ({ noise }) => noise(['#9a3412', '#b45309', '#7c2d12'], 37));
  atlas.defineTile('shell_hi', ({ fill, px }) => { fill('#f59e0b'); px(0, 12, 16, 4, '#b45309'); });
  atlas.defineTile('stinger', ({ fill, px }) => { fill('#ef4444'); px(3, 3, 10, 8, '#fde047'); });
  const glb = new GLBModelBuilder('scorpion', atlas);
  const glowMat = glb.addEmissiveMaterial('sting_glow', [1, 0.2, 0.1]);
  const rootIdx = glb.addNode({ name: 'scorpion_root' });

  const body = glb.mesh(0);
  body.addBox(0.56, 0.28, 0.84, 0, 0.28, 0, 'shell');
  for (const lz of [-0.24, 0, 0.24]) {
    body.addBox(0.24, 0.10, 0.08, -0.36, 0.12, lz, 'shell', [0, 0, 0.35]);
    body.addBox(0.24, 0.10, 0.08, 0.36, 0.12, lz, 'shell', [0, 0, -0.35]);
  }
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, primitives: [body] });

  const lPin = glb.mesh(0); lPin.addBox(0.22, 0.18, 0.38, -0.08, 0, 0.18, 'shell_hi', [0, 0.28, 0]);
  const rPin = glb.mesh(0); rPin.addBox(0.22, 0.18, 0.38, 0.08, 0, 0.18, 'shell_hi', [0, -0.28, 0]);
  const lPinIdx = glb.addNode({ name: 'leftPincer', parent: bodyIdx, translation: [-0.26, 0.26, 0.34], primitives: [lPin] });
  const rPinIdx = glb.addNode({ name: 'rightPincer', parent: bodyIdx, translation: [0.26, 0.26, 0.34], primitives: [rPin] });

  const tail = glb.mesh(0);
  const tailGlow = glb.mesh(glowMat);
  tail.addBox(0.22, 0.28, 0.22, 0, 0.14, -0.10, 'shell');
  tail.addBox(0.18, 0.34, 0.18, 0, 0.44, -0.14, 'shell_hi', [0.35, 0, 0]);
  tailGlow.addBox(0.14, 0.16, 0.28, 0, 0.62, 0.06, 'stinger');
  const tailIdx = glb.addNode({ name: 'tail', parent: bodyIdx, translation: [0, 0.36, -0.38], primitives: [tail, tailGlow] });

  glb.addAnimation('Idle', [
    bakeTrack(tailIdx, 'rotation', 1.2, 16, (u) => [Math.sin(u * TAU) * 0.22, Math.cos(u * TAU) * 0.12, 0]),
    bakeTrack(lPinIdx, 'rotation', 1.2, 16, (u) => [0, Math.sin(u * TAU) * 0.18, 0]),
    bakeTrack(rPinIdx, 'rotation', 1.2, 16, (u) => [0, -Math.sin(u * TAU) * 0.18, 0])
  ]);
  glb.addAnimation('Walk', [
    bakeTrack(bodyIdx, 'translation', 0.34, 12, (u) => [Math.sin(u * TAU) * 0.03, Math.abs(Math.sin(u * TAU)) * 0.07, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.34, 12, (u) => [0, Math.sin(u * TAU) * 0.12, Math.cos(u * TAU) * 0.08]),
    bakeTrack(tailIdx, 'rotation', 0.34, 12, (u) => [0.15 + Math.sin(u * TAU) * 0.24, 0, 0])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(tailIdx, 'rotation', 0.44, 16, (u) => [-0.45 * bell(u, 0.24, 0.24) + 1.15 * bell(u, 0.58, 0.28), 0, 0]),
    bakeTrack(lPinIdx, 'rotation', 0.44, 16, (u) => [0, -0.45 * bell(u, 0.58, 0.28), 0]),
    bakeTrack(rPinIdx, 'rotation', 0.44, 16, (u) => [0, 0.45 * bell(u, 0.58, 0.28), 0])
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.32, 12, (u) => [-0.30 * bell(u, 0.32, 0.32), 0, 0.2 * bell(u, 0.32, 0.32)])
  ]);
  return glb.buildGLB();
}

function buildSandWorm() {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('seg', ({ fill, px }) => { fill('#d97706'); px(0, 0, 16, 3, '#fbbf24'); px(0, 13, 16, 3, '#92400e'); });
  atlas.defineTile('maw', ({ fill, px }) => { fill('#451a03'); px(2, 2, 12, 12, '#7c2d12'); px(4, 4, 8, 8, '#1c0a00'); });
  atlas.defineTile('tooth', ({ fill }) => fill('#fef3c7'));
  const glb = new GLBModelBuilder('sand_worm', atlas);
  const rootIdx = glb.addNode({ name: 'sand_worm_root' });

  const s1 = glb.mesh(0);
  s1.addBox(0.66, 0.64, 0.64, 0, 0.32, 0.25, { front: 'maw', side: 'seg', back: 'seg', top: 'seg', bottom: 'seg' });
  for (const [tx, ty] of [[-0.22, 0.50], [0.22, 0.50], [-0.22, 0.14], [0.22, 0.14]]) s1.addBox(0.12, 0.12, 0.18, tx, ty, 0.62, 'tooth');
  const headIdx = glb.addNode({ name: 'head', parent: rootIdx, primitives: [s1] });
  const s2 = glb.mesh(0); s2.addBox(0.56, 0.52, 0.56, 0, 0.26, -0.32, 'seg');
  const midIdx = glb.addNode({ name: 'mid', parent: rootIdx, primitives: [s2] });
  const s3 = glb.mesh(0); s3.addBox(0.42, 0.38, 0.48, 0, 0.19, -0.80, 'seg');
  const tailIdx = glb.addNode({ name: 'tail', parent: rootIdx, primitives: [s3] });

  // Multi-segment sinusoidal slither wave!
  glb.addAnimation('Idle', [
    bakeTrack(headIdx, 'translation', 1.4, 16, (u) => [Math.sin(u * TAU) * 0.06, Math.sin(u * TAU) * 0.08, 0]),
    bakeTrack(midIdx, 'translation', 1.4, 16, (u) => [Math.sin(u * TAU - 1.0) * 0.05, 0, 0]),
    bakeTrack(tailIdx, 'translation', 1.4, 16, (u) => [Math.sin(u * TAU - 2.0) * 0.06, 0, 0])
  ]);
  glb.addAnimation('Walk', [
    bakeTrack(headIdx, 'translation', 0.56, 16, (u) => [Math.sin(u * TAU) * 0.14, Math.abs(Math.sin(u * TAU)) * 0.08, 0]),
    bakeTrack(headIdx, 'rotation', 0.56, 16, (u) => [0, Math.cos(u * TAU) * 0.24, 0]),
    bakeTrack(midIdx, 'translation', 0.56, 16, (u) => [Math.sin(u * TAU - 1.2) * 0.14, 0, 0]),
    bakeTrack(tailIdx, 'translation', 0.56, 16, (u) => [Math.sin(u * TAU - 2.4) * 0.16, 0, 0])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(headIdx, 'translation', 0.46, 16, (u) => [0, bell(u, 0.48, 0.30) * 0.26, -bell(u, 0.20, 0.20) * 0.22 + bell(u, 0.56, 0.26) * 0.48]),
    bakeTrack(headIdx, 'scale', 0.46, 16, (u) => { const s = bell(u, 0.56, 0.24) * 0.18; return [1 + s, 1 + s, 1 + s * 1.3]; })
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(headIdx, 'scale', 0.32, 12, (u) => { const p = bell(u, 0.32, 0.32); return [1 + p * 0.22, 1 - p * 0.20, 1 - p * 0.18]; })
  ]);
  return glb.buildGLB();
}

function buildGolem(name, { body, hi, dark, eye, glowRGB }) {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('body', ({ noise }) => noise([body, hi, dark], 41));
  atlas.defineTile('hi', ({ fill, px }) => { fill(hi); px(0, 12, 16, 4, body); });
  atlas.defineTile('eye', ({ fill }) => fill(eye));
  const glb = new GLBModelBuilder(name, atlas);
  const glowMat = glb.addEmissiveMaterial(`${name}_glow`, glowRGB);
  const rootIdx = glb.addNode({ name: `${name}_root` });

  const torso = glb.mesh(0);
  const eyes = glb.mesh(glowMat);
  torso.addBox(0.92, 0.88, 0.68, 0, 0.48, 0, 'body');
  torso.addBox(0.56, 0.46, 0.50, 0, 1.06, 0.04, 'hi');
  eyes.addBox(0.14, 0.12, 0.08, -0.14, 1.10, 0.30, 'eye');
  eyes.addBox(0.14, 0.12, 0.08, 0.14, 1.10, 0.30, 'eye');
  eyes.addBox(0.24, 0.24, 0.08, 0, 0.52, 0.35, 'eye');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, translation: [0, 0.36, 0], primitives: [torso, eyes] });

  const arm = glb.mesh(0); arm.addBox(0.36, 0.86, 0.36, 0, -0.36, 0, 'hi');
  const lArm = glb.addNode({ name: 'leftArm', parent: bodyIdx, translation: [-0.64, 0.72, 0], primitives: [arm] });
  const rArm = glb.addNode({ name: 'rightArm', parent: bodyIdx, translation: [0.64, 0.72, 0], primitives: [arm] });

  const leg = glb.mesh(0); leg.addBox(0.30, 0.40, 0.34, 0, -0.20, 0, 'body');
  const lLeg = glb.addNode({ name: 'leftLeg', parent: rootIdx, translation: [-0.24, 0.40, 0], primitives: [leg] });
  const rLeg = glb.addNode({ name: 'rightLeg', parent: rootIdx, translation: [0.24, 0.40, 0], primitives: [leg] });

  glb.addAnimation('Idle', [
    bakeTrack(bodyIdx, 'translation', 1.6, 16, (u) => [0, 0.36 + Math.sin(u * TAU) * 0.05, 0]),
    bakeTrack(lArm, 'rotation', 1.6, 16, (u) => [Math.sin(u * TAU) * 0.08, 0, 0.08]),
    bakeTrack(rArm, 'rotation', 1.6, 16, (u) => [-Math.sin(u * TAU) * 0.08, 0, -0.08])
  ]);
  // Heavy weighted stomping gait!
  glb.addAnimation('Walk', [
    bakeTrack(lLeg, 'rotation', 0.86, 16, (u) => [Math.sin(u * TAU) * 0.58, 0, 0]),
    bakeTrack(rLeg, 'rotation', 0.86, 16, (u) => [-Math.sin(u * TAU) * 0.58, 0, 0]),
    bakeTrack(bodyIdx, 'translation', 0.86, 16, (u) => [Math.sin(u * TAU) * 0.06, 0.36 + Math.abs(Math.sin(u * TAU)) * 0.09, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.86, 16, (u) => [0.08, -Math.sin(u * TAU) * 0.14, Math.sin(u * TAU) * 0.12]),
    bakeTrack(lArm, 'rotation', 0.86, 16, (u) => [-Math.sin(u * TAU) * 0.48, 0, 0.12]),
    bakeTrack(rArm, 'rotation', 0.86, 16, (u) => [Math.sin(u * TAU) * 0.48, 0, -0.12])
  ]);
  // Double-fist earth-pound slam!
  glb.addAnimation('Attack', [
    bakeTrack(lArm, 'rotation', 0.56, 16, (u) => [-2.25 * bell(u, 0.32, 0.30) + 0.35 * bell(u, 0.68, 0.24), 0, 0.2 * bell(u, 0.32, 0.30)]),
    bakeTrack(rArm, 'rotation', 0.56, 16, (u) => [-2.25 * bell(u, 0.32, 0.30) + 0.35 * bell(u, 0.68, 0.24), 0, -0.2 * bell(u, 0.32, 0.30)]),
    bakeTrack(bodyIdx, 'rotation', 0.56, 16, (u) => [-0.22 * bell(u, 0.32, 0.30) + 0.36 * bell(u, 0.68, 0.24), 0, 0]),
    bakeTrack(bodyIdx, 'scale', 0.56, 16, (u) => { const s = bell(u, 0.68, 0.18) * 0.12; return [1 + s, 1 - s, 1 + s]; })
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.36, 12, (u) => [-0.30 * bell(u, 0.32, 0.32), 0, 0.14 * bell(u, 0.32, 0.32)])
  ]);
  return glb.buildGLB();
}

function buildBossTitan(name, { body, hi, dark, core, glowRGB }) {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('body', ({ noise }) => noise([body, hi, dark], 83));
  atlas.defineTile('hi', ({ fill, px }) => { fill(hi); px(0, 11, 16, 5, body); });
  atlas.defineTile('core', ({ fill, px }) => { fill(core); px(4, 4, 8, 8, '#ffffff'); });

  const glb = new GLBModelBuilder(name, atlas);
  const glowMat = glb.addEmissiveMaterial(`${name}_glow`, glowRGB);
  const rootIdx = glb.addNode({ name: `${name}_root` });

  const torso = glb.mesh(0);
  const glow = glb.mesh(glowMat);
  torso.addBox(1.56, 1.56, 1.12, 0, 0.86, 0, 'body');
  torso.addBox(0.92, 0.82, 0.82, 0, 1.98, 0.04, 'body');
  torso.addBox(0.24, 0.56, 0.24, -0.36, 2.62, 0, 'gold');
  torso.addBox(0.28, 0.78, 0.28, 0, 2.74, 0, 'gold');
  torso.addBox(0.24, 0.56, 0.24, 0.36, 2.62, 0, 'gold');
  glow.addBox(0.48, 0.48, 0.14, 0, 0.96, 0.58, 'core');
  glow.addBox(0.24, 0.16, 0.10, -0.22, 2.04, 0.44, 'core');
  glow.addBox(0.24, 0.16, 0.10, 0.22, 2.04, 0.44, 'core');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, translation: [0, 0.72, 0], primitives: [torso, glow] });

  const arm = glb.mesh(0);
  arm.addBox(0.72, 0.68, 0.72, 0, -0.10, 0, 'hi');
  arm.addBox(0.56, 1.24, 0.56, 0, -0.86, 0, 'body');
  const lArm = glb.addNode({ name: 'leftArm', parent: bodyIdx, translation: [-1.14, 1.44, 0], primitives: [arm] });
  const rArm = glb.addNode({ name: 'rightArm', parent: bodyIdx, translation: [1.14, 1.44, 0], primitives: [arm] });

  const leg = glb.mesh(0); leg.addBox(0.52, 0.76, 0.58, 0, -0.38, 0, 'body');
  const lLeg = glb.addNode({ name: 'leftLeg', parent: rootIdx, translation: [-0.42, 0.76, 0], primitives: [leg] });
  const rLeg = glb.addNode({ name: 'rightLeg', parent: rootIdx, translation: [0.42, 0.76, 0], primitives: [leg] });

  glb.addAnimation('Idle', [
    bakeTrack(bodyIdx, 'translation', 2.0, 16, (u) => [0, 0.72 + Math.sin(u * TAU) * 0.10, 0]),
    bakeTrack(bodyIdx, 'scale', 2.0, 16, (u) => { const b = Math.sin(u * TAU) * 0.03; return [1 + b * 0.5, 1 + b, 1 + b * 0.5]; }),
    bakeTrack(lArm, 'rotation', 2.0, 16, (u) => [Math.sin(u * TAU) * 0.10, 0, 0.14]),
    bakeTrack(rArm, 'rotation', 2.0, 16, (u) => [-Math.sin(u * TAU) * 0.10, 0, -0.14])
  ]);
  glb.addAnimation('Chase', [
    bakeTrack(lLeg, 'rotation', 0.90, 16, (u) => [Math.sin(u * TAU) * 0.64, 0, 0]),
    bakeTrack(rLeg, 'rotation', 0.90, 16, (u) => [-Math.sin(u * TAU) * 0.64, 0, 0]),
    bakeTrack(bodyIdx, 'translation', 0.90, 16, (u) => [Math.sin(u * TAU) * 0.08, 0.72 + Math.abs(Math.sin(u * TAU)) * 0.14, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.90, 16, (u) => [0.10, -Math.sin(u * TAU) * 0.18, Math.sin(u * TAU) * 0.12]),
    bakeTrack(lArm, 'rotation', 0.90, 16, (u) => [-Math.sin(u * TAU) * 0.55, 0, 0.18]),
    bakeTrack(rArm, 'rotation', 0.90, 16, (u) => [Math.sin(u * TAU) * 0.55, 0, -0.18])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(lArm, 'rotation', 0.68, 16, (u) => [-2.45 * bell(u, 0.34, 0.32) + 0.40 * bell(u, 0.70, 0.24), 0, 0.25 * bell(u, 0.34, 0.32)]),
    bakeTrack(rArm, 'rotation', 0.68, 16, (u) => [-2.45 * bell(u, 0.34, 0.32) + 0.40 * bell(u, 0.70, 0.24), 0, -0.25 * bell(u, 0.34, 0.32)]),
    bakeTrack(bodyIdx, 'rotation', 0.68, 16, (u) => [-0.24 * bell(u, 0.34, 0.30) + 0.38 * bell(u, 0.70, 0.24), 0, 0]),
    bakeTrack(bodyIdx, 'scale', 0.68, 16, (u) => { const s = bell(u, 0.70, 0.18) * 0.14; return [1 + s, 1 - s, 1 + s]; })
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.36, 12, (u) => [-0.24 * bell(u, 0.32, 0.32), 0, 0.12 * bell(u, 0.32, 0.32)])
  ]);
  return glb.buildGLB();
}

function buildAncientDragon() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('scale_dark', ({ noise, px }) => { noise(['#2b141a', '#3b1820', '#1f0e13', '#4a1d26'], 89); px(2, 2, 4, 4, '#5e232e'); });
  atlas.defineTile('scale_red', ({ noise }) => noise(['#8f1d1d', '#a82323', '#731515', '#bf2c2c'], 97));
  atlas.defineTile('wing_membrane', ({ fill, px }) => { fill('#591518'); px(0, 0, 16, 2, '#1f0e13'); px(7, 2, 2, 14, '#3b1014'); px(3, 4, 4, 8, '#7a1f24'); });
  atlas.defineTile('molten_glow', ({ fill, px }) => { fill('#f97316'); px(2, 2, 12, 6, '#fb923c'); px(4, 4, 8, 4, '#fde047'); });

  const glb = new GLBModelBuilder('ancient_dragon', atlas);
  const glowMat = glb.addEmissiveMaterial('dragon_glow', [1.0, 0.55, 0.1]);
  const rootIdx = glb.addNode({ name: 'dragon_root' });

  const body = glb.mesh(0);
  body.addBox(1.30, 1.00, 2.20, 0, 1.35, 0, 'scale_dark');
  for (const sz of [-0.85, -0.35, 0.15, 0.65]) body.addBox(0.24, 0.34, 0.26, 0, 1.98, sz, 'scale_red');
  for (const [lx, lz] of [[-0.58, -0.68], [0.58, -0.68], [-0.58, 0.68], [0.58, 0.68]]) {
    body.addBox(0.38, 0.95, 0.42, lx, 0.48, lz, 'scale_dark');
    body.addBox(0.42, 0.16, 0.54, lx, 0.08, lz + 0.08, 'gold');
  }
  const glow = glb.mesh(glowMat);
  glow.addBox(0.92, 0.22, 1.56, 0, 0.86, 0.12, 'molten_glow');
  const bodyIdx = glb.addNode({ name: 'body', parent: rootIdx, primitives: [body, glow] });

  // Articulated Dragon Head & Neck (+Z)
  const head = glb.mesh(0);
  const headGlow = glb.mesh(glowMat);
  head.addBox(0.72, 0.72, 0.78, 0, 0.24, 0.32, 'scale_dark');
  head.addBox(0.96, 0.82, 0.98, 0, 0.62, 0.80, 'scale_dark');
  head.addBox(0.74, 0.48, 0.82, 0, 0.48, 1.52, 'scale_red');
  head.addBox(0.20, 0.78, 0.22, -0.38, 1.22, 0.60, 'gold', [-0.35, 0, 0.18]);
  head.addBox(0.20, 0.78, 0.22, 0.38, 1.22, 0.60, 'gold', [-0.35, 0, -0.18]);
  headGlow.addBox(0.22, 0.16, 0.08, -0.32, 0.74, 1.30, 'molten_glow');
  headGlow.addBox(0.22, 0.16, 0.08, 0.32, 0.74, 1.30, 'molten_glow');
  headGlow.addBox(0.56, 0.12, 0.42, 0, 0.30, 1.64, 'molten_glow');
  const headIdx = glb.addNode({ name: 'head', parent: bodyIdx, translation: [0, 1.64, 0.82], primitives: [head, headGlow] });

  // Articulated Undulating Tail (-Z)
  const tail = glb.mesh(0);
  tail.addBox(0.76, 0.60, 0.90, 0, 0, -0.45, 'scale_dark');
  tail.addBox(0.50, 0.42, 0.85, 0, -0.14, -1.25, 'scale_dark');
  tail.addBox(0.32, 0.30, 0.62, 0, -0.22, -1.92, 'scale_red');
  const tailIdx = glb.addNode({ name: 'tail', parent: bodyIdx, translation: [0, 1.18, -1.00], primitives: [tail] });

  // Wide articulated Voxel Bat Wings!
  const lWing = glb.mesh(0);
  lWing.addBox(1.85, 0.16, 0.24, -0.92, 0.06, 0.42, 'scale_dark');
  lWing.addBox(1.80, 0.08, 1.25, -0.92, 0, -0.22, 'wing_membrane');
  lWing.addBox(0.95, 0.08, 0.90, -2.22, 0.08, -0.12, 'wing_membrane', [0, 0, 0.18]);
  lWing.addBox(0.22, 0.14, 0.32, -1.84, 0.14, 0.48, 'gold');
  const leftWingIdx = glb.addNode({ name: 'leftWing', parent: bodyIdx, translation: [-0.65, 1.72, 0.18], primitives: [lWing] });

  const rWing = glb.mesh(0);
  rWing.addBox(1.85, 0.16, 0.24, 0.92, 0.06, 0.42, 'scale_dark');
  rWing.addBox(1.80, 0.08, 1.25, 0.92, 0, -0.22, 'wing_membrane');
  rWing.addBox(0.95, 0.08, 0.90, 2.22, 0.08, -0.12, 'wing_membrane', [0, 0, -0.18]);
  rWing.addBox(0.22, 0.14, 0.32, 1.84, 0.14, 0.48, 'gold');
  const rightWingIdx = glb.addNode({ name: 'rightWing', parent: bodyIdx, translation: [0.65, 1.72, 0.18], primitives: [rWing] });

  glb.addAnimation('Idle', [
    bakeTrack(leftWingIdx, 'rotation', 1.5, 20, (u) => [Math.cos(u * TAU) * 0.12, 0, Math.sin(u * TAU) * 0.36 + 0.08]),
    bakeTrack(rightWingIdx, 'rotation', 1.5, 20, (u) => [Math.cos(u * TAU) * 0.12, 0, -Math.sin(u * TAU) * 0.36 - 0.08]),
    bakeTrack(bodyIdx, 'translation', 1.5, 20, (u) => [0, Math.sin(u * TAU - 0.8) * 0.18 + 0.10, 0]),
    bakeTrack(headIdx, 'rotation', 1.5, 20, (u) => [Math.sin(u * TAU) * 0.10, Math.sin(u * TAU) * 0.18, 0]),
    bakeTrack(tailIdx, 'rotation', 1.5, 20, (u) => [Math.sin(u * TAU) * 0.10, Math.cos(u * TAU) * 0.26, 0])
  ]);
  glb.addAnimation('Chase', [
    bakeTrack(leftWingIdx, 'rotation', 0.72, 20, (u) => [Math.cos(u * TAU) * 0.22, 0, Math.sin(u * TAU) * 0.62]),
    bakeTrack(rightWingIdx, 'rotation', 0.72, 20, (u) => [Math.cos(u * TAU) * 0.22, 0, -Math.sin(u * TAU) * 0.62]),
    bakeTrack(bodyIdx, 'translation', 0.72, 20, (u) => [0, Math.sin(u * TAU - 0.9) * 0.34 + 0.28, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.72, 20, (u) => [0.12 + Math.sin(u * TAU) * 0.08, 0, 0]),
    bakeTrack(tailIdx, 'rotation', 0.72, 20, (u) => [Math.sin(u * TAU) * 0.16, Math.cos(u * TAU) * 0.32, 0])
  ]);
  glb.addAnimation('Attack', [
    bakeTrack(leftWingIdx, 'rotation', 0.60, 16, (u) => [0.2 * bell(u, 0.3, 0.3), 0, 0.68 * bell(u, 0.28, 0.28) - 0.65 * bell(u, 0.65, 0.26)]),
    bakeTrack(rightWingIdx, 'rotation', 0.60, 16, (u) => [0.2 * bell(u, 0.3, 0.3), 0, -0.68 * bell(u, 0.28, 0.28) + 0.65 * bell(u, 0.65, 0.26)]),
    bakeTrack(headIdx, 'rotation', 0.60, 16, (u) => [-0.45 * bell(u, 0.28, 0.28) + 0.38 * bell(u, 0.64, 0.26), 0, 0]),
    bakeTrack(bodyIdx, 'rotation', 0.60, 16, (u) => [-0.14 * bell(u, 0.28, 0.28) + 0.22 * bell(u, 0.64, 0.26), 0, 0])
  ]);
  glb.addAnimation('Hurt', [
    bakeTrack(bodyIdx, 'rotation', 0.38, 12, (u) => [-0.22 * bell(u, 0.32, 0.32), 0, 0.16 * bell(u, 0.32, 0.32)]),
    bakeTrack(headIdx, 'rotation', 0.38, 12, (u) => [-0.35 * bell(u, 0.32, 0.32), 0, 0])
  ]);
  return glb.buildGLB();
}

// ============================================================================
// PART D: ALL 14 WORLD RESOURCE NODES (WIND SWAY, PULSE & WILDLIFE MOTION!)
// ============================================================================
function addWindSway(glb, nodeIdx, amp = 0.055, period = 3.2) {
  glb.addAnimation('Idle', [
    bakeTrack(nodeIdx, 'rotation', period, 16, (u) => [
      Math.sin(u * TAU + 0.6) * amp * 0.65,
      0,
      Math.sin(u * TAU) * amp + Math.sin(u * TAU * 2) * amp * 0.25
    ])
  ]);
}

function buildOakTree() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('leaf_dark', ({ noise }) => noise(['#1e5926', '#266b2f', '#194a20', '#2f8239'], 31));
  atlas.defineTile('leaf_mid', ({ noise }) => noise(['#2f8539', '#3ca147', '#256e2e', '#4bb857'], 43));
  atlas.defineTile('leaf_hi', ({ noise }) => noise(['#49b854', '#5ed169', '#3ca147', '#7ae684'], 57));
  const glb = new GLBModelBuilder('tree', atlas);
  const trunk = glb.mesh(0);
  trunk.addBox(0.56, 0.18, 0.24, 0, 0.09, 0, 'bark');
  trunk.addBox(0.24, 0.18, 0.56, 0, 0.09, 0, 'bark');
  trunk.addBox(0.32, 1.02, 0.32, 0, 0.51, 0, { top: 'log_end', bottom: 'log_end', side: 'bark' });
  const rootIdx = glb.addNode({ name: 'oak_tree_root', primitives: [trunk] });

  const canopy = glb.mesh(0);
  canopy.addBox(1.24, 0.44, 1.24, 0, 0.28, 0, { top: 'leaf_mid', side: 'leaf_dark', bottom: 'leaf_dark' });
  canopy.addBox(0.52, 0.38, 0.56, -0.46, 0.32, 0.28, { top: 'leaf_hi', side: 'leaf_mid', bottom: 'leaf_dark' });
  canopy.addBox(0.48, 0.36, 0.52, 0.44, 0.36, -0.26, { top: 'leaf_mid', side: 'leaf_dark', bottom: 'leaf_dark' });
  canopy.addBox(0.96, 0.40, 0.96, 0, 0.66, 0, { top: 'leaf_hi', side: 'leaf_mid', bottom: 'leaf_dark' });
  canopy.addBox(0.56, 0.28, 0.56, 0.04, 0.98, -0.02, 'leaf_hi');
  const canopyIdx = glb.addNode({ name: 'canopy', parent: rootIdx, translation: [0, 0.90, 0], primitives: [canopy] });
  addWindSway(glb, canopyIdx, 0.065, 3.2);
  return glb.buildGLB();
}

function buildPineTree() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('pine', ({ noise }) => noise(['#1e5245', '#276b5a', '#163d33', '#31806c'], 61));
  atlas.defineTile('snow_top', ({ fill, px }) => { fill('#e8f4fc'); px(0, 12, 16, 4, '#276b5a'); });
  const glb = new GLBModelBuilder('pine_tree', atlas);
  const trunk = glb.mesh(0);
  trunk.addBox(0.28, 0.72, 0.28, 0, 0.36, 0, 'bark');
  const rootIdx = glb.addNode({ name: 'pine_tree_root', primitives: [trunk] });

  const boughs = glb.mesh(0);
  boughs.addBox(1.26, 0.38, 1.26, 0, 0.28, 0, { top: 'snow_top', side: 'pine', bottom: 'pine' });
  boughs.addBox(0.96, 0.38, 0.96, 0, 0.66, 0, { top: 'snow_top', side: 'pine', bottom: 'pine' });
  boughs.addBox(0.66, 0.36, 0.66, 0, 1.02, 0, { top: 'snow_top', side: 'pine', bottom: 'pine' });
  boughs.addBox(0.36, 0.32, 0.36, 0, 1.36, 0, 'snow_top');
  const boughsIdx = glb.addNode({ name: 'boughs', parent: rootIdx, translation: [0, 0.60, 0], primitives: [boughs] });
  addWindSway(glb, boughsIdx, 0.055, 2.9);
  return glb.buildGLB();
}

function buildDeadTree() {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('dead', ({ noise }) => noise(['#4a3c3a', '#382d2c', '#5c4b49'], 13));
  const glb = new GLBModelBuilder('dead_tree', atlas);
  const m = glb.mesh(0);
  m.addBox(0.30, 1.48, 0.30, 0, 0.74, 0, 'dead', [0, 0, 0.06]);
  m.addBox(0.14, 0.68, 0.14, 0.28, 1.12, 0, 'dead', [0, 0, -0.78]);
  m.addBox(0.12, 0.56, 0.12, -0.26, 0.96, 0.10, 'dead', [0.1, 0, 0.72]);
  const rootIdx = glb.addNode({ name: 'dead_tree_root', primitives: [m] });
  addWindSway(glb, rootIdx, 0.032, 3.8);
  return glb.buildGLB();
}

function buildRock(name, desert = false) {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('sandstone', ({ noise }) => noise(['#c79658', '#d9aa6c', '#a67a42'], 29));
  const tile = desert ? 'sandstone' : 'stone';
  const glb = new GLBModelBuilder(name, atlas);
  const m = glb.mesh(0);
  m.addBox(0.84, 0.42, 0.78, 0, 0.21, 0, tile);
  m.addBox(0.58, 0.26, 0.54, -0.06, 0.52, -0.04, desert ? 'sandstone' : 'dark_stone');
  m.addBox(0.38, 0.24, 0.36, 0.28, 0.12, 0.24, tile);
  const rootIdx = glb.addNode({ name: `${name}_root`, primitives: [m] });
  addSubtleIdlePulse(glb, rootIdx, 0.005, 4.0);
  return glb.buildGLB();
}

function buildOreVein(name, { oreColor, oreHi, oreDark, emissiveRGB = null }) {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('ore', ({ fill, px, border }) => { fill(oreColor); border(oreDark); px(2, 2, 6, 5, oreHi); px(3, 3, 3, 2, '#ffffff'); });
  const glb = new GLBModelBuilder(name, atlas);
  const oreMat = emissiveRGB ? glb.addEmissiveMaterial(`${name}_glow`, emissiveRGB) : 0;
  const rock = glb.mesh(0);
  rock.addBox(0.86, 0.42, 0.80, 0, 0.21, 0, 'stone');
  rock.addBox(0.62, 0.28, 0.58, -0.06, 0.52, -0.04, 'dark_stone');
  const rootIdx = glb.addNode({ name: `${name}_root`, primitives: [rock] });

  const ore = glb.mesh(oreMat);
  ore.addBox(0.24, 0.22, 0.22, -0.28, 0.48, 0.22, 'ore', [0.2, 0.4, 0]);
  ore.addBox(0.22, 0.20, 0.22, 0.26, 0.36, -0.20, 'ore', [0, -0.3, 0.2]);
  ore.addBox(0.20, 0.18, 0.20, 0.04, 0.70, 0.04, 'ore', [0.1, 0.5, 0.1]);
  const oreIdx = glb.addNode({ name: 'ore_veins', parent: rootIdx, primitives: [ore] });
  addSubtleIdlePulse(glb, oreIdx, 0.035, 2.6);
  return glb.buildGLB();
}

function buildCrystalNode() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('cry_blue', ({ fill, px }) => { fill('#38bdf8'); px(0, 0, 16, 5, '#e0f2fe'); px(4, 5, 5, 7, '#7dd3fc'); px(10, 8, 6, 8, '#1d4ed8'); });
  const glb = new GLBModelBuilder('crystal_node', atlas);
  const glowMat = glb.addEmissiveMaterial('crystal_glow', [0.25, 0.7, 1.0]);
  const base = glb.mesh(0);
  base.addBox(0.76, 0.20, 0.76, 0, 0.10, 0, 'dark_stone');
  const rootIdx = glb.addNode({ name: 'crystal_node_root', primitives: [base] });

  const cry = glb.mesh(glowMat);
  cry.addBox(0.28, 1.08, 0.28, 0, 0.54, 0, 'cry_blue');
  cry.addBox(0.20, 0.74, 0.20, -0.28, 0.36, 0.14, 'cry_blue', [0.1, 0, 0.32]);
  cry.addBox(0.20, 0.78, 0.20, 0.26, 0.38, -0.14, 'cry_blue', [-0.1, 0, -0.28]);
  const cryIdx = glb.addNode({ name: 'crystals', parent: rootIdx, translation: [0, 0.10, 0], primitives: [cry] });
  glb.addAnimation('Idle', [
    bakeTrack(cryIdx, 'scale', 2.2, 16, (u) => { const s = 1 + Math.sin(u * TAU) * 0.055; return [s, 1 + Math.sin(u * TAU) * 0.08, s]; }),
    bakeTrack(cryIdx, 'rotation', 2.2, 16, (u) => [0, Math.sin(u * TAU) * 0.08, 0])
  ]);
  return glb.buildGLB();
}

function buildBush(name, withBerries = false) {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('leaf', ({ noise }) => noise(['#2e8035', '#42a34a', '#1f5c24', '#56bd5e'], 47));
  atlas.defineTile('berry', ({ fill, px }) => { fill('#dc2626'); px(3, 3, 5, 5, '#fca5a5'); });
  const glb = new GLBModelBuilder(name, atlas);
  const m = glb.mesh(0);
  m.addBox(0.72, 0.50, 0.72, 0, 0.25, 0, 'leaf');
  m.addBox(0.48, 0.36, 0.48, 0.22, 0.22, 0.16, 'leaf');
  m.addBox(0.44, 0.34, 0.44, -0.20, 0.36, -0.12, 'leaf');
  if (withBerries) {
    for (const [bx, by, bz] of [[0.24, 0.46, 0.26], [-0.24, 0.44, 0.22], [0.06, 0.56, -0.14], [-0.16, 0.54, -0.24]]) {
      m.addBox(0.12, 0.12, 0.12, bx, by, bz, 'berry');
    }
  }
  const rootIdx = glb.addNode({ name: `${name}_root`, primitives: [m] });
  glb.addAnimation('Idle', [
    bakeTrack(rootIdx, 'rotation', 2.6, 16, (u) => [Math.sin(u * TAU) * 0.05, 0, Math.cos(u * TAU) * 0.06]),
    bakeTrack(rootIdx, 'scale', 2.6, 16, (u) => [1 + Math.sin(u * TAU) * 0.025, 1 - Math.sin(u * TAU) * 0.02, 1 + Math.sin(u * TAU) * 0.025])
  ]);
  return glb.buildGLB();
}

function buildCactus() {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('cactus', ({ fill, px, S }) => {
    fill('#2f8a3c');
    for (let x = 0; x < S; x += 4) px(x, 0, 1, S, '#1b5924');
    px(2, 4, 1, 1, '#d9f99d'); px(10, 11, 1, 1, '#d9f99d');
  });
  atlas.defineTile('flower', ({ fill, px }) => { fill('#f43f5e'); px(5, 5, 6, 6, '#fde047'); });
  const glb = new GLBModelBuilder('cactus', atlas);
  const m = glb.mesh(0);
  m.addBox(0.34, 1.24, 0.34, 0, 0.62, 0, 'cactus');
  m.addBox(0.24, 0.20, 0.20, -0.26, 0.58, 0, 'cactus');
  m.addBox(0.20, 0.46, 0.20, -0.34, 0.78, 0, 'cactus');
  m.addBox(0.24, 0.20, 0.20, 0.26, 0.46, 0, 'cactus');
  m.addBox(0.20, 0.48, 0.20, 0.34, 0.66, 0, 'cactus');
  m.addBox(0.18, 0.14, 0.18, 0, 1.30, 0, 'flower');
  const rootIdx = glb.addNode({ name: 'cactus_root', primitives: [m] });
  addWindSway(glb, rootIdx, 0.032, 3.6);
  return glb.buildGLB();
}

function buildWildAnimal() {
  const atlas = new PixelAtlas(4, 16);
  atlas.defineTile('fur', ({ noise }) => noise(['#b37644', '#c78954', '#8f5b31'], 73));
  atlas.defineTile('dark', ({ fill }) => fill('#5c381c'));
  atlas.defineTile('face', ({ fill, px }) => { fill('#c78954'); px(3, 5, 2, 2, '#111827'); px(11, 5, 2, 2, '#111827'); px(6, 10, 4, 3, '#331c0d'); });
  const glb = new GLBModelBuilder('wild_animal', atlas);
  const body = glb.mesh(0);
  body.addBox(0.36, 0.34, 0.72, 0, 0.52, 0, 'fur');
  for (const [lx, lz] of [[-0.12, -0.24], [0.12, -0.24], [-0.12, 0.24], [0.12, 0.24]]) body.addBox(0.10, 0.40, 0.10, lx, 0.20, lz, 'dark');
  const rootIdx = glb.addNode({ name: 'wild_animal_root', primitives: [body] });

  const neck = glb.mesh(0);
  neck.addBox(0.20, 0.34, 0.20, 0, 0.14, 0, 'fur');
  neck.addBox(0.26, 0.24, 0.30, 0, 0.30, 0.12, { front: 'face', side: 'fur', back: 'fur', top: 'fur', bottom: 'fur' });
  neck.addBox(0.06, 0.28, 0.06, -0.10, 0.52, 0.08, 'dark', [0, 0, 0.25]);
  neck.addBox(0.06, 0.28, 0.06, 0.10, 0.52, 0.08, 'dark', [0, 0, -0.25]);
  const headIdx = glb.addNode({ name: 'head', parent: rootIdx, translation: [0, 0.60, 0.30], primitives: [neck] });

  // Natural grazing nod + curious look around!
  glb.addAnimation('Idle', [
    bakeTrack(headIdx, 'rotation', 3.4, 20, (u) => [
      bell(u, 0.32, 0.26) * 0.48,
      Math.sin(u * TAU) * 0.36,
      0
    ]),
    bakeTrack(rootIdx, 'scale', 3.4, 20, (u) => {
      const b = Math.sin(u * TAU * 2) * 0.02;
      return [1 - b * 0.4, 1 + b, 1 - b * 0.4];
    })
  ]);
  return glb.buildGLB();
}

function buildDungeonChest() {
  const atlas = new PixelAtlas(4, 16);
  addCommonTiles(atlas);
  atlas.defineTile('d_wood', ({ fill, px, border }) => { fill('#4c3563'); border('#1e142b'); px(2, 2, 12, 4, '#6e4d8f'); });
  const glb = new GLBModelBuilder('dungeon_chest', atlas);
  const glowMat = glb.addEmissiveMaterial('chest_glow', [1.0, 0.8, 0.2]);
  const base = glb.mesh(0);
  base.addBox(0.80, 0.38, 0.58, 0, 0.19, 0, 'd_wood');
  base.addBox(0.08, 0.38, 0.62, -0.28, 0.19, 0, 'gold');
  base.addBox(0.08, 0.38, 0.62, 0.28, 0.19, 0, 'gold');
  const rootIdx = glb.addNode({ name: 'dungeon_chest_root', primitives: [base] });

  const lid = glb.mesh(0);
  lid.addBox(0.82, 0.18, 0.60, 0, 0.09, 0.29, 'd_wood');
  lid.addBox(0.08, 0.20, 0.62, -0.28, 0.10, 0.29, 'gold');
  lid.addBox(0.08, 0.20, 0.62, 0.28, 0.10, 0.29, 'gold');
  const lock = glb.mesh(glowMat);
  lock.addBox(0.16, 0.22, 0.10, 0, 0.02, 0.59, 'gold');
  const lidIdx = glb.addNode({ name: 'lid', parent: rootIdx, translation: [0, 0.38, -0.29], primitives: [lid, lock] });
  glb.addAnimation('Idle', [
    bakeTrack(lidIdx, 'rotation', 2.8, 16, (u) => [-bell(u, 0.5, 0.22) * 0.22, 0, 0])
  ]);
  return glb.buildGLB();
}

// ============================================================================
// PART E: ALL 54 ANIMATED MODELS + MANIFEST SYNC
// ============================================================================
const HERO_ANIMS = { idle: 'Idle', walk: 'Walk', run: 'Run', attack: 'Attack', gather: 'Gather', build: 'Build', hurt: 'Hurt', death: 'Death' };
const MON_ANIMS = { idle: 'Idle', patrol: 'Walk', chase: 'Walk', attack: 'Attack', take_damage: 'Hurt' };
const BOSS_ANIMS = { idle: 'Idle', patrol: 'Idle', chase: 'Chase', attack: 'Attack', take_damage: 'Hurt' };
const IDLE_ONLY = { idle: 'Idle' };

const CATALOG = [
  // 4 Hero Classes (8 clips each)
  { key: 'player_ranger', file: 'ranger.glb', animations: HERO_ANIMS, build: () => buildHeroClass('ranger') },
  { key: 'player_knight', file: 'knight.glb', animations: HERO_ANIMS, build: () => buildHeroClass('knight') },
  { key: 'player_mage', file: 'mage.glb', animations: HERO_ANIMS, build: () => buildHeroClass('mage') },
  { key: 'player_builder', file: 'builder.glb', animations: HERO_ANIMS, build: () => buildHeroClass('builder') },

  // 16 Base Buildings & Towers (all animated!)
  { key: 'building_wooden_wall', file: 'wooden_wall.glb', animations: IDLE_ONLY, build: buildWoodenWall },
  { key: 'building_stone_wall', file: 'stone_wall.glb', animations: IDLE_ONLY, build: buildStoneWall },
  { key: 'building_gate', file: 'gate.glb', animations: IDLE_ONLY, build: buildGate },
  { key: 'building_floor', file: 'floor.glb', animations: IDLE_ONLY, build: buildFloor },
  { key: 'building_roof', file: 'roof.glb', autoGround: false, animations: IDLE_ONLY, build: buildRoof },
  { key: 'building_storage_chest', file: 'storage_chest.glb', animations: IDLE_ONLY, build: buildStorageChest },
  { key: 'building_workbench', file: 'workbench.glb', animations: IDLE_ONLY, build: buildWorkbench },
  { key: 'building_campfire', file: 'campfire.glb', animations: IDLE_ONLY, build: buildCampfire },
  { key: 'building_torch', file: 'torch.glb', animations: IDLE_ONLY, build: buildTorch },
  { key: 'building_farm_plot', file: 'farm_plot.glb', animations: IDLE_ONLY, build: buildFarmPlot },
  { key: 'building_archer_tower', file: 'archer_tower.glb', animations: IDLE_ONLY, build: buildArcherTower },
  { key: 'building_cannon_tower', file: 'cannon_tower.glb', animations: IDLE_ONLY, build: buildCannonTower },
  { key: 'building_magic_tower', file: 'magic_tower.glb', animations: IDLE_ONLY, build: buildMagicTower },
  { key: 'building_ice_tower', file: 'ice_tower.glb', animations: IDLE_ONLY, build: buildIceTower },
  { key: 'building_fire_tower', file: 'fire_tower.glb', animations: IDLE_ONLY, build: buildFireTower },
  { key: 'building_tesla_tower', file: 'tesla_tower.glb', animations: IDLE_ONLY, build: buildTeslaTower },

  // 20 Monsters & 5 Bosses (4 clips each!)
  { key: 'monster_slime', file: 'slime.glb', animations: MON_ANIMS, build: () => buildSlime('slime', { outer: '#22c55e', hi: '#86efac', eye: '#052e16' }) },
  { key: 'monster_ice_slime', file: 'ice_slime.glb', animations: MON_ANIMS, build: () => buildSlime('ice_slime', { outer: '#38bdf8', hi: '#bae6fd', eye: '#0c4a6e' }) },
  { key: 'monster_poison_slime', file: 'poison_slime.glb', animations: MON_ANIMS, build: () => buildSlime('poison_slime', { outer: '#84cc16', hi: '#d9f99d', eye: '#1a2e05' }) },
  { key: 'monster_goblin', file: 'goblin.glb', animations: MON_ANIMS, build: () => buildHumanoidMonster('goblin', { skin: '#52a83e', skinHi: '#74c95f', skinDark: '#357327', armor: '#784523', armorHi: '#a36534', armorDark: '#4a2912', eye: '#ef4444', ears: true, shield: 'plank' }) },
  { key: 'monster_desert_raider', file: 'desert_raider.glb', animations: MON_ANIMS, build: () => buildHumanoidMonster('desert_raider', { skin: '#c98e5b', skinHi: '#e0aa79', skinDark: '#99643a', armor: '#b45309', armorHi: '#f59e0b', armorDark: '#78350f', eye: '#fde047', turban: true, weaponTile: 'gold' }) },
  { key: 'monster_swamp_zombie', file: 'swamp_zombie.glb', animations: MON_ANIMS, build: () => buildHumanoidMonster('swamp_zombie', { skin: '#567351', skinHi: '#789972', skinDark: '#364a33', armor: '#3f4739', armorHi: '#5a6652', armorDark: '#232920', eye: '#bef264' }) },
  { key: 'monster_skeleton', file: 'skeleton.glb', animations: MON_ANIMS, build: () => buildHumanoidMonster('skeleton', { skin: '#e5e7eb', skinHi: '#ffffff', skinDark: '#9ca3af', armor: '#4b5563', armorHi: '#6b7280', armorDark: '#1f2937', eye: '#ef4444', skull: true, shield: 'dark_stone' }) },
  { key: 'monster_dark_knight', file: 'dark_knight.glb', animations: MON_ANIMS, build: () => buildHumanoidMonster('dark_knight', { skin: '#312e81', skinHi: '#4f46e5', skinDark: '#1e1b4b', armor: '#1e1b4b', armorHi: '#4338ca', armorDark: '#0f0e29', eye: '#f43f5e', horns: true, shield: 'obsidian' }) },
  { key: 'monster_wolf', file: 'wolf.glb', animations: MON_ANIMS, build: () => buildWolf('wolf', { fur: '#64748b', furHi: '#94a3b8', furDark: '#334155', eye: '#facc15' }) },
  { key: 'monster_frost_wolf', file: 'frost_wolf.glb', animations: MON_ANIMS, build: () => buildWolf('frost_wolf', { fur: '#60a5fa', furHi: '#dbeafe', furDark: '#2563eb', eye: '#ffffff' }) },
  { key: 'monster_scorpion', file: 'scorpion.glb', animations: MON_ANIMS, build: buildScorpion },
  { key: 'monster_sand_worm', file: 'sand_worm.glb', animations: MON_ANIMS, build: buildSandWorm },
  { key: 'monster_snow_golem', file: 'snow_golem.glb', animations: MON_ANIMS, build: () => buildGolem('snow_golem', { body: '#cbd5e1', hi: '#f8fafc', dark: '#94a3b8', eye: '#38bdf8', glowRGB: [0.3, 0.85, 1.0] }) },
  { key: 'monster_shadow_creature', file: 'shadow_creature.glb', animations: MON_ANIMS, build: () => buildGolem('shadow_creature', { body: '#3b0764', hi: '#7e22ce', dark: '#1e0533', eye: '#f0abfc', glowRGB: [0.95, 0.4, 1.0] }) },
  { key: 'monster_ancient_guardian', file: 'ancient_guardian.glb', animations: MON_ANIMS, build: () => buildGolem('ancient_guardian', { body: '#4c1d95', hi: '#8b5cf6', dark: '#2e1065', eye: '#fde047', glowRGB: [1.0, 0.85, 0.25] }) },
  { key: 'monster_forest_guardian', file: 'forest_guardian.glb', animations: BOSS_ANIMS, build: () => buildBossTitan('forest_guardian', { body: '#166534', hi: '#4ade80', dark: '#14532d', core: '#fef08a', glowRGB: [0.6, 1.0, 0.35] }) },
  { key: 'monster_frost_king', file: 'frost_king.glb', animations: BOSS_ANIMS, build: () => buildBossTitan('frost_king', { body: '#0369a1', hi: '#7dd3fc', dark: '#0c4a6e', core: '#e0f2fe', glowRGB: [0.35, 0.9, 1.0] }) },
  { key: 'monster_desert_colossus', file: 'desert_colossus.glb', animations: BOSS_ANIMS, build: () => buildBossTitan('desert_colossus', { body: '#b45309', hi: '#fcd34d', dark: '#78350f', core: '#ef4444', glowRGB: [1.0, 0.55, 0.15] }) },
  { key: 'monster_swamp_abomination', file: 'swamp_abomination.glb', animations: BOSS_ANIMS, build: () => buildBossTitan('swamp_abomination', { body: '#3f6212', hi: '#a3e635', dark: '#1a2e05', core: '#e879f9', glowRGB: [0.75, 1.0, 0.2] }) },
  { key: 'monster_ancient_dragon', file: 'ancient_dragon.glb', animations: BOSS_ANIMS, build: buildAncientDragon },

  // 14 World Resource Nodes (all animated!)
  { key: 'resource_tree', file: 'tree.glb', animations: IDLE_ONLY, build: buildOakTree },
  { key: 'resource_pine_tree', file: 'pine_tree.glb', animations: IDLE_ONLY, build: buildPineTree },
  { key: 'resource_dead_tree', file: 'dead_tree.glb', animations: IDLE_ONLY, build: buildDeadTree },
  { key: 'resource_rock', file: 'rock.glb', animations: IDLE_ONLY, build: () => buildRock('rock', false) },
  { key: 'resource_desert_rock', file: 'desert_rock.glb', animations: IDLE_ONLY, build: () => buildRock('desert_rock', true) },
  { key: 'resource_iron_vein', file: 'iron_vein.glb', animations: IDLE_ONLY, build: () => buildOreVein('iron_vein', { oreColor: '#d98a52', oreHi: '#ffc28f', oreDark: '#5c341b' }) },
  { key: 'resource_gold_vein', file: 'gold_vein.glb', animations: IDLE_ONLY, build: () => buildOreVein('gold_vein', { oreColor: '#eab308', oreHi: '#fef08a', oreDark: '#854d0e', emissiveRGB: [0.65, 0.5, 0.05] }) },
  { key: 'resource_coal_vein', file: 'coal_vein.glb', animations: IDLE_ONLY, build: () => buildOreVein('coal_vein', { oreColor: '#27272a', oreHi: '#52525b', oreDark: '#09090b' }) },
  { key: 'resource_crystal_node', file: 'crystal_node.glb', animations: IDLE_ONLY, build: buildCrystalNode },
  { key: 'resource_fiber_bush', file: 'fiber_bush.glb', animations: IDLE_ONLY, build: () => buildBush('fiber_bush', false) },
  { key: 'resource_berry_bush', file: 'berry_bush.glb', animations: IDLE_ONLY, build: () => buildBush('berry_bush', true) },
  { key: 'resource_cactus', file: 'cactus.glb', animations: IDLE_ONLY, build: buildCactus },
  { key: 'resource_wild_animal', file: 'wild_animal.glb', animations: IDLE_ONLY, build: buildWildAnimal },
  { key: 'resource_dungeon_chest', file: 'dungeon_chest.glb', animations: IDLE_ONLY, build: buildDungeonChest }
];

fs.mkdirSync(OUT_DIR, { recursive: true });
let totalBytes = 0;
const manifestModels = {};

for (const item of CATALOG) {
  const glbBuf = item.build();
  fs.writeFileSync(path.join(OUT_DIR, item.file), glbBuf);
  totalBytes += glbBuf.length;

  const entry = { file: item.file, scale: 1.0 };
  if (item.autoGround === false) entry.autoGround = false;
  if (item.animations) entry.animations = item.animations;
  manifestModels[item.key] = entry;
}

if (process.argv.includes('--sync-manifest')) {
  let existing = { textures: {}, icons: {}, audio: {} };
  try { existing = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')); } catch {}
  const updated = {
    note: 'Seluruh 54 model 3D voxel .glb (4 Hero 8-klip, 16 Bangunan & Tower, 20 Monster & Boss 4-klip, 14 Resource Alam) semuanya beranimasi glTF halus! Jalankan `npm run generate:models` setelah edit generator.',
    models: manifestModels,
    textures: existing.textures || {},
    icons: existing.icons || {},
    audio: existing.audio || {}
  };
  fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(updated, null, 2)}\n`, 'utf8');
  console.log(`Synced ${Object.keys(manifestModels).length} animated entries to manifest.json`);
}

console.log(`Generated ${CATALOG.length} animated pixel-art voxel .glb models (${(totalBytes / 1024).toFixed(1)} KB total) in ${OUT_DIR}`);
