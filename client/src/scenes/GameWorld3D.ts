import * as THREE from 'three';
import { SERVER_TILE_PX, toServerX, toServerY, toWorldX, toWorldZ } from '../core/constants.ts';
import { GameRenderer } from '../core/Renderer.ts';
import { TextureFactory } from '../core/TextureFactory.ts';
import { TopDownCamera } from '../camera/TopDownCamera.ts';
import { ChunkManager } from '../chunks/ChunkManager.ts';
import { LightingController } from '../world/LightingController.ts';
import { VoxelModels } from '../world/VoxelModels.ts';
import { VoxelPlayer } from '../player/VoxelPlayer.ts';
import { VoxelMonster } from '../monsters/VoxelMonster.ts';
import { VoxelBuilding } from '../buildings/VoxelBuilding.ts';
import { BuildPreview3D } from '../systems/BuildPreview3D.ts';
import { VFXManager } from '../systems/VFXManager.ts';
import type { AudioEngine } from '../systems/AudioEngine.ts';
import type { NetworkClient } from '../network/NetworkClient.ts';
import type {
  BuildingState,
  ChunkData,
  LootDropState,
  MonsterState,
  PlayerState,
  ResourceNodeState,
  WorldInitPayload,
  WorldSnapshotPayload
} from '../core/types.ts';

interface ResourceEntry {
  uid: string;
  data: ResourceNodeState;
  group: THREE.Group;
  hpBg: THREE.Mesh;
  hpFill: THREE.Mesh;
}

/**
 * Main Three.js 3D Voxel Open-World Gameplay Scene.
 * Runs the 60 FPS WebGL loop, camera-relative WASD controls, mouse raycast
 * combat/gathering/building, hover tooltips, and real-time multiplayer sync.
 */
export class GameWorld3D {
  public readonly renderer: GameRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: TopDownCamera;
  public readonly textures: TextureFactory;
  public readonly models: VoxelModels;
  public readonly chunks: ChunkManager;
  public readonly lighting: LightingController;
  public readonly buildPreview: BuildPreview3D;
  public readonly vfx: VFXManager;

  public active = false;
  public selfPlayerId: number | null = null;
  public readonly players = new Map<number, VoxelPlayer>();
  public readonly monsters = new Map<string, VoxelMonster>();
  public readonly buildings = new Map<string, VoxelBuilding>();
  public readonly resources = new Map<string, ResourceEntry>();
  public readonly lootDrops = new Map<string, THREE.Mesh>();

  private readonly previewDiorama = new THREE.Group();
  private readonly hoverRangeRing: THREE.Mesh;
  private readonly hoverTooltipEl: HTMLElement;

  private readonly network: NetworkClient;
  private readonly audio: AudioEngine;
  private readonly isBlocked: () => boolean;
  private readonly onInspectBuilding: (b: BuildingState) => void;
  private readonly onBuildChanged: (name: string | null) => void;
  private readonly onToast: (msg: string, type?: string) => void;

  private readonly keysDown = new Set<string>();
  private mouseClientX = 0;
  private mouseClientY = 0;
  private leftMouseHeld = false;
  private lastInputSig = '';
  private lastInputAt = 0;
  private lastHoldAt = 0;
  private lastDustAt = 0;
  private currentBiome = 'green_forest';
  private lastFrameMs = performance.now();
  private dioramaAngle = 0;

