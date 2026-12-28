import * as THREE from 'three';
import { SKIN_HEX, toWorldX, toWorldZ } from '../core/constants.ts';
import type { InstantiatedModel } from '../core/AssetLoader.ts';
import type { PlayerState } from '../core/types.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

export const HERO_CLASS_COLORS: Record<string, number> = {
  ranger: 0x4ade80,
  knight: 0x60a5fa,
  mage: 0xc084fc,
  builder: 0xfb923c,
  samurai: 0x22d3ee,
  paladin: 0xfde047,
  tamer: 0xf472b6,
  alchemist: 0x4ade80,
  engineer: 0xf59e0b,
  necromancer: 0xa855f7,
  dragoon: 0xf97316,
  valkyrie: 0x38bdf8
};

interface HeroEvoGeos {
  pauldron: THREE.BoxGeometry;
  ring: THREE.RingGeometry;
  halo: THREE.TorusGeometry;
  wing: THREE.BoxGeometry;
  mote: THREE.OctahedronGeometry;
}
let _heroEvoGeos: HeroEvoGeos | null = null;
function getHeroEvoGeos(): HeroEvoGeos {
  if (!_heroEvoGeos) {
    _heroEvoGeos = {
      pauldron: new THREE.BoxGeometry(0.18, 0.14, 0.22),
      ring: new THREE.RingGeometry(0.58, 0.67, 20),
      halo: new THREE.TorusGeometry(0.32, 0.04, 6, 14),
      wing: new THREE.BoxGeometry(0.38, 0.22, 0.06),
      mote: new THREE.OctahedronGeometry(0.095, 0)
    };
  }
  return _heroEvoGeos;
}

/**
 * 64-Bit Low-Poly 3D Hero Character (N64 / Valheim / Tunic aesthetic).
 * Supports custom `.glb` / `.gltf` models (with optional glTF AnimationClips)
 * from `/assets/manifest.json` (`player_<class>` or `player`) with automatic
 * fallback to the built-in articulated low-poly hero.
 */
export class VoxelPlayer {
  public readonly id: number;
  public readonly isLocal: boolean;
  public readonly root = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly models: VoxelModels;

  private customModel: InstantiatedModel | null = null;
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName: string | null = null;

  private head?: THREE.Group;
  private leftArm?: THREE.Group;
  private rightArm?: THREE.Group;
  private leftLeg?: THREE.Mesh;
  private rightLeg?: THREE.Mesh;
  private cape?: THREE.Mesh;
  private headgear = new THREE.Group();
  private armorGroup = new THREE.Group();
  private weaponGroup = new THREE.Group();

  private unitPlate: THREE.Sprite;
  private lastPlateSig = '';
  private footAura?: THREE.Mesh;
  private contactShadow?: THREE.Mesh;
  private readonly heroEvoGroup = new THREE.Group();
  private heroEvoOrbit: THREE.Group | null = null;
  private heroEvoHalo: THREE.Object3D | null = null;
  private heroEvoRingMat: THREE.MeshBasicMaterial | null = null;
  private builtHeroEvoTier = 0;
  private readonly mountGroup = new THREE.Group();
  private mountLegs: THREE.Mesh[] = [];
  private isMounted = false;
  private mountTier = 1;
  private leanX = 0;

  public targetPos = new THREE.Vector3();
  private targetYaw = 0;
  private animPhase = 0;
  private currentAnim = 'idle';
  private skinColor = 'emerald';
  private characterClass = 'ranger';
  private lastWeapon: string | null = null;
  private lastArmor: string | null = null;
  private lastLabel = '';

  constructor(models: VoxelModels, data: PlayerState, isLocal: boolean) {
    this.models = models;
    this.id = data.id;
    this.isLocal = isLocal;
    this.skinColor = data.skinColor || 'emerald';
    this.characterClass = data.characterClass || 'ranger';

    this.root.add(this.mountGroup);
    this.mountGroup.visible = false;
    this._buildMountMesh();

    this.root.add(this.bodyGroup);
    this._buildBody();
    this.root.add(this.heroEvoGroup);

    this.lastLabel = `${data.name} Lv.${data.level}`;
    const hpRatio = data.hp / Math.max(1, data.maxHp);
    this.unitPlate = models.createUnitPlate(
      this.lastLabel,
      isLocal ? '#fde047' : '#e2e8f0',
      isLocal ? '#4ade80' : '#60a5fa',
      hpRatio,
      false
    );
    this.unitPlate.position.set(0, 2.25, 0);
    this.root.add(this.unitPlate);
    this.lastPlateSig = `${this.lastLabel}:${Math.round(hpRatio * 100)}`;

    // Grounded 3/4 Top-Down & Orbit contact shadow disc (works for both .glb and procedural heroes)
    const shadowGeo = new THREE.CircleGeometry(0.46, 16);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x050812,
      transparent: true,
      opacity: 0.42,
      depthWrite: false
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.025;
    this.root.add(this.contactShadow);

    // Subtle glowing foot halo under the local Hero so you always stand out cleanly on terrain!
    if (isLocal) {
      const auraGeo = new THREE.RingGeometry(0.42, 0.56, 24);
      const auraMat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      this.footAura = new THREE.Mesh(auraGeo, auraMat);
      this.footAura.rotation.x = -Math.PI / 2;
      this.footAura.position.y = 0.04;
      this.root.add(this.footAura);
    }

    this.sync(data, true);
  }

