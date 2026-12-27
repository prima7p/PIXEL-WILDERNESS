import * as THREE from 'three';
import { SKIN_HEX, toWorldX, toWorldZ } from '../core/constants.ts';
import type { InstantiatedModel } from '../core/AssetLoader.ts';
import type { PlayerState } from '../core/types.ts';
import type { VoxelModels } from '../world/VoxelModels.ts';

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
  private readonly mountGroup = new THREE.Group();
  private mountLegs: THREE.Mesh[] = [];
  private isMounted = false;
  private mountTier = 1;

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
    if (this.characterClass === 'ranger') {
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
    if (this.customModel) return;
    const m = this.models;
    const w = weapon || null;
    if (w !== this.lastWeapon) {
      this.lastWeapon = w;
      this.weaponGroup.clear();
      if (w === 'bow') {
        // Curved low-poly wooden bow arc + bowstring + arrow!
        const arc = m.mesh(new THREE.TorusGeometry(0.36, 0.04, 5, 10, Math.PI), m.mat(0x8a5832), 0, 0, 0.12);
        arc.rotation.y = Math.PI / 2;
        const string = m.cyl(0.012, 0.012, 0.7, 4, m.mat(0xfef3c7), 0, 0, 0.12, false);
        const arrow = m.cyl(0.02, 0.02, 0.56, 4, m.mat(0xe2e8f0), 0, 0, 0.3, false);
        arrow.rotation.x = Math.PI / 2;
        this.weaponGroup.add(arc, string, arrow);
      } else if (w) {
        const bladeColor =
          w === 'dragon_blade' ? 0xf97316 :
          w === 'iron_sword' ? 0xe2e8f0 :
          w === 'stone_sword' ? 0x94a3b8 : 0xa66d3f;
        const emissive = w === 'dragon_blade' ? 0xb91c1c : 0x000000;
        const hilt = m.cyl(0.04, 0.04, 0.26, 6, m.mat(0x5c3a1f), 0, 0, 0);
        hilt.rotation.x = Math.PI / 2;
        const guard = m.box(0.32, 0.07, 0.08, m.mat(0xf59e0b), 0, 0, 0.14, false);
        const blade = m.box(0.12, 0.05, 0.64, m.mat(bladeColor, emissive), 0, 0, 0.48);
        const tip = m.cone(0.08, 0.24, 4, m.mat(bladeColor, emissive), 0, 0, 0.92);
        tip.rotation.x = Math.PI / 2;
        this.weaponGroup.add(hilt, guard, blade, tip);
      }
    }

    const a = armor || null;
    if (a !== this.lastArmor) {
      this.lastArmor = a;
      this.armorGroup.clear();
      if (a === 'iron_armor') {
        this.armorGroup.add(m.cyl(0.32, 0.26, 0.5, 7, m.mat(0x94a3b8), 0, 0.02, 0));
        this.armorGroup.add(m.octa(0.11, m.mat(0x38bdf8, 0x0284c7), 0, 0.1, 0.28, false));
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
    }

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

    const mountSeatY = this.isMounted ? 0.66 : 0;
    if (this.isMounted) {
      const galloping = this.currentAnim === 'run' || this.currentAnim === 'walk';
      const bob = galloping ? Math.abs(Math.sin(this.animPhase)) * 0.14 : Math.sin(this.animPhase * 0.6) * 0.025;
      this.mountGroup.position.y = bob;
      if (this.mountLegs.length === 4) {
        const amp = galloping ? 0.72 : 0;
        this.mountLegs[0].rotation.x = Math.sin(this.animPhase) * amp;
        this.mountLegs[1].rotation.x = Math.sin(this.animPhase + 0.6) * amp;
        this.mountLegs[2].rotation.x = -Math.sin(this.animPhase) * amp;
        this.mountLegs[3].rotation.x = -Math.sin(this.animPhase + 0.6) * amp;
      }
    }

    this.bodyGroup.rotation.x = 0;
    this.bodyGroup.position.y = mountSeatY;

    // Custom `.glb` model path: drive glTF AnimationMixer + subtle turn banking
    if (this.customModel) {
      const bankTarget = this.currentAnim === 'run' || this.currentAnim === 'walk'
        ? Math.max(-0.18, Math.min(0.18, -diff * 0.45))
        : 0;
      this.bodyGroup.rotation.z += (bankTarget - this.bodyGroup.rotation.z) * Math.min(1, dtSec * 10);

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
        this.bodyGroup.rotation.x = this.currentAnim === 'run' ? 0.14 : 0.05;
      } else if (this.currentAnim === 'hurt') {
        this.bodyGroup.rotation.x = -0.22;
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
      this.bodyGroup.position.y = Math.abs(Math.sin(this.animPhase)) * 0.08;
      this.cape.rotation.x = 0.38 + Math.sin(this.animPhase) * 0.14;
      if (this.currentAnim === 'run') this.bodyGroup.rotation.x = 0.14;
    } else if (this.currentAnim === 'attack' || this.currentAnim === 'gather' || this.currentAnim === 'build') {
      this.rightArm.rotation.x = -1.25 + Math.sin(this.animPhase * 2.2) * 0.92;
    } else if (this.currentAnim === 'hurt') {
      this.bodyGroup.rotation.x = -0.25;
      this.bodyGroup.position.y = 0.08;
    } else {
      this.bodyGroup.position.y = Math.sin(this.animPhase * 0.7) * 0.03;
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
  }
}