  constructor(opts: {
    container: HTMLElement;
    dmgOverlay: HTMLElement;
    hoverTooltipEl: HTMLElement;
    network: NetworkClient;
    audio: AudioEngine;
    isBlocked: () => boolean;
    onInspectBuilding: (b: BuildingState) => void;
    onBuildChanged: (name: string | null) => void;
    onToast: (msg: string, type?: string) => void;
  }) {
    this.network = opts.network;
    this.audio = opts.audio;
    this.isBlocked = opts.isBlocked;
    this.onInspectBuilding = opts.onInspectBuilding;
    this.onBuildChanged = opts.onBuildChanged;
    this.onToast = opts.onToast;
    this.hoverTooltipEl = opts.hoverTooltipEl;

    this.renderer = new GameRenderer(opts.container);
    this.scene = new THREE.Scene();
    this.textures = new TextureFactory();
    this.models = new VoxelModels(this.textures);
    this.camera = new TopDownCamera(opts.container.clientWidth || 1280, opts.container.clientHeight || 720);
    this.chunks = new ChunkManager(this.scene, this.textures);
    this.lighting = new LightingController(this.scene);
    this.buildPreview = new BuildPreview3D(this.scene, this.models);
    this.vfx = new VFXManager(this.scene, this.camera, this.renderer.renderer.domElement, opts.dmgOverlay);

    // Hovered Tower Range Ring
    this.hoverRangeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.93, 1.0, 40),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45, side: THREE.DoubleSide })
    );
    this.hoverRangeRing.rotation.x = -Math.PI / 2;
    this.hoverRangeRing.position.y = 0.05;
    this.hoverRangeRing.visible = false;
    this.scene.add(this.hoverRangeRing);

    this._buildMenuDiorama();
    this._bindInputs();
    this._bindNetworkEvents();

    window.addEventListener('resize', () => {
      const { width, height } = this.renderer.resize();
      this.camera.resize(width, height);
    });

    this._loop();
  }

  /**
   * Charming live 3D voxel Green Forest island rotating softly behind the Main Menu!
   */
  private _buildMenuDiorama(): void {
    const grass = this.textures.getVoxelMaterial('tile_0');
    const water = this.textures.getVoxelMaterial('tile_2');
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dist = Math.hypot(x, z);
        const isW = dist > 4.6;
        const b = this.models.box(1, 1, 1, isW ? water : grass, x, isW ? -0.68 : -0.5, z, false);
        this.previewDiorama.add(b);
      }
    }
    for (const [tx, tz] of [[-2.5, -2.5], [2.8, -1.8], [-3.0, 2.0]]) {
      const tree = this.models.createResourceMesh('tree');
      tree.position.set(tx, 0, tz);
      this.previewDiorama.add(tree);
    }
    const rock = this.models.createResourceMesh('iron_vein');
    rock.position.set(2.2, 0, 2.2);
    this.previewDiorama.add(rock);

    const tower = this.models.createBuildingMesh('archer_tower').root;
    tower.position.set(0.5, 0, -1.5);
    this.previewDiorama.add(tower);

    const camp = this.models.createBuildingMesh('campfire').root;
    camp.position.set(-0.8, 0, 0.8);
    this.previewDiorama.add(camp);

    this.scene.add(this.previewDiorama);
    this.camera.snapTo(0, 0);
  }

  private _isTyping(): boolean {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private _selfWorldPos(): { x: number; z: number } {
    const self = this.selfPlayerId != null ? this.players.get(this.selfPlayerId) : null;
    if (self) return { x: self.root.position.x, z: self.root.position.z };
    return { x: 80, z: 80 };
  }

  private _bindInputs(): void {
    const dom = this.renderer.renderer.domElement;

    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      this.keysDown.add(k);

      if (!this.active || this._isTyping()) return;
      if (k === 'r' && this.buildPreview.activeType) {
        this.buildPreview.rotate();
        this.audio.playSfx('ui_click');
      } else if (k === 'e' && !this.isBlocked()) {
        this._interactNearby();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.key.toLowerCase());
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('mousemove', (e) => {
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
    });

    dom.addEventListener('mousedown', (e) => {
      if (!this.active || this.isBlocked()) return;
      this.audio.unlock();

      if (e.button === 2) {
        if (this.buildPreview.activeType) {
          this.buildPreview.cancel();
          this.onBuildChanged(null);
        }
        return;
      }
      if (e.button !== 0) return;

      this.leftMouseHeld = true;
      this._handlePrimaryClick(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', () => {
      this.leftMouseHeld = false;
    });

    dom.addEventListener('wheel', (e) => {
      if (!this.active || this.isBlocked()) return;
      e.preventDefault();
      this.camera.adjustZoom(e.deltaY);
    }, { passive: false });
  }

  private _handlePrimaryClick(clientX: number, clientY: number): void {
    const hit = this.camera.screenToGround(clientX, clientY, this.renderer.renderer.domElement);
    if (!hit) return;

    // 1. Build Mode placement
    if (this.buildPreview.activeType) {
      const self = this._selfWorldPos();
      this.buildPreview.update(hit.x, hit.z, self.x, self.z);
      this.network.send('building:place', {
        type: this.buildPreview.activeType,
        gridX: this.buildPreview.gridX,
        gridY: this.buildPreview.gridZ,
        rotation: this.buildPreview.rotation
      }).then((res) => {
        if (res.ok) {
          this.audio.playSfx('build');
          this.onToast(res.message, 'success');
        } else {
          this.onToast(res.error || 'Cannot build here.', 'error');
        }
      });
      return;
    }

    // 2. Monster attack
    const mon = this._findMonsterNear(hit.x, hit.z, 1.35);
    if (mon) {
      this.network.send('player:attack', {
        targetX: toServerX(hit.x),
        targetY: toServerY(hit.z),
        monsterUid: mon.uid
      });
      return;
    }

    // 3. Building inspect / farm harvest
    const bld = this._findBuildingNear(hit.x, hit.z, 0.85);
    if (bld) {
      if (bld.data.type === 'farm_plot' && bld.data.state?.ready) {
        this.network.send('farm:harvest', { uid: bld.uid }).then((res) => {
          if (res.ok) {
            this.audio.playSfx('loot');
            this.onToast(res.message, 'success');
          }
        });
      } else {
        this.onInspectBuilding(bld.data);
      }
      return;
    }

    // 4. Resource node gathering
    const resNode = this._findResourceNear(hit.x, hit.z, 1.05);
    if (resNode) {
      this.network.send('resource:gather', { nodeUid: resNode.uid }).then((res) => {
        if (res.ok) {
          this.audio.playSfx('gather');
          if (res.harvested && res.gained?.length) {
            const msg = res.gained.map((g: { itemId: string; quantity: number }) => `+${g.quantity} ${g.itemId.replace(/_/g, ' ')}`).join(', ');
            this.onToast(`Gathered: ${msg}`, 'success');
          }
        } else if (res.error && res.error !== 'Cooldown') {
          this.onToast(res.error, 'info');
        }
      });
      return;
    }

    // 5. Directional swing / bow shot
    this.network.send('player:attack', {
      targetX: toServerX(hit.x),
      targetY: toServerY(hit.z)
    });
  }

  private _interactNearby(): void {
    const self = this._selfWorldPos();
    // Ready farm -> nearby resource -> collect water
    for (const b of this.buildings.values()) {
      if (b.data.type === 'farm_plot' && b.data.state?.ready) {
        if (Math.hypot(b.root.position.x - self.x, b.root.position.z - self.z) <= 2.8) {
          this.network.send('farm:harvest', { uid: b.uid }).then((res) => {
            if (res.ok) {
              this.audio.playSfx('loot');
              this.onToast(res.message, 'success');
            }
          });
          return;
        }
      }
    }

    const nearRes = this._findResourceNear(self.x, self.z, 2.7);
    if (nearRes) {
      this.network.send('resource:gather', { nodeUid: nearRes.uid }).then((res) => {
        if (res.ok) this.audio.playSfx('gather');
      });
      return;
    }

    this.network.send('resource:collectWater').then((res) => {
      if (res.ok) {
        this.audio.playSfx('heal');
        this.onToast(res.message, 'success');
      } else if (res.error && res.error !== 'Cooldown') {
        this.onToast(res.error, 'info');
      }
    });
  }

  private _bindNetworkEvents(): void {
    const net = this.network;

    net.on('world:init', (data: WorldInitPayload) => this.handleWorldInit(data));
    net.on('world:chunks', (data: { chunks: ChunkData[]; resources: ResourceNodeState[] }) => {
      for (const c of data.chunks || []) this.chunks.addChunk(c);
      for (const r of data.resources || []) this._upsertResource(r);
    });
    net.on('world:snapshot', (snap: WorldSnapshotPayload) => this.handleSnapshot(snap));
    net.on('world:weather', (ev: { weather: string }) => this.vfx.setWeather(ev.weather));

    net.on('resource:updated', (node: ResourceNodeState) => this._upsertResource(node));
    net.on('resource:depleted', (ev: { uid: string; x: number; y: number; type: string }) => {
      const entry = this.resources.get(ev.uid);
      if (entry) {
        const col = ev.type?.includes('tree') ? 0x8a5832 : ev.type === 'crystal_node' ? 0x38bdf8 : 0x94a3b8;
        this.vfx.spawnPixelBurst(toWorldX(ev.x), 0.7, toWorldZ(ev.y), col, 12, 3.6);
        this.scene.remove(entry.group);
        this.resources.delete(ev.uid);
      }
    });

    net.on('building:placed', (b: BuildingState) => this._upsertBuilding(b));
    net.on('building:updated', (b: BuildingState) => this._upsertBuilding(b));
    net.on('building:removed', (ev: { uid: string; x: number; y: number }) => {
      const b = this.buildings.get(ev.uid);
      if (b) {
        this.vfx.spawnPixelBurst(toWorldX(ev.x), 0.7, toWorldZ(ev.y), 0xf87171, 10, 3.4);
        this.scene.remove(b.root);
        this.buildings.delete(ev.uid);
      }
    });

    net.on('tower:fired', (ev: { towerUid: string; projectileType: string; fromX: number; fromY: number; toX: number; toY: number; splashRadius?: number; chainPoints?: Array<{ x: number; y: number }> }) => {
      const b = this.buildings.get(ev.towerUid);
      b?.aimAndFireAt(ev.toX, ev.toY);
      if (ev.chainPoints) {
        this.vfx.spawnChainLightning(ev.chainPoints);
        this.audio.playSfx('tower_tesla');
      } else {
        this.vfx.spawnProjectile(ev.fromX, ev.fromY, ev.toX, ev.toY, ev.projectileType, ev.splashRadius || 0);
        const sfxMap: Record<string, string> = {
          cannonball: 'tower_cannon',
          arcane: 'tower_magic',
          frost: 'tower_ice',
          fireball: 'tower_fire'
        };
        this.audio.playSfx(sfxMap[ev.projectileType] || 'bow');
      }
    });

    net.on('player:attacked', (ev: { playerId: number; x: number; y: number; toX: number; toY: number; ranged: boolean }) => {
      if (ev.ranged) {
        this.vfx.spawnProjectile(ev.x, ev.y, ev.toX, ev.toY, 'arrow', 0);
        if (ev.playerId === this.selfPlayerId) this.audio.playSfx('bow');
      } else if (ev.playerId === this.selfPlayerId) {
        this.audio.playSfx('attack');
      }
    });

    net.on('player:left', (ev: { playerId: number }) => {
      const p = this.players.get(ev.playerId);
      if (p) {
        this.scene.remove(p.root);
        this.players.delete(ev.playerId);
      }
    });

    net.on('monster:died', (ev: { uid: string; isBoss: boolean; x: number; y: number; drops: LootDropState[] }) => {
      const m = this.monsters.get(ev.uid);
      if (m) {
        this.vfx.spawnRing(toWorldX(ev.x), toWorldZ(ev.y), ev.isBoss ? 2.8 : 1.0, ev.isBoss ? 0xfbbf24 : 0xef4444);
        this.vfx.spawnPixelBurst(toWorldX(ev.x), 0.7, toWorldZ(ev.y), ev.isBoss ? 0xfbbf24 : 0xef4444, ev.isBoss ? 24 : 10, 4.0);
        this.scene.remove(m.root);
        this.monsters.delete(ev.uid);
      }
      for (const drop of ev.drops || []) this._spawnLoot(drop);
    });

    net.on('boss:skill', (ev: { x: number; y: number; radius: number; skillName: string }) => {
      this.vfx.spawnRing(toWorldX(ev.x), toWorldZ(ev.y), ev.radius / SERVER_TILE_PX, 0xf43f5e);
      this.vfx.spawnPixelBurst(toWorldX(ev.x), 1.0, toWorldZ(ev.y), 0xf59e0b, 18, 4.8);
      this.camera.triggerShake(0.45, 0.25);
      this.audio.playSfx('boss_skill');
      this.onToast(`BOSS SKILL: ${ev.skillName}!`, 'warning');
    });

    net.on('loot:collected', (ev: { uid: string; playerId: number; itemId: string; quantity: number }) => {
      const l = this.lootDrops.get(ev.uid);
      if (l) {
        this.scene.remove(l);
        this.lootDrops.delete(ev.uid);
      }
      if (ev.playerId === this.selfPlayerId) {
        this.audio.playSfx('loot');
        this.onToast(`Picked up ${ev.quantity}x ${ev.itemId.replace(/_/g, ' ')}`, 'success');
      }
    });

    net.on('loot:removed', (ev: { uid: string }) => {
      const l = this.lootDrops.get(ev.uid);
      if (l) {
        this.scene.remove(l);
        this.lootDrops.delete(ev.uid);
      }
    });

    net.on('vfx:hit', (ev: { x: number; y: number; amount: number; kind: string }) => {
      this.vfx.spawnDamageNumber(ev.x, ev.y, ev.amount, ev.kind);
      if (ev.kind === 'player_hurt') this.audio.playSfx('hurt');
    });
    net.on('vfx:heal', (ev: { x: number; y: number; amount: number }) => {
      this.vfx.spawnDamageNumber(ev.x, ev.y, ev.amount, 'heal');
      this.audio.playSfx('heal');
    });
    net.on('vfx:levelup', (ev: { x: number; y: number; level: number }) => {
      this.vfx.spawnLevelUp(ev.x, ev.y, ev.level);
      this.audio.playSfx('levelup');
    });
  }

  resetWorld(): void {
    this.active = false;
    this.buildPreview.cancel();
    this.hoverTooltipEl.classList.add('hidden');
    this.hoverRangeRing.visible = false;
    this.chunks.clearAll();
    for (const p of this.players.values()) this.scene.remove(p.root);
    for (const m of this.monsters.values()) this.scene.remove(m.root);
    for (const b of this.buildings.values()) this.scene.remove(b.root);
    for (const r of this.resources.values()) this.scene.remove(r.group);
    for (const l of this.lootDrops.values()) this.scene.remove(l);
    this.players.clear();
    this.monsters.clear();
    this.buildings.clear();
    this.resources.clear();
    this.lootDrops.clear();
    this.previewDiorama.visible = true;
    this.camera.snapTo(0, 0);
  }

  handleWorldInit(data: WorldInitPayload): void {
    this.resetWorld();
    this.previewDiorama.visible = false;
    this.active = true;
    this.selfPlayerId = data.selfPlayerId;

    this.vfx.setWeather(data.survival?.weather || 'clear');
    this.lighting.setState(data.survival?.timeOfDay ?? 0.3, 'green_forest');

    for (const b of data.buildings || []) this._upsertBuilding(b);
    for (const m of data.monsters || []) this._upsertMonster(m, true);
    for (const l of data.loot || []) this._spawnLoot(l);
    for (const p of data.players || []) this._upsertPlayer(p, true);

    const self = this.players.get(data.selfPlayerId);
    if (self) {
      this.camera.snapTo(self.root.position.x, self.root.position.z);
    }
    this.audio.startBgm();
  }

  handleSnapshot(snap: WorldSnapshotPayload): void {
    if (!this.active) return;

    const seenP = new Set<number>();
    for (const p of snap.players || []) {
      seenP.add(p.id);
      this._upsertPlayer(p, false);
      if (p.id === this.selfPlayerId && p.biome && p.biome !== this.currentBiome) {
        this.currentBiome = p.biome;
        this.audio.setBiome(p.biome);
      }
    }
    for (const [id, entity] of this.players.entries()) {
      if (!seenP.has(id)) {
        this.scene.remove(entity.root);
        this.players.delete(id);
      }
    }

    const seenM = new Set<string>();
    for (const m of snap.monsters || []) {
      seenM.add(m.uid);
      this._upsertMonster(m, false);
    }
    for (const [uid, entity] of this.monsters.entries()) {
      if (!seenM.has(uid)) {
        this.scene.remove(entity.root);
        this.monsters.delete(uid);
      }
    }

    if (snap.survival) {
      this.lighting.setState(snap.survival.timeOfDay, this.currentBiome);
      this.vfx.setWeather(snap.survival.weather);
    }
  }

  private _upsertPlayer(data: PlayerState, snap: boolean): void {
    let p = this.players.get(data.id);
    if (!p) {
      p = new VoxelPlayer(this.models, data, data.id === this.selfPlayerId);
      this.players.set(data.id, p);
      this.scene.add(p.root);
    } else {
      p.sync(data, snap);
    }
  }

  private _upsertMonster(data: MonsterState, snap: boolean): void {
    let m = this.monsters.get(data.uid);
    if (!m) {
      m = new VoxelMonster(this.models, data);
      this.monsters.set(data.uid, m);
      this.scene.add(m.root);
    } else {
      m.sync(data, snap);
    }
  }

  private _upsertBuilding(data: BuildingState): void {
    let b = this.buildings.get(data.uid);
    if (!b) {
      b = new VoxelBuilding(this.models, data);
      this.buildings.set(data.uid, b);
      this.scene.add(b.root);
    } else {
      b.updateData(data);
    }
  }

  private _upsertResource(node: ResourceNodeState): void {
    if (node.depleted) {
      const existing = this.resources.get(node.uid);
      if (existing) {
        this.scene.remove(existing.group);
        this.resources.delete(node.uid);
      }
      return;
    }

    let entry = this.resources.get(node.uid);
    if (!entry) {
      const group = this.models.createResourceMesh(node.type);
      group.position.set(toWorldX(node.x), 0, toWorldZ(node.y));
      const hpBg = this.models.box(0.84, 0.09, 0.05, this.models.mat(0x0f172a), 0, 1.85, 0, false);
      const hpFill = this.models.box(0.8, 0.06, 0.07, this.models.mat(0x4ade80), 0, 1.85, 0, false);
      group.add(hpBg, hpFill);
      this.scene.add(group);
      entry = { uid: node.uid, data: node, group, hpBg, hpFill };
      this.resources.set(node.uid, entry);
    } else {
      entry.data = node;
    }

    const ratio = node.hp / Math.max(1, node.maxHp);
    const dmg = ratio < 0.99;
    entry.hpBg.visible = dmg;
    entry.hpFill.visible = dmg;
    entry.hpFill.scale.x = Math.max(0.01, ratio);
    entry.hpFill.position.x = -0.4 * (1 - ratio);
  }

  private _spawnLoot(drop: LootDropState): void {
    if (this.lootDrops.has(drop.uid)) return;
    const mesh = this.models.box(0.38, 0.34, 0.38, this.models.mat(0xf59e0b, 0x78350f), toWorldX(drop.x), 0.25, toWorldZ(drop.y));
    this.scene.add(mesh);
    this.lootDrops.set(drop.uid, mesh);
  }

  private _findMonsterNear(wx: number, wz: number, maxD: number): VoxelMonster | null {
    let best: VoxelMonster | null = null;
    let bestD = maxD;
    for (const m of this.monsters.values()) {
      const d = Math.hypot(m.root.position.x - wx, m.root.position.z - wz);
      const rad = m.isBoss ? maxD + 1.1 : bestD;
      if (d <= rad) {
        bestD = d;
        best = m;
      }
    }
    return best;
  }

  private _findBuildingNear(wx: number, wz: number, maxD: number): VoxelBuilding | null {
    let best: VoxelBuilding | null = null;
    let bestD = maxD;
    for (const b of this.buildings.values()) {
      const d = Math.hypot(b.root.position.x - wx, b.root.position.z - wz);
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  private _findResourceNear(wx: number, wz: number, maxD: number): ResourceEntry | null {
    let best: ResourceEntry | null = null;
    let bestD = maxD;
    for (const r of this.resources.values()) {
      const d = Math.hypot(r.group.position.x - wx, r.group.position.z - wz);
      if (d <= bestD) {
        bestD = d;
        best = r;
      }
    }
    return best;
  }

  private _loop = (): void => {
    requestAnimationFrame(this._loop);
    const now = performance.now();
    const dtSec = Math.min(0.05, (now - this.lastFrameMs) / 1000);
    this.lastFrameMs = now;

    if (!this.active) {
      // Gentle rotating 3D Voxel Forest Island behind the Main Menu
      this.dioramaAngle += dtSec * 0.28;
      this.previewDiorama.rotation.y = this.dioramaAngle;
      this.lighting.setState(0.35, 'green_forest');
      this.lighting.update(dtSec, 0, 0);
      this.camera.update(dtSec);
      this.renderer.render(this.scene, this.camera.camera);
      return;
    }

    // Update all 3D entities smoothly
    for (const p of this.players.values()) p.update(dtSec);
    for (const m of this.monsters.values()) m.update(dtSec);
    for (const b of this.buildings.values()) b.update(dtSec);
    for (const l of this.lootDrops.values()) {
      l.rotation.y += dtSec * 2.2;
      l.position.y = 0.28 + Math.sin(now * 0.005) * 0.1;
    }

    const selfPos = this._selfWorldPos();
    this.camera.setTarget(selfPos.x, selfPos.z);
    this.camera.update(dtSec);
    this.lighting.update(dtSec, selfPos.x, selfPos.z);
    this.vfx.update(dtSec, selfPos.x, selfPos.z);

    // Build Preview & Hover Inspection
    if (!this.isBlocked()) {
      const hit = this.camera.screenToGround(this.mouseClientX, this.mouseClientY, this.renderer.renderer.domElement);
      if (hit) {
        if (this.buildPreview.activeType) {
          this.buildPreview.update(hit.x, hit.z, selfPos.x, selfPos.z);
          this.hoverTooltipEl.classList.add('hidden');
          this.hoverRangeRing.visible = false;
        } else {
          this._updateHover(hit.x, hit.z);
          if (this.leftMouseHeld && now - this.lastHoldAt > 440) {
            this.lastHoldAt = now;
            const mon = this._findMonsterNear(hit.x, hit.z, 1.35);
            if (mon) {
              this.network.send('player:attack', { targetX: toServerX(hit.x), targetY: toServerY(hit.z), monsterUid: mon.uid });
            } else {
              const r = this._findResourceNear(hit.x, hit.z, 1.05);
              if (r) this.network.send('resource:gather', { nodeUid: r.uid });
            }
          }
        }
      }
    } else {
      this.hoverTooltipEl.classList.add('hidden');
      this.hoverRangeRing.visible = false;
    }

    // Camera-aligned WASD + Arrow movement (NEVER inverted!)
    let inputForward = 0;
    let inputRight = 0;
    let sprint = false;
    if (!this._isTyping() && !this.isBlocked()) {
      if (this.keysDown.has('w') || this.keysDown.has('arrowup')) inputForward += 1;
      if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) inputForward -= 1;
      if (this.keysDown.has('d') || this.keysDown.has('arrowright')) inputRight += 1;
      if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) inputRight -= 1;
      sprint = this.keysDown.has('shift');
    }

    let dx = 0;
    let dy = 0;
    if (inputForward !== 0 || inputRight !== 0) {
      const { forward, right } = this.camera.getMoveAxesXZ();
      const moveVec = new THREE.Vector3()
        .addScaledVector(forward, inputForward)
        .addScaledVector(right, inputRight)
        .normalize();
      dx = Number(moveVec.x.toFixed(3));
      dy = Number(moveVec.z.toFixed(3));

      if (sprint && now - this.lastDustAt > 160) {
        this.lastDustAt = now;
        this.vfx.spawnPixelBurst(selfPos.x, 0.12, selfPos.z, 0xd6d3d1, 2, 1.2);
      }
    }

    const sig = `${dx},${dy},${sprint ? 1 : 0}`;
    if (sig !== this.lastInputSig || ((dx !== 0 || dy !== 0) && now - this.lastInputAt > 120)) {
      this.lastInputSig = sig;
      this.lastInputAt = now;
      this.network.sendFast('player:input', { dx, dy, sprint });
    }

    this.renderer.render(this.scene, this.camera.camera);
  };

  private _updateHover(wx: number, wz: number): void {
    const mon = this._findMonsterNear(wx, wz, 1.3);
    if (mon) {
      this.hoverRangeRing.visible = false;
      this._showTooltip(`${mon.type.replace(/_/g, ' ').toUpperCase()} — Click to Attack`);
      return;
    }

    const bld = this._findBuildingNear(wx, wz, 0.85);
    if (bld) {
      const b = bld.data;
      const hint = b.type === 'farm_plot' && b.state?.ready ? 'Click to Harvest!' : 'Click to Upgrade / Inspect';
      this._showTooltip(`${b.name} Lv.${b.level} (${b.hp}/${b.maxHp}) • ${hint}`);
      const def = this.network.catalog?.buildings?.[b.type];
      if (b.isTower && def?.range) {
        const effRange = (def.range * (1 + (b.level - 1) * 0.08)) / SERVER_TILE_PX;
        this.hoverRangeRing.position.set(bld.root.position.x, 0.06, bld.root.position.z);
        this.hoverRangeRing.scale.set(effRange, effRange, 1);
        this.hoverRangeRing.visible = true;
      } else {
        this.hoverRangeRing.visible = false;
      }
      return;
    }

    const res = this._findResourceNear(wx, wz, 1.0);
    if (res) {
      this.hoverRangeRing.visible = false;
      this._showTooltip(`${res.data.name} (${res.data.hp}/${res.data.maxHp}) • Hold Click / E`);
      return;
    }

    this.hoverRangeRing.visible = false;
    this.hoverTooltipEl.classList.add('hidden');
  }

  private _showTooltip(text: string): void {
    this.hoverTooltipEl.textContent = text;
    this.hoverTooltipEl.style.left = `${this.mouseClientX + 14}px`;
    this.hoverTooltipEl.style.top = `${this.mouseClientY - 26}px`;
    this.hoverTooltipEl.classList.remove('hidden');
  }
}