  private _buildBody(): void {
    if (this.customModel?.mixer) {
      this.customModel.mixer.stopAllAction();
      this.customModel.mixer.uncacheRoot(this.customModel.mixer.getRoot());
    }
    this.bodyGroup.clear();
    this.customModel = null;
    this.activeAction = null;
    this.activeClipName = null;
    this.head = undefined;
    this.leftArm = undefined;
    this.rightArm = undefined;
    this.leftLeg = undefined;
    this.rightLeg = undefined;
    this.cape = undefined;

    // Check for custom `.glb` / `.gltf` player model first (`player_<class>` or `player`)
    const custom = this.models.assets.instantiateModel([`player_${this.characterClass}`, 'player']);
    if (custom) {
      this.customModel = custom;
      this.bodyGroup.add(custom.root);
      // Attach live equipped weapon & armor sockets directly to the animated `.glb` rightArm & body nodes!
      this.weaponGroup = new THREE.Group();
      this.weaponGroup.position.set(0.04, -0.44, 0.22);
      const glbRightArm = custom.root.getObjectByName('rightArm');
      if (glbRightArm) glbRightArm.add(this.weaponGroup);
      else custom.root.add(this.weaponGroup);

      this.armorGroup = new THREE.Group();
      this.armorGroup.position.set(0, 0.32, 0);
      const glbBody = custom.root.getObjectByName('body');
      if (glbBody) glbBody.add(this.armorGroup);
      else custom.root.add(this.armorGroup);

      this.lastWeapon = null;
      this.lastArmor = null;
      return;
    }

    const m = this.models;
    const baseColor = new THREE.Color(SKIN_HEX[this.skinColor] || '#48c774');
    const darkColor = baseColor.clone().multiplyScalar(0.62);
    const tunicMat = m.mat(baseColor.getHex());
    const capeMat = m.mat(darkColor.getHex());
    const skinMat = m.mat(0xf2c9a0);
    const bootMat = m.mat(0x4a3222);

    // Tapered boots/legs
    this.leftLeg = m.cyl(0.11, 0.1, 0.46, 6, bootMat, -0.15, 0.23, 0);
    this.rightLeg = m.cyl(0.11, 0.1, 0.46, 6, bootMat, 0.15, 0.23, 0);
    this.bodyGroup.add(this.leftLeg, this.rightLeg);

    // Tapered heroic torso + belt
    const torso = m.cyl(0.28, 0.22, 0.62, 7, tunicMat, 0, 0.74, 0);
    const belt = m.cyl(0.24, 0.24, 0.1, 7, m.mat(0x472c18), 0, 0.54, 0);
    const buckle = m.box(0.12, 0.1, 0.08, m.mat(0xf59e0b), 0, 0.54, 0.23, false);
    this.bodyGroup.add(torso, belt, buckle);

    // Flowing low-poly adventurer cape
    this.cape = m.box(0.46, 0.62, 0.07, capeMat, 0, 0.74, -0.24);
    this.cape.rotation.x = 0.16;
    this.bodyGroup.add(this.cape);

    this.armorGroup = new THREE.Group();
    this.armorGroup.position.set(0, 0.74, 0);
    this.bodyGroup.add(this.armorGroup);

    // Articulated arms with shoulder pauldrons
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.36, 0.96, 0);
    this.leftArm.add(m.dodec(0.13, capeMat, 0, 0, 0));
    this.leftArm.add(m.cyl(0.08, 0.07, 0.46, 6, tunicMat, 0, -0.22, 0));

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.36, 0.96, 0);
    this.rightArm.add(m.dodec(0.13, capeMat, 0, 0, 0));
    this.rightArm.add(m.cyl(0.08, 0.07, 0.46, 6, tunicMat, 0, -0.22, 0));

    this.weaponGroup = new THREE.Group();
    this.weaponGroup.position.set(0, -0.42, 0.16);
    this.rightArm.add(this.weaponGroup);
    this.bodyGroup.add(this.leftArm, this.rightArm);

    // Sculpted faceted low-poly head + eyes
    this.head = new THREE.Group();
    this.head.position.set(0, 1.28, 0);
    this.head.add(m.dodec(0.26, skinMat, 0, 0, 0));
    this.head.add(m.box(0.07, 0.07, 0.05, m.mat(0x111827), -0.09, 0.02, 0.23, false));
    this.head.add(m.box(0.07, 0.07, 0.05, m.mat(0x111827), 0.09, 0.02, 0.23, false));

    this.headgear = new THREE.Group();
    this._buildHeadgear();
    this.head.add(this.headgear);
    this.bodyGroup.add(this.head);

    this.lastWeapon = null;
    this.lastArmor = null;
  }

  private _buildMountMesh(): void {
    const m = this.models;
    this.mountGroup.clear();
    this.mountLegs = [];
    const armored = this.mountTier >= 2;
    const coatMat = m.mat(armored ? 0x1e293b : 0x7c4a26);
    const darkMat = m.mat(armored ? 0x0f172a : 0x3a2011);
    const saddleMat = m.mat(armored ? 0x2563eb : 0xb91c1c);
    const packMat = m.mat(0x22d3ee, 0x0e7490);
    const goldMat = m.mat(0xf59e0b, armored ? 0x92400e : 0x000000);

    // Sculpted 64-bit Voxel Expedition Warhorse / Armored Dire Steed (Tier 2: 12 m/s!)
    this.mountGroup.add(m.box(0.68, 0.56, 1.32, coatMat, 0, 0.72, 0));
    if (armored) {
      this.mountGroup.add(m.box(0.74, 0.24, 0.42, goldMat, 0, 0.78, 0.48, false));
    }
    this.mountGroup.add(m.box(0.72, 0.14, 0.54, saddleMat, 0, 1.02, -0.02));
    this.mountGroup.add(m.box(0.18, 0.24, 0.34, packMat, -0.40, 0.84, -0.26, false));
    this.mountGroup.add(m.box(0.18, 0.24, 0.34, packMat, 0.40, 0.84, -0.26, false));
    // Neck, Head, Mane & Golden Bridle
    const neck = m.box(0.32, 0.56, 0.34, coatMat, 0, 1.12, 0.58);
    neck.rotation.x = 0.25;
    this.mountGroup.add(neck);
    this.mountGroup.add(m.box(0.30, 0.26, 0.52, coatMat, 0, 1.34, 0.84));
    this.mountGroup.add(m.box(0.12, 0.52, 0.14, armored ? m.mat(0x38bdf8, 0x0284c7) : darkMat, 0, 1.20, 0.44));
    this.mountGroup.add(m.box(0.32, 0.08, 0.12, goldMat, 0, 1.30, 0.96, false));
    // Tail
    const tail = m.box(0.14, 0.52, 0.14, darkMat, 0, 0.76, -0.72);
    tail.rotation.x = -0.35;
    this.mountGroup.add(tail);

    // 4 Articulated Galloping Legs
    const legOffsets: Array<[number, number]> = [[-0.22, 0.46], [0.22, 0.46], [-0.22, -0.46], [0.22, -0.46]];
    for (const [lx, lz] of legOffsets) {
      const leg = m.box(0.16, 0.54, 0.16, darkMat, lx, 0.27, lz);
      this.mountGroup.add(leg);
      this.mountLegs.push(leg);
    }
  }

  private _buildHeadgear(): void {
    const m = this.models;
    this.headgear.clear();
    if (this.characterClass === 'samurai') {
      // Wide Ronin Kasa hat + golden crescent crest
      this.headgear.add(m.cyl(0.10, 0.50, 0.16, 8, m.mat(0xb45309), 0, 0.24, 0));
      this.headgear.add(m.box(0.22, 0.10, 0.06, m.mat(0xfde047, 0xb45309), 0, 0.26, 0.26, false));
    } else if (this.characterClass === 'paladin') {
      // Radiant Winged Gold-White Paladin Greathelm
      this.headgear.add(m.cyl(0.28, 0.30, 0.34, 8, m.mat(0xf1f5f9), 0, 0.14, 0));
      this.headgear.add(m.box(0.08, 0.26, 0.20, m.mat(0xfde047, 0xb45309), -0.32, 0.26, -0.02, false));
      this.headgear.add(m.box(0.08, 0.26, 0.20, m.mat(0xfde047, 0xb45309), 0.32, 0.26, -0.02, false));
    } else if (this.characterClass === 'tamer') {
      // Fox-Spirit Eared Hood
      this.headgear.add(m.cyl(0.28, 0.30, 0.14, 7, m.mat(0x9d174d), 0, 0.18, 0));
      this.headgear.add(m.cone(0.08, 0.26, 4, m.mat(0xf472b6, 0x9d174d), -0.15, 0.36, 0));
      this.headgear.add(m.cone(0.08, 0.26, 4, m.mat(0xf472b6, 0x9d174d), 0.15, 0.36, 0));
    } else if (this.characterClass === 'alchemist') {
      // Chrono-Alchemist Hood + Neon Cyan/Emerald Goggles
      this.headgear.add(m.cyl(0.26, 0.31, 0.20, 8, m.mat(0x581c87), 0, 0.19, 0));
      this.headgear.add(m.box(0.11, 0.09, 0.06, m.mat(0x4ade80, 0x16a34a), -0.10, 0.14, 0.26, false));
      this.headgear.add(m.box(0.11, 0.09, 0.06, m.mat(0x4ade80, 0x16a34a), 0.10, 0.14, 0.26, false));
    } else if (this.characterClass === 'engineer') {
      this.headgear.add(m.cyl(0.26, 0.32, 0.22, 8, m.mat(0xd97706), 0, 0.19, 0));
      this.headgear.add(m.box(0.11, 0.09, 0.06, m.mat(0x22d3ee, 0x0284c7), -0.10, 0.14, 0.26, false));
      this.headgear.add(m.box(0.11, 0.09, 0.06, m.mat(0x22d3ee, 0x0284c7), 0.10, 0.14, 0.26, false));
    } else if (this.characterClass === 'necromancer') {
      this.headgear.add(m.cyl(0.28, 0.30, 0.18, 7, m.mat(0x1e1033), 0, 0.18, 0));
      this.headgear.add(m.cone(0.07, 0.30, 4, m.mat(0x22d3ee, 0x0284c7), -0.20, 0.36, 0));
      this.headgear.add(m.cone(0.07, 0.30, 4, m.mat(0x22d3ee, 0x0284c7), 0.20, 0.36, 0));
    } else if (this.characterClass === 'dragoon') {
      this.headgear.add(m.cyl(0.28, 0.30, 0.34, 8, m.mat(0x991b1b), 0, 0.14, 0));
      this.headgear.add(m.cone(0.08, 0.32, 5, m.mat(0xfbbf24, 0x92400e), -0.22, 0.38, -0.02));
      this.headgear.add(m.cone(0.08, 0.32, 5, m.mat(0xfbbf24, 0x92400e), 0.22, 0.38, -0.02));
    } else if (this.characterClass === 'valkyrie') {
      this.headgear.add(m.cyl(0.27, 0.30, 0.20, 8, m.mat(0xe0f2fe), 0, 0.18, 0));
      this.headgear.add(m.box(0.08, 0.28, 0.22, m.mat(0x38bdf8, 0x0284c7), -0.32, 0.28, -0.02, false));
      this.headgear.add(m.box(0.08, 0.28, 0.22, m.mat(0x38bdf8, 0x0284c7), 0.32, 0.28, -0.02, false));
    } else if (this.characterClass === 'ranger') {
      // Conical green archer cap + red feather plume
      this.headgear.add(m.cyl(0.32, 0.34, 0.06, 7, m.mat(0x1c4a2b), 0, 0.16, 0));
      const cap = m.cone(0.24, 0.36, 7, m.mat(0x286e3d), 0, 0.34, -0.04);
      cap.rotation.x = -0.25;
      const feather = m.cone(0.05, 0.3, 5, m.mat(0xef4444), 0.2, 0.32, -0.05, false);
      feather.rotation.z = -0.45;
      this.headgear.add(cap, feather);
    } else if (this.characterClass === 'knight') {
      // Cylindrical steel greathelm + red battle crest
      this.headgear.add(m.cyl(0.27, 0.29, 0.34, 8, m.mat(0x94a3b8), 0, 0.14, 0));
      this.headgear.add(m.box(0.24, 0.06, 0.08, m.mat(0x0f172a), 0, 0.08, 0.26, false));
      this.headgear.add(m.cone(0.08, 0.34, 6, m.mat(0xdc2626), 0, 0.42, -0.04, false));
    } else if (this.characterClass === 'mage') {
      // Classic 64-bit pointed wizard hat with golden star band!
      this.headgear.add(m.cyl(0.42, 0.44, 0.06, 9, m.mat(0x4c2c8c), 0, 0.16, 0));
      this.headgear.add(m.cyl(0.25, 0.26, 0.06, 8, m.mat(0xf59e0b), 0, 0.21, 0, false));
      const tip = m.cone(0.24, 0.56, 8, m.mat(0x6d44bd), 0, 0.48, -0.05);
      tip.rotation.x = -0.22;
      this.headgear.add(tip);
    } else {
      // Engineer dome helm with glowing cyan goggles
      this.headgear.add(m.cyl(0.24, 0.31, 0.2, 8, m.mat(0xf0b429), 0, 0.19, 0));
      this.headgear.add(m.cyl(0.08, 0.08, 0.08, 6, m.mat(0x38bdf8, 0x0284c7), -0.1, 0.14, 0.25, false));
      this.headgear.add(m.cyl(0.08, 0.08, 0.08, 6, m.mat(0x38bdf8, 0x0284c7), 0.1, 0.14, 0.25, false));
      this.headgear.children[1].rotation.x = Math.PI / 2;
      this.headgear.children[2].rotation.x = Math.PI / 2;
    }
  }

  private _syncEquipment(weapon: string | null | undefined, armor: string | null | undefined): void {
    const m = this.models;
    const w = weapon || null;
    if (w !== this.lastWeapon) {
      this.lastWeapon = w;
      this.weaponGroup.clear();
      // For animated .glb heroes, display high-tier forged weapons live over their hand socket!
      const showOnGlb = !this.customModel || (w === 'mythril_sword' || w === 'dragon_blade' || w === 'iron_sword' || w === 'bow');
      if (w === 'bow' && showOnGlb) {
        // Curved low-poly wooden bow arc + bowstring + arrow!
        const arc = m.mesh(new THREE.TorusGeometry(0.36, 0.04, 5, 10, Math.PI), m.mat(0x8a5832), 0, 0, 0.12);
        arc.rotation.y = Math.PI / 2;
        const string = m.cyl(0.012, 0.012, 0.7, 4, m.mat(0xfef3c7), 0, 0, 0.12, false);
        const arrow = m.cyl(0.02, 0.02, 0.56, 4, m.mat(0xe2e8f0), 0, 0, 0.3, false);
        arrow.rotation.x = Math.PI / 2;
        this.weaponGroup.add(arc, string, arrow);
      } else if (w === 'mythril_sword' && showOnGlb) {
        // Forged 128-Bit Mythril Greatsword: glowing cyan-azure blade + silver wing guard + amethyst pommel
        const hilt = m.cyl(0.04, 0.04, 0.26, 6, m.mat(0x1e293b), 0, 0, 0);
        hilt.rotation.x = Math.PI / 2;
        const pommel = m.octa(0.075, m.mat(0xc084fc, 0x7e22ce), 0, 0, -0.14, false);
        const guard = m.box(0.36, 0.075, 0.09, m.mat(0x7dd3fc, 0x0369a1), 0, 0, 0.14, false);
        const blade = m.box(0.13, 0.055, 0.70, m.mat(0x38bdf8, 0x0284c7), 0, 0, 0.51);
        const core = m.box(0.05, 0.068, 0.54, m.mat(0xe0f2fe, 0x38bdf8), 0, 0, 0.49, false);
        const tip = m.cone(0.09, 0.26, 4, m.mat(0x7dd3fc, 0x0284c7), 0, 0, 0.98);
        tip.rotation.x = Math.PI / 2;
        this.weaponGroup.add(hilt, pommel, guard, blade, core, tip);
      } else if (w && showOnGlb) {
        const isDragon = w === 'dragon_blade';
        const bladeColor =
          isDragon ? 0xf97316 :
          w === 'iron_sword' ? 0xe2e8f0 :
          w === 'stone_sword' ? 0x94a3b8 : 0xa66d3f;
        const emissive = isDragon ? 0xb91c1c : 0x000000;
        const hilt = m.cyl(0.04, 0.04, 0.26, 6, m.mat(isDragon ? 0x3b0712 : 0x5c3a1f), 0, 0, 0);
        hilt.rotation.x = Math.PI / 2;
        const guard = m.box(isDragon ? 0.38 : 0.32, 0.07, 0.08, m.mat(0xf59e0b, isDragon ? 0x92400e : 0x000000), 0, 0, 0.14, false);
        const blade = m.box(isDragon ? 0.14 : 0.12, 0.05, isDragon ? 0.72 : 0.64, m.mat(bladeColor, emissive), 0, 0, isDragon ? 0.52 : 0.48);
        const tip = m.cone(isDragon ? 0.095 : 0.08, 0.25, 4, m.mat(bladeColor, emissive), 0, 0, isDragon ? 1.0 : 0.92);
        tip.rotation.x = Math.PI / 2;
        this.weaponGroup.add(hilt, guard, blade, tip);
        if (isDragon) {
          this.weaponGroup.add(m.octa(0.08, m.mat(0xfef08a, 0xea580c), 0, 0, -0.14, false));
        }
      }
    }

    const a = armor || null;
    if (a !== this.lastArmor) {
      this.lastArmor = a;
      this.armorGroup.clear();
      if (a === 'obsidian_armor') {
        // Volcanic 128-Bit Obsidian Plate + glowing ruby chest core + armored shoulder pauldrons
        this.armorGroup.add(m.cyl(0.34, 0.28, 0.54, 7, m.mat(0x1e1b2e, 0x2e1065), 0, 0.02, 0));
        this.armorGroup.add(m.box(0.46, 0.10, 0.32, m.mat(0x312e81, 0x1e1b4b), 0, 0.24, 0, false));
        this.armorGroup.add(m.octa(0.13, m.mat(0xf43f5e, 0xbe123c), 0, 0.10, 0.30, false));
        this.armorGroup.add(m.dodec(0.15, m.mat(0x27203d, 0x4c1d95), -0.36, 0.24, 0));
        this.armorGroup.add(m.dodec(0.15, m.mat(0x27203d, 0x4c1d95), 0.36, 0.24, 0));
      } else if (a === 'iron_armor') {
        this.armorGroup.add(m.cyl(0.32, 0.26, 0.5, 7, m.mat(0x94a3b8), 0, 0.02, 0));
        this.armorGroup.add(m.octa(0.11, m.mat(0x38bdf8, 0x0284c7), 0, 0.1, 0.28, false));
        this.armorGroup.add(m.box(0.16, 0.10, 0.22, m.mat(0xcbd5e1), -0.35, 0.24, 0, false));
        this.armorGroup.add(m.box(0.16, 0.10, 0.22, m.mat(0xcbd5e1), 0.35, 0.24, 0, false));
      } else if (a === 'leather_armor') {
        this.armorGroup.add(m.cyl(0.31, 0.25, 0.48, 7, m.mat(0x8a5224), 0, 0.02, 0));
      }
    }
  }

  sync(data: PlayerState, snap = false): void {
    const wx = toWorldX(data.x);
    const wz = toWorldZ(data.y);
    if (!snap) {
      const dx = wx - this.targetPos.x;
      const dz = wz - this.targetPos.z;
      if (Math.hypot(dx, dz) > 0.015) this.targetYaw = Math.atan2(dx, dz);
    }
    this.targetPos.set(wx, 0, wz);
    if (snap) this.root.position.copy(this.targetPos);

    if (data.skinColor !== this.skinColor || data.characterClass !== this.characterClass) {
      this.skinColor = data.skinColor || 'emerald';
      this.characterClass = data.characterClass || 'ranger';
      this._buildBody();
      this.builtHeroEvoTier = -1;
    }

    this._syncHeroEvolution(data.level || 1);
    this._syncEquipment(data.equipment?.weapon, data.equipment?.armor);

    const nextLabel = `${data.name} Lv.${data.level}`;
    const ratio = Math.max(0, Math.min(1, data.hp / Math.max(1, data.maxHp)));
    const plateSig = `${nextLabel}:${Math.round(ratio * 100)}`;
    if (plateSig !== this.lastPlateSig) {
      this.lastLabel = nextLabel;
      this.lastPlateSig = plateSig;
      this.models.updateUnitPlate(
        this.unitPlate,
        nextLabel,
        this.isLocal ? '#fde047' : '#e2e8f0',
        this.isLocal ? '#4ade80' : '#60a5fa',
        ratio
      );
    }

    this.currentAnim = data.anim || 'idle';
    const nextTier = data.mountTier || 1;
    if (nextTier !== this.mountTier) {
      this.mountTier = nextTier;
      this._buildMountMesh();
    }
    this.isMounted = Boolean(data.mounted && data.alive);
    this.mountGroup.visible = this.isMounted;
    this.unitPlate.position.y = this.isMounted ? 2.95 : 2.25;
  }

  /**
   * Hero Level Visual Evolution (Lv.5 Veteran Prestige Ring + Pauldrons; Lv.10+ Mythic Champion Halo, Wings & Orbiting Motes!).
   * Lazy-allocates shared geometries only when hero reaches Lv.5+ -> zero cold-start overhead!
   */
  private _syncHeroEvolution(level: number): void {
    const tier = level >= 10 ? 2 : level >= 5 ? 1 : 0;
    if (tier === this.builtHeroEvoTier) return;
    this.builtHeroEvoTier = tier;
    this.heroEvoGroup.clear();
    this.heroEvoOrbit = null;
    this.heroEvoHalo = null;
    if (this.heroEvoRingMat) {
      this.heroEvoRingMat.dispose();
      this.heroEvoRingMat = null;
    }
    if (tier === 0) return;

    const G = getHeroEvoGeos();
    const accent = HERO_CLASS_COLORS[this.characterClass] ?? 0xfde047;
    const goldMat = this.models.mat(0xfbbf24, 0x92400e);
    const glowMat = this.models.mat(accent, accent);

    // Lv.5+ Veteran: Ground Class Prestige Ring + Gilded Shoulder Pauldrons
    this.heroEvoRingMat = new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: tier >= 2 ? 0.65 : 0.42,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const ring = new THREE.Mesh(G.ring, this.heroEvoRingMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.045;
    this.heroEvoGroup.add(ring);

    const lPauldron = new THREE.Mesh(G.pauldron, goldMat);
    lPauldron.position.set(-0.37, 1.04, 0);
    const rPauldron = new THREE.Mesh(G.pauldron, goldMat);
    rPauldron.position.set(0.37, 1.04, 0);
    this.heroEvoGroup.add(lPauldron, rPauldron);

    // Lv.10+ Mythic Champion: Floating Halo Crown + Glowing Back Wing Crests + 2 Orbiting Motes!
    if (tier >= 2) {
      const halo = new THREE.Mesh(G.halo, goldMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 2.02, 0);
      this.heroEvoGroup.add(halo);
      this.heroEvoHalo = halo;

      const lWing = new THREE.Mesh(G.wing, glowMat);
      lWing.position.set(-0.34, 1.12, -0.28);
      lWing.rotation.set(0, -0.35, 0.32);
      const rWing = new THREE.Mesh(G.wing, glowMat);
      rWing.position.set(0.34, 1.12, -0.28);
      rWing.rotation.set(0, 0.35, -0.32);
      this.heroEvoGroup.add(lWing, rWing);

      const orbGrp = new THREE.Group();
      orbGrp.position.set(0, 1.38, 0);
      const m1 = new THREE.Mesh(G.mote, glowMat);
      m1.position.set(0.62, 0, 0);
      const m2 = new THREE.Mesh(G.mote, goldMat);
      m2.position.set(-0.62, 0, 0);
      orbGrp.add(m1, m2);
      this.heroEvoGroup.add(orbGrp);
      this.heroEvoOrbit = orbGrp;
    }
  }

  private _playCustomClip(animState: string): boolean {
    if (!this.customModel?.mixer || this.customModel.clips.size === 0) return false;
    const mapped = this.customModel.animMap[animState]?.toLowerCase();
    const fallbackAliases: Record<string, string[]> = {
      idle: ['idle', 'stand', 'breathing'],
      walk: ['walk', 'walking', 'move'],
      run: ['run', 'running', 'sprint', 'walk'],
      attack: ['attack', 'slash', 'swing', 'hit'],
      gather: ['gather', 'chop', 'mine', 'attack'],
      build: ['build', 'gather', 'attack'],
      hurt: ['hurt', 'hit', 'damage'],
      death: ['death', 'die', 'dead']
    };
    const candidates = [mapped, animState.toLowerCase(), ...(fallbackAliases[animState] || [])].filter(
      (v): v is string => Boolean(v)
    );

    let chosen: THREE.AnimationClip | undefined;
    for (const c of candidates) {
      const exact = this.customModel.clips.get(c);
      if (exact) {
        chosen = exact;
        break;
      }
      for (const [clipKey, clip] of this.customModel.clips.entries()) {
        if (clipKey.includes(c)) {
          chosen = clip;
          break;
        }
      }
      if (chosen) break;
    }

    if (!chosen) return false;
    if (this.activeClipName === chosen.name) return true;

    const nextAction = this.customModel.mixer.clipAction(chosen);
    nextAction.reset();
    if (animState === 'death') {
      nextAction.setLoop(THREE.LoopOnce, 1);
      nextAction.clampWhenFinished = true;
    } else {
      nextAction.setLoop(THREE.LoopRepeat, Infinity);
    }
    nextAction.fadeIn(0.12).play();
    if (this.activeAction && this.activeAction !== nextAction) {
      this.activeAction.fadeOut(0.12);
    }
    this.activeAction = nextAction;
    this.activeClipName = chosen.name;
    return true;
  }

  update(dtSec: number): void {
    this.root.position.lerp(this.targetPos, Math.min(1, dtSec * 14));
    const diff = Math.atan2(Math.sin(this.targetYaw - this.bodyGroup.rotation.y), Math.cos(this.targetYaw - this.bodyGroup.rotation.y));
    this.bodyGroup.rotation.y += diff * Math.min(1, dtSec * 12);
    this.mountGroup.rotation.y = this.bodyGroup.rotation.y;

    const speed = this.isMounted ? (this.currentAnim === 'run' ? 18 : 5) : this.currentAnim === 'run' ? 14 : this.currentAnim === 'walk' ? 9 : 4;
    this.animPhase += dtSec * speed;

    if (this.footAura) {
      const pulse = (this.isMounted ? 1.35 : 1) + Math.sin(this.animPhase * 0.6) * 0.08;
      this.footAura.scale.set(pulse, pulse, 1);
    }
    if (this.builtHeroEvoTier > 0) {
      this.heroEvoGroup.rotation.y = this.bodyGroup.rotation.y;
      this.heroEvoGroup.position.y = this.isMounted ? 0.66 + this.mountGroup.position.y : 0;
      if (this.heroEvoOrbit) {
        this.heroEvoOrbit.rotation.y += dtSec * 2.2;
      }
      if (this.heroEvoHalo) {
        this.heroEvoHalo.position.y = 2.02 + Math.sin(this.animPhase * 0.6) * 0.06;
        this.heroEvoHalo.rotation.z += dtSec * 1.4;
      }
    }

    const mountSeatY = this.isMounted ? 0.66 : 0;
    let bobHeight = 0;
    if (this.isMounted) {
      const galloping = this.currentAnim === 'run' || this.currentAnim === 'walk';
      const bob = galloping ? Math.abs(Math.sin(this.animPhase)) * 0.14 : Math.sin(this.animPhase * 0.6) * 0.025;
      bobHeight = Math.max(0, bob);
      this.mountGroup.position.y = bob;
      if (this.mountLegs.length === 4) {
        const amp = galloping ? 0.72 : 0;
        this.mountLegs[0].rotation.x = Math.sin(this.animPhase) * amp;
        this.mountLegs[1].rotation.x = Math.sin(this.animPhase + 0.6) * amp;
        this.mountLegs[2].rotation.x = -Math.sin(this.animPhase) * amp;
        this.mountLegs[3].rotation.x = -Math.sin(this.animPhase + 0.6) * amp;
      }
    }

    if (this.contactShadow) {
      const shrink = Math.max(0.75, 1 - bobHeight * 0.7);
      if (this.isMounted) {
        this.contactShadow.scale.set(1.25 * shrink, 1.72 * shrink, 1);
        this.contactShadow.rotation.z = -this.bodyGroup.rotation.y;
      } else {
        this.contactShadow.scale.set(shrink, shrink, 1);
        this.contactShadow.rotation.z = 0;
      }
    }

    const bankTarget = this.currentAnim === 'run' || this.currentAnim === 'walk'
      ? Math.max(-0.18, Math.min(0.18, -diff * 0.45))
      : 0;
    this.bodyGroup.rotation.z += (bankTarget - this.bodyGroup.rotation.z) * Math.min(1, dtSec * 10);

    let targetLeanX = 0;
    if (this.currentAnim === 'run' && !this.isMounted) targetLeanX = 0.16;
    else if (this.currentAnim === 'walk' && !this.isMounted) targetLeanX = 0.06;
    else if (this.currentAnim === 'attack' || this.currentAnim === 'gather' || this.currentAnim === 'build') {
      targetLeanX = 0.14 * Math.max(0, Math.sin(this.animPhase * 2.2));
    } else if (this.currentAnim === 'hurt') {
      targetLeanX = -0.25;
    }
    this.leanX += (targetLeanX - this.leanX) * Math.min(1, dtSec * 14);
    this.bodyGroup.rotation.x = this.leanX;
    this.bodyGroup.position.y = mountSeatY;

    // Custom `.glb` model path: drive glTF AnimationMixer + smooth banking
    if (this.customModel) {
      if (this.customModel.mixer) {
        this._playCustomClip(this.isMounted ? 'idle' : this.currentAnim);
        this.customModel.mixer.update(dtSec);
        if (this.isMounted) this.bodyGroup.position.y = mountSeatY + this.mountGroup.position.y;
        return;
      }
      if (this.currentAnim === 'death') {
        this.bodyGroup.rotation.x = -Math.PI / 2;
        this.bodyGroup.position.y = 0.22;
      } else if (this.currentAnim === 'walk' || this.currentAnim === 'run') {
        this.bodyGroup.position.y = mountSeatY + Math.abs(Math.sin(this.animPhase)) * 0.1;
      } else {
        this.bodyGroup.position.y = mountSeatY + Math.sin(this.animPhase * 0.7) * 0.03;
      }
      return;
    }

    if (!this.leftLeg || !this.rightLeg || !this.leftArm || !this.rightArm || !this.cape) return;

    this.leftLeg.rotation.x = 0;
    this.rightLeg.rotation.x = 0;
    this.leftArm.rotation.x = 0;
    this.rightArm.rotation.x = 0;
    this.cape.rotation.x = 0.16;
    if (this.head) this.head.rotation.x = 0;

    if (this.currentAnim === 'death') {
      this.bodyGroup.rotation.x = -Math.PI / 2;
      this.bodyGroup.position.y = 0.22;
      return;
    }

    if (this.isMounted) {
      this.bodyGroup.position.y = mountSeatY + this.mountGroup.position.y;
      this.leftLeg.rotation.x = -0.45;
      this.rightLeg.rotation.x = -0.45;
      this.leftArm.rotation.x = -0.55;
      this.rightArm.rotation.x = -0.55;
      this.cape.rotation.x = this.currentAnim === 'run' ? 0.62 + Math.sin(this.animPhase) * 0.16 : 0.22;
      return;
    }

    if (this.currentAnim === 'walk' || this.currentAnim === 'run') {
      const amp = this.currentAnim === 'run' ? 0.78 : 0.52;
      this.leftLeg.rotation.x = Math.sin(this.animPhase) * amp;
      this.rightLeg.rotation.x = -Math.sin(this.animPhase) * amp;
      this.leftArm.rotation.x = -Math.sin(this.animPhase) * amp * 0.8;
      this.rightArm.rotation.x = Math.sin(this.animPhase) * amp * 0.8;
      const stepBob = Math.abs(Math.sin(this.animPhase)) * 0.09;
      this.bodyGroup.position.y = stepBob;
      this.cape.rotation.x = (this.currentAnim === 'run' ? 0.48 : 0.34) + Math.sin(this.animPhase) * 0.14;
      if (this.contactShadow) {
        const s = 1 - stepBob * 0.8;
        this.contactShadow.scale.set(s, s, 1);
      }
    } else if (this.currentAnim === 'attack' || this.currentAnim === 'gather' || this.currentAnim === 'build') {
      const swing = Math.sin(this.animPhase * 2.2);
      this.rightArm.rotation.x = -1.25 + swing * 0.98;
      this.leftArm.rotation.x = 0.35 - swing * 0.32;
      this.cape.rotation.x = 0.28 + Math.abs(swing) * 0.18;
    } else if (this.currentAnim === 'hurt') {
      this.bodyGroup.position.y = 0.08;
    } else {
      const breath = Math.sin(this.animPhase * 0.7);
      this.bodyGroup.position.y = breath * 0.03;
      this.leftArm.rotation.x = breath * 0.05;
      this.rightArm.rotation.x = -breath * 0.05;
      if (this.head) this.head.rotation.x = breath * 0.04;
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
    if (this.footAura) {
      this.footAura.geometry.dispose();
      (this.footAura.material as THREE.Material).dispose();
    }
    if (this.contactShadow) {
      this.contactShadow.geometry.dispose();
      (this.contactShadow.material as THREE.Material).dispose();
    }
    if (this.heroEvoRingMat) {
      this.heroEvoRingMat.dispose();
      this.heroEvoRingMat = null;
    }
  }
}
