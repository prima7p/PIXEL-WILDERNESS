import * as THREE from 'three';
import { toWorldX, toWorldZ } from '../core/constants.ts';
import type { InstantiatedModel } from '../core/AssetLoader.ts';
import type { MonsterState } from '../core/types.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

/**
 * 64-Bit Low-Poly 3D Monsters (16 Biome Monsters) & 5 Colossal 3D Bosses.
 * Supports custom `.glb` / `.gltf` overrides (`monster_<type>` or `<type>`)
 * from `/assets/manifest.json` with automatic fallback to procedural meshes.
 */
export class VoxelMonster {
  public readonly uid: string;
  public readonly type: string;
  public readonly isBoss: boolean;
  public disposition: 'passive' | 'neutral' | 'hostile' | 'tamed' = 'hostile';
  public tameLabel: string | null = null;
  public ownerPlayerId: number | null = null;
  public readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly models: VoxelModels;
  private customModel: InstantiatedModel | null = null;
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName: string | null = null;
  private wings: THREE.Object3D[] = [];
  private unitPlate: THREE.Sprite;
  private displayName: string;
  private lastPlateSig = '';
  private auraRing?: THREE.Mesh;
  private contactShadow?: THREE.Mesh;
  private bossOrbs?: THREE.Group;
  private bossOrbGeo?: THREE.OctahedronGeometry;
  private bossOrbMat?: THREE.MeshStandardMaterial;
  private leanX = 0;

  public targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private phase = Math.random() * Math.PI * 2;
  private state = 'idle';
  private isSlowed = false;
  private isBurning = false;
  private hitFlashTimer = 0;
  private clonedMats = false;
  private readonly ownMats: THREE.MeshStandardMaterial[] = [];
  private readonly savedEmissive = new Map<THREE.MeshStandardMaterial, { hex: number; intensity: number }>();

  constructor(models: VoxelModels, data: MonsterState) {
    this.models = models;
    this.uid = data.uid;
    this.type = data.type;
    this.isBoss = Boolean(data.isBoss);
    this.disposition = data.disposition || 'hostile';
    this.tameLabel = data.tameLabel || null;
    this.ownerPlayerId = data.ownerPlayerId || null;
    this.root.userData.monsterUid = data.uid;

    this.root.add(this.body);
    this._buildMonster64();

    // Soft stylized ground contact shadow scaled to creature silhouette
    const shR = this.isBoss ? 2.85 : this.type === 'wild_horse' || this.type === 'frost_bear' ? 1.55 : this.type === 'rabbit' ? 0.72 : 1.12;
    this.root.add(models.createBlobShadow(shR, shR * 0.9, 0.03));

    const plateY = this.isBoss ? 4.05 : this.type === 'wild_horse' ? 2.35 : this.type === 'rabbit' ? 1.35 : 1.95;
    this.displayName = data.name;
    const [textCol, barCol] = this._plateColors();
    this.unitPlate = models.createUnitPlate(
      this._plateLabel(),
      textCol,
      barCol,
      data.hp / Math.max(1, data.maxHp),
      this.isBoss
    );
    this.unitPlate.position.set(0, plateY, 0);
    this.root.add(this.unitPlate);

    // Ground contact shadow disc scaled per creature footprint for crisp 3/4 Top-Down depth
    const shadowRadius =
      this.type === 'ancient_dragon' ? 1.45 :
      this.isBoss ? 1.18 :
      this.type === 'wild_horse' || this.type === 'frost_bear' || this.type === 'young_wyvern' ? 0.76 :
      this.type === 'deer' || this.type === 'wild_boar' || this.type === 'wolf' || this.type === 'frost_wolf' || this.type === 'snow_golem' || this.type === 'ancient_guardian' ? 0.58 :
      this.type === 'rabbit' || this.type === 'wolf_pup' || this.type === 'crystal_wisp' ? 0.36 : 0.48;
    const shadowGeo = new THREE.CircleGeometry(shadowRadius, 14);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050812,
      transparent: true,
      opacity: this.isBoss ? 0.46 : 0.38,
      depthWrite: false
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.024;
    this.root.add(this.contactShadow);

    if (this.isBoss) {
      const bossAccent: Record<string, number> = {
        forest_guardian: 0x4ade80,
        frost_king: 0x38bdf8,
        desert_colossus: 0xfbbf24,
        swamp_abomination: 0xa3e635,
        ancient_dragon: 0xf97316
      };
      const accentHex = bossAccent[this.type] ?? 0xf59e0b;
      const ringGeo = new THREE.RingGeometry(1.25, 1.55, 28);
      const ringMat = new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide, transparent: true, opacity: 0.48, depthWrite: false });
      this.auraRing = new THREE.Mesh(ringGeo, ringMat);
      this.auraRing.rotation.x = -Math.PI / 2;
      this.auraRing.position.y = 0.05;
      this.root.add(this.auraRing);

      // 3 Orbiting Elemental Rune Crystals circling Colossal Bosses!
      this.bossOrbs = new THREE.Group();
      this.bossOrbGeo = new THREE.OctahedronGeometry(0.18, 0);
      this.bossOrbMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: accentHex,
        emissiveIntensity: 1.15,
        roughness: 0.25
      });
      for (let i = 0; i < 3; i++) {
        const orb = new THREE.Mesh(this.bossOrbGeo, this.bossOrbMat);
        const ang = (i * Math.PI * 2) / 3;
        orb.position.set(Math.cos(ang) * 1.48, 1.65, Math.sin(ang) * 1.48);
        this.bossOrbs.add(orb);
      }
      this.root.add(this.bossOrbs);
    }

    this.sync(data, true);
  }

  private _plateColors(): [string, string] {
    if (this.isBoss) return ['#fde047', '#f59e0b'];
    if (this.disposition === 'tamed') return ['#67e8f9', '#22d3ee'];
    if (this.disposition === 'passive') return ['#bbf7d0', '#4ade80'];
    if (this.disposition === 'neutral') return ['#fde68a', '#f59e0b'];
    return ['#fca5a5', '#ef4444'];
  }

  private _plateLabel(): string {
    const base =
      this.disposition === 'tamed' ? `🐺 ${this.displayName}` :
      this.tameLabel ? `🐾 ${this.displayName}` : this.displayName;
    const fx = `${this.isSlowed ? ' ❄' : ''}${this.isBurning ? ' 🔥' : ''}`;
    return `${base}${fx}`;
  }

  private _buildMonster64(): void {
    const custom = this.models.assets.instantiateModel([`monster_${this.type}`, this.type]);
    if (custom) {
      this.customModel = custom;
      this.body.add(custom.root);
      return;
    }

    const m = this.models;
    const styles: Record<string, { color: number; hi: number; eye: number; kind: string }> = {
      // Passive / Neutral / Tameable Wildlife (8 species)
      rabbit: { color: 0xf5f5f4, hi: 0xfecdd3, eye: 0x111827, kind: 'rabbit' },
      deer: { color: 0xa16207, hi: 0xfef3c7, eye: 0x111827, kind: 'deer' },
      wild_boar: { color: 0x5c3a21, hi: 0x92400e, eye: 0xf97316, kind: 'boar' },
      wolf_pup: { color: 0x94a3b8, hi: 0xe2e8f0, eye: 0x38bdf8, kind: 'pup' },
      wild_horse: { color: 0x9a5b32, hi: 0xfef3c7, eye: 0x111827, kind: 'horse' },
      frost_bear: { color: 0xe2e8f0, hi: 0xbae6fd, eye: 0x0284c7, kind: 'bear' },
      crystal_lizard: { color: 0x06b6d4, hi: 0x67e8f9, eye: 0xfde047, kind: 'lizard' },
      crystal_wisp: { color: 0x38bdf8, hi: 0xc084fc, eye: 0xffffff, kind: 'wisp' },
      // Aggressive Monsters + 3 New Elites
      forest_spider: { color: 0x1e293b, hi: 0x475569, eye: 0xef4444, kind: 'spider' },
      dark_mage: { color: 0x3b0764, hi: 0x7e22ce, eye: 0xe879f9, kind: 'mage' },
      young_wyvern: { color: 0x334155, hi: 0x38bdf8, eye: 0xfde047, kind: 'wyvern' },
      slime: { color: 0x22c55e, hi: 0x86efac, eye: 0x052e16, kind: 'slime' },
      ice_slime: { color: 0x38bdf8, hi: 0xbae6fd, eye: 0x0c4a6e, kind: 'slime' },
      poison_slime: { color: 0x84cc16, hi: 0xd9f99d, eye: 0x1a2e05, kind: 'slime' },
      goblin: { color: 0x529c3f, hi: 0x7bc767, eye: 0xef4444, kind: 'humanoid' },
      desert_raider: { color: 0xc27836, hi: 0xe6a360, eye: 0xfde047, kind: 'humanoid' },
      swamp_zombie: { color: 0x54704f, hi: 0x7b9976, eye: 0xbef264, kind: 'humanoid' },
      skeleton: { color: 0xe5e7eb, hi: 0xffffff, eye: 0xef4444, kind: 'humanoid' },
      dark_knight: { color: 0x312e81, hi: 0x6366f1, eye: 0xf43f5e, kind: 'humanoid' },
      wolf: { color: 0x64748b, hi: 0x94a3b8, eye: 0xfacc15, kind: 'beast' },
      frost_wolf: { color: 0x60a5fa, hi: 0xdbeafe, eye: 0x1d4ed8, kind: 'beast' },
      scorpion: { color: 0xb45309, hi: 0xf59e0b, eye: 0x111827, kind: 'scorpion' },
      sand_worm: { color: 0xd97706, hi: 0xfbbf24, eye: 0x451a03, kind: 'golem' },
      snow_golem: { color: 0xcbd5e1, hi: 0xf8fafc, eye: 0x0284c7, kind: 'golem' },
      shadow_creature: { color: 0x4c1d95, hi: 0xa855f7, eye: 0xf0abfc, kind: 'golem' },
      ancient_guardian: { color: 0x5b21b6, hi: 0xc4b5fd, eye: 0xfde047, kind: 'golem' },
      forest_guardian: { color: 0x15803d, hi: 0x4ade80, eye: 0xfef08a, kind: 'boss' },
      frost_king: { color: 0x0284c7, hi: 0x7dd3fc, eye: 0xffffff, kind: 'boss' },
      desert_colossus: { color: 0xb45309, hi: 0xfcd34d, eye: 0xef4444, kind: 'boss' },
      swamp_abomination: { color: 0x3f6212, hi: 0xa3e635, eye: 0xe879f9, kind: 'boss' },
      ancient_dragon: { color: 0x991b1b, hi: 0xf97316, eye: 0xfde047, kind: 'dragon' }
    };

    const s = styles[this.type] || styles.slime;
    const bodyMat = m.mat(s.color);
    const hiMat = m.mat(s.hi);
    const eyeMat = m.mat(s.eye, s.eye);

    if (s.kind === 'slime') {
      // Glossy translucent low-poly gelatinous dome + inner nucleus!
      const dome = m.mesh(new THREE.IcosahedronGeometry(0.46, 1), m.mat(s.color, 0x000000, 0.85), 0, 0.34, 0);
      dome.scale.set(1.08, 0.78, 1.08);
      this.body.add(dome);
      this.body.add(m.dodec(0.22, hiMat, 0, 0.32, 0, false));
      this.body.add(m.box(0.1, 0.1, 0.06, eyeMat, -0.15, 0.4, 0.42, false));
      this.body.add(m.box(0.1, 0.1, 0.06, eyeMat, 0.15, 0.4, 0.42, false));
    } else if (s.kind === 'humanoid') {
      this.body.add(m.cyl(0.09, 0.08, 0.42, 6, m.mat(0x1f2937), -0.14, 0.21, 0));
      this.body.add(m.cyl(0.09, 0.08, 0.42, 6, m.mat(0x1f2937), 0.14, 0.21, 0));
      this.body.add(m.cyl(0.25, 0.2, 0.56, 7, hiMat, 0, 0.68, 0));
      this.body.add(m.dodec(0.24, bodyMat, 0, 1.18, 0));
      this.body.add(m.box(0.08, 0.08, 0.05, eyeMat, -0.09, 1.2, 0.22, false));
      this.body.add(m.box(0.08, 0.08, 0.05, eyeMat, 0.09, 1.2, 0.22, false));
      // Weapon spear/club + shield
      this.body.add(m.cyl(0.04, 0.05, 0.9, 5, m.mat(0xcbd5e1), 0.38, 0.8, 0.12));
      this.body.add(m.cyl(0.24, 0.24, 0.07, 7, m.mat(0x78350f), -0.34, 0.72, 0.16));
      this.body.children[this.body.children.length - 1].rotation.x = Math.PI / 2;
    } else if (s.kind === 'beast') {
      const torso = m.cyl(0.22, 0.24, 0.84, 7, bodyMat, 0, 0.46, 0);
      torso.rotation.x = Math.PI / 2;
      this.body.add(torso);
      this.body.add(m.dodec(0.22, hiMat, 0, 0.7, 0.44));
      const snout = m.cone(0.12, 0.26, 6, hiMat, 0, 0.66, 0.66);
      snout.rotation.x = Math.PI / 2;
      this.body.add(snout);
      this.body.add(m.cone(0.06, 0.18, 5, bodyMat, -0.12, 0.92, 0.4));
      this.body.add(m.cone(0.06, 0.18, 5, bodyMat, 0.12, 0.92, 0.4));
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, -0.1, 0.76, 0.6, false));
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, 0.1, 0.76, 0.6, false));
      for (const [lx, lz] of [[-0.17, -0.28], [0.17, -0.28], [-0.17, 0.28], [0.17, 0.28]]) {
        this.body.add(m.cyl(0.06, 0.05, 0.34, 5, m.mat(0x1f2937), lx, 0.17, lz));
      }
    } else if (s.kind === 'scorpion') {
      const carapace = m.dodec(0.36, bodyMat, 0, 0.34, 0);
      carapace.scale.set(1.0, 0.62, 1.35);
      this.body.add(carapace);
      // Segmented curving scorpion stinger tail!
      this.body.add(m.dodec(0.16, bodyMat, 0, 0.56, -0.48));
      this.body.add(m.dodec(0.14, hiMat, 0, 0.86, -0.44));
      const stinger = m.cone(0.09, 0.3, 5, m.mat(0xef4444, 0x7f1d1d), 0, 1.06, -0.22);
      stinger.rotation.x = 1.15;
      this.body.add(stinger);
      // Twin pincers
      this.body.add(m.cone(0.12, 0.34, 5, hiMat, -0.32, 0.36, 0.52));
      this.body.add(m.cone(0.12, 0.34, 5, hiMat, 0.32, 0.36, 0.52));
    } else if (s.kind === 'golem') {
      // Sculpted rocky boulder titan with heavy fists
      this.body.add(m.dodec(0.56, bodyMat, 0, 0.76, 0));
      this.body.add(m.dodec(0.28, hiMat, -0.58, 0.7, 0.1));
      this.body.add(m.dodec(0.28, hiMat, 0.58, 0.7, 0.1));
      this.body.add(m.octa(0.11, eyeMat, -0.18, 0.92, 0.48, false));
      this.body.add(m.octa(0.11, eyeMat, 0.18, 0.92, 0.48, false));
    } else if (s.kind === 'boss') {
      // Colossal 64-Bit Low-Poly Boss Titan!
      this.body.add(m.cyl(0.75, 0.62, 1.85, 8, bodyMat, 0, 1.15, 0));
      this.body.add(m.dodec(0.56, hiMat, -1.02, 1.48, 0));
      this.body.add(m.dodec(0.56, hiMat, 1.02, 1.48, 0));
      this.body.add(m.dodec(0.58, bodyMat, 0, 2.22, 0));
      // Ornate conical golden crown spikes
      const gold = m.mat(0xfbbf24, 0x78350f);
      this.body.add(m.cone(0.16, 0.62, 6, gold, -0.36, 2.86, 0));
      this.body.add(m.cone(0.2, 0.82, 6, gold, 0, 2.98, 0));
      this.body.add(m.cone(0.16, 0.62, 6, gold, 0.36, 2.86, 0));
      // Glowing elemental chest core & eyes
      this.body.add(m.octa(0.32, hiMat, 0, 1.25, 0.72, false));
      this.body.add(m.box(0.22, 0.14, 0.08, eyeMat, -0.24, 2.28, 0.54, false));
      this.body.add(m.box(0.22, 0.14, 0.08, eyeMat, 0.24, 2.28, 0.54, false));
    } else if (s.kind === 'dragon') {
      // Colossal 64-Bit Low-Poly Ancient Dragon with snout, curved horns, tail & bat-wings!
      const torso = m.cyl(0.66, 0.78, 2.1, 8, bodyMat, 0, 1.42, 0);
      torso.rotation.x = Math.PI / 2 - 0.15;
      this.body.add(torso);
      // Molten orange belly core
      this.body.add(m.dodec(0.62, hiMat, 0, 1.05, 0.22, false));
      // Sculpted Dragon Head + Snout + Golden Curved Horns
      this.body.add(m.dodec(0.58, bodyMat, 0, 2.25, 1.05));
      const snout = m.cone(0.38, 0.85, 6, bodyMat, 0, 2.12, 1.72);
      snout.rotation.x = Math.PI / 2;
      this.body.add(snout);
      const hL = m.cone(0.14, 0.82, 6, m.mat(0xfbbf24, 0x78350f), -0.36, 2.92, 0.88);
      hL.rotation.set(-0.35, 0, 0.22);
      const hR = m.cone(0.14, 0.82, 6, m.mat(0xfbbf24, 0x78350f), 0.36, 2.92, 0.88);
      hR.rotation.set(-0.35, 0, -0.22);
      this.body.add(hL, hR);
      // Segmented spiked tail
      const tail = m.cone(0.42, 1.8, 6, bodyMat, 0, 0.95, -1.75);
      tail.rotation.x = -Math.PI / 2 + 0.25;
      this.body.add(tail);
      // Blazing eyes
      this.body.add(m.box(0.22, 0.15, 0.08, eyeMat, -0.28, 2.38, 1.54, false));
      this.body.add(m.box(0.22, 0.15, 0.08, eyeMat, 0.28, 2.38, 1.54, false));

      // Wide sweeping low-poly Dragon Wings
      const wingMat = m.mat(0x7f1d1d);
      const leftWing = new THREE.Group();
      leftWing.position.set(-0.72, 1.75, 0.1);
      leftWing.add(m.box(1.9, 0.1, 1.35, wingMat, -0.95, 0, 0));
      leftWing.add(m.cone(0.42, 1.4, 4, m.mat(0x450a0a), -1.75, 0.15, -0.2));
      const rightWing = new THREE.Group();
      rightWing.position.set(0.72, 1.75, 0.1);
      rightWing.add(m.box(1.9, 0.1, 1.35, wingMat, 0.95, 0, 0));
      rightWing.add(m.cone(0.42, 1.4, 4, m.mat(0x450a0a), 1.75, 0.15, -0.2));
      this.body.add(leftWing, rightWing);
      this.wings = [leftWing, rightWing];
    } else if (s.kind === 'rabbit') {
      this.body.add(m.box(0.38, 0.30, 0.48, bodyMat, 0, 0.22, 0));
      this.body.add(m.box(0.26, 0.24, 0.26, bodyMat, 0, 0.38, 0.24));
      this.body.add(m.box(0.08, 0.30, 0.08, bodyMat, -0.09, 0.62, 0.22));
      this.body.add(m.box(0.08, 0.30, 0.08, bodyMat, 0.09, 0.62, 0.22));
      this.body.add(m.box(0.14, 0.14, 0.14, hiMat, 0, 0.26, -0.28, false));
      this.body.add(m.box(0.05, 0.05, 0.04, eyeMat, -0.08, 0.42, 0.38, false));
      this.body.add(m.box(0.05, 0.05, 0.04, eyeMat, 0.08, 0.42, 0.38, false));
    } else if (s.kind === 'deer') {
      this.body.add(m.box(0.46, 0.42, 0.96, bodyMat, 0, 0.72, 0));
      this.body.add(m.box(0.24, 0.46, 0.24, bodyMat, 0, 1.06, 0.44));
      this.body.add(m.box(0.24, 0.22, 0.38, bodyMat, 0, 1.24, 0.58));
      const antlerMat = m.mat(0xfbbf24);
      this.body.add(m.box(0.06, 0.34, 0.06, antlerMat, -0.14, 1.48, 0.46));
      this.body.add(m.box(0.06, 0.34, 0.06, antlerMat, 0.14, 1.48, 0.46));
      this.body.add(m.box(0.20, 0.06, 0.06, antlerMat, -0.22, 1.56, 0.46));
      this.body.add(m.box(0.20, 0.06, 0.06, antlerMat, 0.22, 1.56, 0.46));
      for (const [lx, lz] of [[-0.16, -0.34], [0.16, -0.34], [-0.16, 0.34], [0.16, 0.34]]) {
        this.body.add(m.box(0.10, 0.54, 0.10, hiMat, lx, 0.27, lz));
      }
    } else if (s.kind === 'boar') {
      this.body.add(m.box(0.58, 0.48, 0.86, bodyMat, 0, 0.44, 0));
      this.body.add(m.box(0.42, 0.36, 0.36, hiMat, 0, 0.48, 0.48));
      const tuskMat = m.mat(0xfef3c7);
      this.body.add(m.cone(0.05, 0.22, 4, tuskMat, -0.18, 0.48, 0.68));
      this.body.add(m.cone(0.05, 0.22, 4, tuskMat, 0.18, 0.48, 0.68));
      for (const [lx, lz] of [[-0.20, -0.28], [0.20, -0.28], [-0.20, 0.28], [0.20, 0.28]]) {
        this.body.add(m.box(0.13, 0.28, 0.13, m.mat(0x29180d), lx, 0.14, lz));
      }
    } else if (s.kind === 'pup') {
      this.body.add(m.box(0.38, 0.32, 0.68, bodyMat, 0, 0.36, 0));
      this.body.add(m.box(0.32, 0.28, 0.32, hiMat, 0, 0.56, 0.36));
      this.body.add(m.box(0.16, 0.14, 0.18, hiMat, 0, 0.50, 0.56));
      this.body.add(m.cone(0.07, 0.18, 4, bodyMat, -0.11, 0.78, 0.34));
      this.body.add(m.cone(0.07, 0.18, 4, bodyMat, 0.11, 0.78, 0.34));
      this.body.add(m.box(0.36, 0.08, 0.08, m.mat(0x22d3ee, 0x0ea5e9), 0, 0.48, 0.22, false));
      this.body.add(m.box(0.06, 0.06, 0.04, eyeMat, -0.09, 0.60, 0.53, false));
      this.body.add(m.box(0.06, 0.06, 0.04, eyeMat, 0.09, 0.60, 0.53, false));
      for (const [lx, lz] of [[-0.13, -0.22], [0.13, -0.22], [-0.13, 0.22], [0.13, 0.22]]) {
        this.body.add(m.box(0.09, 0.26, 0.09, hiMat, lx, 0.13, lz));
      }
    } else if (s.kind === 'horse') {
      this.body.add(m.box(0.64, 0.54, 1.28, bodyMat, 0, 0.74, 0));
      const neck = m.box(0.30, 0.56, 0.32, bodyMat, 0, 1.14, 0.54);
      neck.rotation.x = 0.24;
      this.body.add(neck);
      this.body.add(m.box(0.28, 0.26, 0.50, bodyMat, 0, 1.36, 0.78));
      this.body.add(m.box(0.12, 0.52, 0.14, hiMat, 0, 1.22, 0.40));
      for (const [lx, lz] of [[-0.22, -0.44], [0.22, -0.44], [-0.22, 0.44], [0.22, 0.44]]) {
        this.body.add(m.box(0.15, 0.54, 0.15, m.mat(0x452613), lx, 0.27, lz));
      }
    } else if (s.kind === 'bear') {
      this.body.add(m.box(0.86, 0.76, 1.24, bodyMat, 0, 0.72, 0));
      this.body.add(m.box(0.56, 0.50, 0.52, hiMat, 0, 0.92, 0.74));
      this.body.add(m.box(0.10, 0.10, 0.06, eyeMat, -0.16, 0.98, 1.0, false));
      this.body.add(m.box(0.10, 0.10, 0.06, eyeMat, 0.16, 0.98, 1.0, false));
      for (const [lx, lz] of [[-0.30, -0.40], [0.30, -0.40], [-0.30, 0.40], [0.30, 0.40]]) {
        this.body.add(m.box(0.24, 0.44, 0.24, bodyMat, lx, 0.22, lz));
      }
    } else if (s.kind === 'lizard') {
      this.body.add(m.box(0.42, 0.22, 0.88, bodyMat, 0, 0.20, 0));
      this.body.add(m.cone(0.14, 0.58, 5, bodyMat, 0, 0.18, -0.68));
      this.body.children[this.body.children.length - 1].rotation.x = -Math.PI / 2;
      for (let i = -1; i <= 1; i++) {
        this.body.add(m.octa(0.15, m.mat(s.hi, s.color), 0, 0.40, i * 0.26, false));
      }
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, -0.14, 0.26, 0.44, false));
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, 0.14, 0.26, 0.44, false));
    } else if (s.kind === 'wisp') {
      this.body.add(m.octa(0.36, m.mat(s.color, s.color), 0, 1.05, 0, false));
      this.body.add(m.octa(0.18, m.mat(s.hi, s.hi), 0.44, 1.25, 0, false));
      this.body.add(m.octa(0.16, m.mat(0xffffff, s.color), -0.40, 0.88, 0.15, false));
    } else if (s.kind === 'spider') {
      this.body.add(m.dodec(0.36, bodyMat, 0, 0.36, -0.22));
      this.body.add(m.dodec(0.24, hiMat, 0, 0.32, 0.28));
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, -0.09, 0.36, 0.49, false));
      this.body.add(m.box(0.07, 0.07, 0.05, eyeMat, 0.09, 0.36, 0.49, false));
      for (const side of [-1, 1]) {
        for (const zOff of [-0.30, -0.10, 0.10, 0.28]) {
          const leg = m.box(0.54, 0.07, 0.07, bodyMat, side * 0.44, 0.22, zOff);
          leg.rotation.z = side * -0.45;
          this.body.add(leg);
        }
      }
    } else if (s.kind === 'mage') {
      this.body.add(m.cone(0.36, 1.05, 7, bodyMat, 0, 0.55, 0));
      this.body.add(m.dodec(0.22, m.mat(0x0f172a), 0, 1.22, 0));
      this.body.add(m.cone(0.34, 0.56, 7, hiMat, 0, 1.56, 0));
      this.body.add(m.box(0.08, 0.06, 0.05, eyeMat, -0.08, 1.24, 0.20, false));
      this.body.add(m.box(0.08, 0.06, 0.05, eyeMat, 0.08, 1.24, 0.20, false));
      this.body.add(m.cyl(0.04, 0.04, 1.45, 5, m.mat(0x451a03), 0.40, 0.85, 0.16));
      this.body.add(m.octa(0.16, m.mat(0xe879f9, 0xa855f7), 0.40, 1.65, 0.16, false));
    } else if (s.kind === 'wyvern') {
      const torso = m.cyl(0.34, 0.40, 1.15, 7, bodyMat, 0, 1.10, 0);
      torso.rotation.x = Math.PI / 2 - 0.15;
      this.body.add(torso);
      this.body.add(m.dodec(0.32, bodyMat, 0, 1.52, 0.56));
      this.body.add(m.box(0.10, 0.08, 0.06, eyeMat, -0.14, 1.58, 0.82, false));
      this.body.add(m.box(0.10, 0.08, 0.06, eyeMat, 0.14, 1.58, 0.82, false));
      const lw = new THREE.Group();
      lw.position.set(-0.38, 1.24, 0);
      lw.add(m.box(1.15, 0.07, 0.82, hiMat, -0.58, 0, 0));
      const rw = new THREE.Group();
      rw.position.set(0.38, 1.24, 0);
      rw.add(m.box(1.15, 0.07, 0.82, hiMat, 0.58, 0, 0));
      this.body.add(lw, rw);
      this.wings = [lw, rw];
    }
  }

  sync(data: MonsterState, snap = false): void {
    const wx = toWorldX(data.x);
    const wz = toWorldZ(data.y);
    if (!snap) {
      const dx = wx - this.targetPos.x;
      const dz = wz - this.targetPos.z;
      if (Math.hypot(dx, dz) > 0.015) this.targetYaw = Math.atan2(dx, dz);
    }
    this.targetPos.set(wx, 0, wz);
    if (snap) this.root.position.copy(this.targetPos);
    this.state = data.state || 'idle';
    this.disposition = data.disposition || 'hostile';
    this.tameLabel = data.tameLabel || null;
    this.ownerPlayerId = data.ownerPlayerId || null;
    this.displayName = data.name || this.displayName;
    const prevSlow = this.isSlowed;
    const prevBurn = this.isBurning;
    this.isSlowed = Boolean(data.slowed);
    this.isBurning = Boolean(data.burning);

    const ratio = Math.max(0, Math.min(1, data.hp / Math.max(1, data.maxHp)));
    const hpPct = Math.round(ratio * 100);
    const sig = `${this.displayName}:${this.disposition}:${Boolean(this.tameLabel)}:${this.isSlowed ? 1 : 0}:${this.isBurning ? 1 : 0}:${hpPct}`;
    if (sig !== this.lastPlateSig) {
      this.lastPlateSig = sig;
      const [textCol, barCol] = this._plateColors();
      this.models.updateUnitPlate(
        this.unitPlate,
        this._plateLabel(),
        textCol,
        barCol,
        ratio
      );
    }

    if (this.disposition === 'tamed' && !this.isBoss && !this.auraRing) {
      const ringGeo = new THREE.RingGeometry(0.46, 0.58, 20);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.52,
        depthWrite: false
      });
      this.auraRing = new THREE.Mesh(ringGeo, ringMat);
      this.auraRing.rotation.x = -Math.PI / 2;
      this.auraRing.position.y = 0.04;
      this.root.add(this.auraRing);
    }

    if (prevSlow !== this.isSlowed || prevBurn !== this.isBurning) {
      this._applyElementalTint();
    }

    if (data.state === 'take_damage') {
      this.body.scale.set(1.14, 0.86, 1.14);
      this.triggerHitFlash(0.085);
    } else {
      this.body.scale.set(1, 1, 1);
    }
  }

  /**
   * Lazily clones shared VoxelModels materials onto this monster instance so Hit-Flash
   * and Frozen/Burning tints NEVER contaminate other monsters of the same species!
   */
  private _ensureOwnMaterials(): void {
    if (this.clonedMats) return;
    this.clonedMats = true;
    this.body.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((mat) => {
          const std = mat as THREE.MeshStandardMaterial;
          if (!std || !std.emissive) return mat;
          const clone = std.clone();
          this.ownMats.push(clone);
          this.savedEmissive.set(clone, { hex: clone.emissive.getHex(), intensity: clone.emissiveIntensity ?? 0 });
          return clone;
        });
      } else {
        const std = mesh.material as THREE.MeshStandardMaterial;
        if (!std || !std.emissive) return;
        const clone = std.clone();
        this.ownMats.push(clone);
        this.savedEmissive.set(clone, { hex: clone.emissive.getHex(), intensity: clone.emissiveIntensity ?? 0 });
        mesh.material = clone;
      }
    });
  }

  private _applyElementalTint(): void {
    if (this.hitFlashTimer > 0) return;
    if (!this.isSlowed && !this.isBurning && !this.clonedMats) return;
    this._ensureOwnMaterials();
    for (const [std, prev] of this.savedEmissive.entries()) {
      if (this.isBurning) {
        std.emissive.setHex(0xf97316);
        std.emissiveIntensity = 0.45;
      } else if (this.isSlowed) {
        std.emissive.setHex(0x38bdf8);
        std.emissiveIntensity = 0.42;
      } else {
        std.emissive.setHex(prev.hex);
        std.emissiveIntensity = prev.intensity;
      }
    }
  }

  public triggerHitFlash(duration = 0.095, soft = false): void {
    this._ensureOwnMaterials();
    this.hitFlashTimer = Math.max(this.hitFlashTimer, soft ? duration * 0.75 : duration);
    for (const std of this.ownMats) {
      std.emissive.setHex(soft ? 0xfbbf24 : 0xffffff);
      std.emissiveIntensity = soft ? 0.38 : 0.85;
    }
  }

  private _playCustomClip(state: string): void {
    if (!this.customModel?.mixer || this.customModel.clips.size === 0) return;
    const mapped = this.customModel.animMap[state]?.toLowerCase();
    const aliases: Record<string, string[]> = {
      idle: ['idle', 'stand'],
      patrol: ['walk', 'move', 'idle'],
      chase: ['run', 'chase', 'walk'],
      attack: ['attack', 'bite', 'slash'],
      take_damage: ['hurt', 'hit', 'damage']
    };
    const candidates = [mapped, state.toLowerCase(), ...(aliases[state] || ['idle'])].filter(
      (v): v is string => Boolean(v)
    );
    let chosen: THREE.AnimationClip | undefined;
    for (const c of candidates) {
      chosen = this.customModel.clips.get(c);
      if (chosen) break;
      for (const [k, clip] of this.customModel.clips.entries()) {
        if (k.includes(c)) {
          chosen = clip;
          break;
        }
      }
      if (chosen) break;
    }
    if (!chosen || this.activeClipName === chosen.name) return;
    const nextAction = this.customModel.mixer.clipAction(chosen);
    nextAction.reset().fadeIn(0.12).play();
    if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.fadeOut(0.12);
    }
    this.activeAction = nextAction;
    this.activeClipName = chosen.name;
  }

  update(dtSec: number): void {
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dtSec;
      if (this.hitFlashTimer <= 0) {
        this.hitFlashTimer = 0;
        this._applyElementalTint();
      }
    }

    this.root.position.lerp(this.targetPos, Math.min(1, dtSec * 12));
    const diff = Math.atan2(Math.sin(this.targetYaw - this.body.rotation.y), Math.cos(this.targetYaw - this.body.rotation.y));
    this.body.rotation.y += diff * Math.min(1, dtSec * 10);

    const speed = this.state === 'attack' ? 12 : this.state === 'chase' || this.state === 'flee' ? 9 : 4;
    this.phase += dtSec * speed;

    const isHoverer = this.type === 'crystal_wisp' || this.type === 'young_wyvern' || this.type === 'ancient_dragon';
    const isHopper = this.type === 'rabbit' || this.type === 'wolf_pup';
    let liftY = 0;

    if (this.customModel?.mixer) {
      this._playCustomClip(this.state);
      this.customModel.mixer.update(dtSec);
    } else if (this.type.includes('slime')) {
      const bounce = Math.abs(Math.sin(this.phase));
      liftY = bounce * 0.26;
      this.body.position.y = liftY;
      this.body.scale.set(1 + (1 - bounce) * 0.13, 0.88 + bounce * 0.2, 1 + (1 - bounce) * 0.13);
    } else if (isHoverer) {
      liftY = 0.18 + Math.sin(this.phase * 0.65) * 0.14;
      this.body.position.y = liftY;
    } else if (this.state === 'idle' || this.state === 'patrol') {
      // Gentle living breathing idle vs lively patrol step
      const moveAmp = this.state === 'patrol' ? (isHopper ? 0.22 : this.isBoss ? 0.14 : 0.10) : 0.025;
      liftY = this.state === 'patrol' ? Math.abs(Math.sin(this.phase)) * moveAmp : Math.sin(this.phase * 0.65) * moveAmp;
      this.body.position.y = Math.max(0, liftY);
      if (this.hitFlashTimer <= 0) {
        const breathe = 1 + Math.sin(this.phase * 0.6) * 0.025;
        this.body.scale.set(breathe, 1 / Math.sqrt(breathe), breathe);
      }
    } else {
      const bounceAmp = isHopper ? 0.28 : this.isBoss ? 0.20 : 0.15;
      liftY = Math.abs(Math.sin(this.phase)) * bounceAmp;
      this.body.position.y = liftY;
    }

    // Dynamic forward lean for chase/flee & snappy attack lunge animation
    let targetLeanX = 0;
    if (this.state === 'attack') {
      targetLeanX = 0.28 * Math.max(0, Math.sin(this.phase * 1.4));
    } else if (this.state === 'chase' || this.state === 'flee') {
      targetLeanX = isHoverer ? 0.16 : 0.12;
    }
    this.leanX += (targetLeanX - this.leanX) * Math.min(1, dtSec * 12);
    this.body.rotation.x = this.leanX;

    if (this.contactShadow) {
      const sc = Math.max(0.72, 1 - Math.max(0, liftY) * 0.55);
      this.contactShadow.scale.set(sc, sc, 1);
    }

    if (this.wings.length === 2) {
      const flap = Math.sin(this.phase * (this.state === 'chase' || this.state === 'attack' ? 1.2 : 0.85)) * 0.48;
      this.wings[0].rotation.z = flap;
      this.wings[1].rotation.z = -flap;
    }
    if (this.auraRing) {
      const pulse = 1 + Math.sin(this.phase * 0.5) * 0.08;
      this.auraRing.scale.set(pulse, pulse, 1);
    }
    if (this.bossOrbs) {
      this.bossOrbs.rotation.y += dtSec * 1.35;
      this.bossOrbs.position.y = Math.sin(this.phase * 0.5) * 0.18;
      for (let i = 0; i < this.bossOrbs.children.length; i++) {
        this.bossOrbs.children[i].rotation.y += dtSec * 2.4;
        this.bossOrbs.children[i].rotation.x += dtSec * 1.6;
      }
    }
  }

  dispose(): void {
    if (this.customModel?.mixer) {
      this.customModel.mixer.stopAllAction();
      this.customModel.mixer.uncacheRoot(this.customModel.root);
    }
    const mat = this.unitPlate.material as THREE.SpriteMaterial;
    mat.map?.dispose();
    mat.dispose();
    if (this.auraRing) {
      this.auraRing.geometry.dispose();
      (this.auraRing.material as THREE.Material).dispose();
    }
    if (this.contactShadow) {
      this.contactShadow.geometry.dispose();
      (this.contactShadow.material as THREE.Material).dispose();
    }
    if (this.bossOrbGeo) this.bossOrbGeo.dispose();
    if (this.bossOrbMat) this.bossOrbMat.dispose();
    for (const m of this.ownMats) m.dispose();
    this.ownMats.length = 0;
    this.savedEmissive.clear();
  }
}
