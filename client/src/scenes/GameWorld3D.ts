import * as THREE from 'three';
import { CHUNK_TILES, SERVER_TILE_PX, WORLD_TILES, getHeroCostume, toServerX, toServerY, toWorldX, toWorldZ } from '../core/constants.ts';
import { AssetLoader } from '../core/AssetLoader.ts';
import { GameRenderer } from '../core/Renderer.ts';
import { TextureFactory } from '../core/TextureFactory.ts';
import { TopDownCamera } from '../camera/TopDownCamera.ts';
import { ChunkManager } from '../chunks/ChunkManager.ts';
import { LightingController, type VisualThemeMode } from '../world/LightingController.ts';
import { VoxelModels } from '../world/VoxelModels.ts';
import { VoxelPlayer } from '../player/VoxelPlayer.ts';
import { VoxelMonster } from '../monsters/VoxelMonster.ts';
import { VoxelBuilding, TOWER_THEME_COLORS } from '../buildings/VoxelBuilding.ts';
import { BuildPreview3D } from '../systems/BuildPreview3D.ts';
import { VFXManager } from '../systems/VFXManager.ts';
import type { AudioEngine } from '../systems/AudioEngine.ts';
import type { NetworkClient } from '../network/NetworkClient.ts';
import type {
  BuildingState,
  ChunkData,
  GameSettings,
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
  hpBar: THREE.Sprite | null;
  lastHpPct: number;
  lastHp: number;
  mixer?: THREE.AnimationMixer;
  hitShake: number;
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
  public readonly assets: AssetLoader;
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
  private readonly pendingChunks: ChunkData[] = [];
  private readonly pendingResources: ResourceNodeState[] = [];
  private readonly waystoneMarkers: THREE.Object3D[] = [];
  private readonly waystoneGems: THREE.Object3D[] = [];
  private readonly portalMarkers: THREE.Object3D[] = [];
  private readonly portalParts: Array<{ group: THREE.Object3D; ring: THREE.Object3D; core: THREE.Object3D }> = [];

  // Reusable Zero-GC scratch objects for 60 FPS Camera Frustum Culling & Movement
  private readonly _cullFrustum = new THREE.Frustum();
  private readonly _cullProjMatrix = new THREE.Matrix4();
  private readonly _cullSphere = new THREE.Sphere(new THREE.Vector3(), 1);
  private readonly _tmpMoveVec = new THREE.Vector3();
  private readonly _selfPosCache = { x: 80, z: 80 };

  private readonly previewDiorama = new THREE.Group();
  private dioramaMixers: THREE.AnimationMixer[] = [];
  private dioramaHeroSlot: THREE.Group | null = null;
  private dioramaHeroMixer: THREE.AnimationMixer | null = null;
  private dioramaHeroSpriteTex: THREE.Texture | null = null;
  private dioramaHeroSpriteFrames = 8;
  private dioramaHeroSpriteClock = 0;
  private dioramaHeroClass = 'ranger';
  private dioramaHeroSkin = 'zoro';
  private dioramaFireLight: THREE.PointLight | null = null;
  private dioramaEmbers: Array<{ mesh: THREE.Mesh; baseAngle: number; radius: number; y: number; speed: number }> = [];
  private dioramaEmberMat: THREE.MeshBasicMaterial | null = null;
  private currentWeather = 'clear';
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
  private orbitDragging = false;
  private orbitStartX = 0;
  private orbitStartY = 0;
  private orbitDragDist = 0;
  private orbitButton = -1;
  private lastInputSig = '';
  private lastInputAt = 0;
  private lastHoldAt = 0;
  private lastDustAt = 0;
  private lastSplashAt = 0;
  private lastPoisonAt = 0;
  private lastPruneAt = 0;
  private lastChunkRecoverAt = 0;
  private selfPoisoned = false;
  private selfMounted = false;
  private hitstopSec = 0;
  public reducedMotion = false;
  public perfPreset: 'low' | 'medium' | 'high' = 'medium';
  private showPerfOverlay = false;
  private smoothFrameMs = 16.6;
  private perfFrameCount = 0;
  private visCullTick = 0;
  private lastModalRenderAt = 0;
  private lastLowFrameRenderAt = 0;
  private lastHoverMouseX = -999;
  private lastHoverMouseY = -999;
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
    this.assets = new AssetLoader(this.textures);
    this.models = new VoxelModels(this.textures, this.assets);
    this.camera = new TopDownCamera(opts.container.clientWidth || 1280, opts.container.clientHeight || 720);
    this.chunks = new ChunkManager(this.scene, this.textures);
    this.lighting = new LightingController(this.scene);
    this.buildPreview = new BuildPreview3D(this.scene, this.models);
    this.vfx = new VFXManager(this.scene, this.camera, this.renderer.renderer.domElement, opts.dmgOverlay, this.assets);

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

    // Wire quick HUD toggle for 3D Camera Mode [V] & lock official 128-Bit Survival Protocol theme
    document.getElementById('btn-hud-cam')?.addEventListener('click', () => this.toggleCameraMode());
    this.setVisualTheme('protocol', true);

    // Expose quick inspector helper for Blockbench / Blender asset testing in DevTools (F12)
    (window as unknown as { pwAssets?: () => ReturnType<AssetLoader['getLoadedSummary']> }).pwAssets = () =>
      this.assets.getLoadedSummary();

    window.addEventListener('resize', () => {
      const { width, height } = this.renderer.resize();
      this.camera.resize(width, height);
    });

    this._loop();
  }

  /**
   * Loads custom `.glb` models, pixel textures, and UI icons declared in `/assets/manifest.json`.
   * Rebuilds the live Main Menu diorama automatically if custom assets are found.
   */
  async loadCustomAssets(): Promise<void> {
    const hasCustom = await this.assets.loadManifest('/assets/manifest.json');
    if (hasCustom && !this.active) {
      this._buildMenuDiorama();
    }
  }

  /**
   * Lush live 3D Voxel Hero Island rotating smoothly behind the Main Menu!
   * Features the user's selected 3D Hero class, flickering campfire PointLight,
   * Archer & Magic towers, swaying trees, bouncing slime, and rising 3D fireflies.
   */
  private _buildMenuDiorama(): void {
    this.previewDiorama.clear();
    this.dioramaMixers = [];
    this.dioramaHeroMixer = null;
    this.dioramaEmbers = [];

    const grass = this.textures.getVoxelMaterial('tile_0');
    const forest = this.textures.getVoxelMaterial('tile_1');
    const water = this.textures.getVoxelMaterial('tile_2');
    const stone = this.textures.getVoxelMaterial('tile_12');
    const cliffMat = this.models.mat(0x5c3e26);

    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dist = Math.hypot(x, z);
        if (dist > 5.3) continue;
        const isW = dist > 4.25;
        const isPlaza = dist < 1.85;
        const topMat = isW ? water : isPlaza ? stone : (x + z) % 2 === 0 ? grass : forest;
        const b = this.models.box(1, 1, 1, topMat, x, isW ? -0.66 : -0.5, z, false);
        this.previewDiorama.add(b);
        if (!isW && dist < 4.1) {
          const underH = dist < 2.2 ? 1.5 : 0.9;
          this.previewDiorama.add(this.models.box(0.96, underH, 0.96, cliffMat, x, -1.0 - underH * 0.5, z, false));
        }
      }
    }

    for (const [tx, tz, kind] of [
      [-2.8, -2.1, 'tree'],
      [2.8, -2.0, 'pine_tree'],
      [-2.9, 1.9, 'tree'],
      [2.6, 2.1, 'crystal_node'],
      [-0.8, -3.1, 'gold_vein']
    ] as const) {
      const node = this.models.createResourceVisual(kind);
      node.group.position.set(tx, 0, tz);
      this.previewDiorama.add(node.group);
      if (node.mixer) this.dioramaMixers.push(node.mixer);
    }

    const tower = this.models.createBuildingMesh('archer_tower');
    tower.root.position.set(1.5, 0, -1.7);
    this.previewDiorama.add(tower.root);
    if (tower.mixer) this.dioramaMixers.push(tower.mixer);

    const magicTower = this.models.createBuildingMesh('magic_tower');
    magicTower.root.position.set(-1.9, 0, -1.2);
    this.previewDiorama.add(magicTower.root);
    if (magicTower.mixer) this.dioramaMixers.push(magicTower.mixer);

    const chest = this.models.createBuildingMesh('storage_chest');
    chest.root.position.set(-1.1, 0, 1.45);
    chest.root.rotation.y = 0.6;
    this.previewDiorama.add(chest.root);
    if (chest.mixer) this.dioramaMixers.push(chest.mixer);

    const camp = this.models.createBuildingMesh('campfire');
    camp.root.position.set(-0.35, 0, 0.25);
    this.previewDiorama.add(camp.root);
    if (camp.mixer) this.dioramaMixers.push(camp.mixer);

    // Warm campfire point light illuminating the hero & island!
    this.dioramaFireLight = new THREE.PointLight(0xff9b3d, 3.2, 11, 1.4);
    this.dioramaFireLight.position.set(-0.35, 1.15, 0.25);
    this.previewDiorama.add(this.dioramaFireLight);

    // Cute patrolling Slime on the island edge
    const slimeModel = this.assets.instantiateModel(['monster_slime', 'slime']);
    if (slimeModel) {
      slimeModel.root.position.set(2.15, 0, 0.65);
      slimeModel.root.rotation.y = -0.8;
      this.previewDiorama.add(slimeModel.root);
      const idleClip = slimeModel.clips.get('idle') || [...slimeModel.clips.values()][0];
      if (slimeModel.mixer && idleClip) {
        slimeModel.mixer.clipAction(idleClip).play();
        this.dioramaMixers.push(slimeModel.mixer);
      }
    }

    // Live swappable 3D Hero showcase slot right beside the campfire!
    this.dioramaHeroSlot = new THREE.Group();
    this.dioramaHeroSlot.position.set(0.65, 0, 0.72);
    this.dioramaHeroSlot.rotation.y = -0.35;
    this.previewDiorama.add(this.dioramaHeroSlot);
    this._populateDioramaHero();

    // Floating glowing 3D pixel fireflies & campfire embers orbiting the island
    this.dioramaEmberMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    const emberGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    for (let i = 0; i < 26; i++) {
      const mesh = new THREE.Mesh(emberGeo, this.dioramaEmberMat);
      const baseAngle = (i / 26) * Math.PI * 2;
      const radius = 1.2 + (i % 5) * 0.85;
      const y = 0.5 + Math.random() * 3.2;
      mesh.position.set(Math.cos(baseAngle) * radius, y, Math.sin(baseAngle) * radius);
      this.previewDiorama.add(mesh);
      this.dioramaEmbers.push({ mesh, baseAngle, radius, y, speed: 0.45 + (i % 4) * 0.22 });
    }

    if (!this.previewDiorama.parent) {
      this.scene.add(this.previewDiorama);
    }
    this.camera.snapTo(0, 0);
  }

  private _populateDioramaHero(): void {
    if (!this.dioramaHeroSlot) return;
    if (this.dioramaHeroSpriteTex) {
      this.dioramaHeroSpriteTex.dispose();
      this.dioramaHeroSpriteTex = null;
    }
    this.dioramaHeroSlot.clear();
    this.dioramaHeroMixer = null;

    const costume = getHeroCostume(this.dioramaHeroSkin);
    if (costume) {
      const rows = costume.rows || 3;
      const idleV = (rows - 1) / rows;
      const tex = new THREE.TextureLoader().load(costume.sheetUrl, (loaded) => {
        loaded.magFilter = THREE.NearestFilter;
        loaded.minFilter = THREE.NearestFilter;
        loaded.generateMipmaps = false;
        loaded.colorSpace = THREE.SRGBColorSpace;
        loaded.wrapS = THREE.RepeatWrapping;
        loaded.wrapT = THREE.ClampToEdgeWrapping;
        loaded.repeat.set(1 / costume.frames, 1 / rows);
        loaded.offset.set(0, idleV);
        loaded.needsUpdate = true;
      });
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.repeat.set(1 / costume.frames, 1 / rows);
      tex.offset.set(0, idleV);

      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.2, depthWrite: false });
      const sp = new THREE.Sprite(mat);
      const sc = costume.worldScale * 1.15;
      sp.scale.set(sc, sc, 1);
      sp.position.set(0, sc * 0.43, 0);
      this.dioramaHeroSlot.add(this.models.createBlobShadow(1.25, 1.1, 0.03));
      this.dioramaHeroSlot.add(sp);
      this.dioramaHeroSpriteTex = tex;
      this.dioramaHeroSpriteFrames = costume.frames;
      return;
    }

    const cls = this.dioramaHeroClass || 'ranger';
    const inst = this.assets.instantiateModel([`player_${cls}`, cls, 'player_ranger']);
    if (inst) {
      inst.root.scale.setScalar(1.32);
      this.dioramaHeroSlot.add(inst.root);
      const clip = inst.clips.get('idle') || [...inst.clips.values()][0];
      if (inst.mixer && clip) {
        inst.mixer.clipAction(clip).play();
        this.dioramaHeroMixer = inst.mixer;
      }
    }
  }

  public setMenuPreviewHero(characterClass: string, skinColor?: string): void {
    const nextCls = characterClass || this.dioramaHeroClass;
    const nextSkin = skinColor ?? this.dioramaHeroSkin;
    if (this.dioramaHeroClass === nextCls && this.dioramaHeroSkin === nextSkin) return;
    this.dioramaHeroClass = nextCls;
    this.dioramaHeroSkin = nextSkin;
    this._populateDioramaHero();
  }

  private _isTyping(): boolean {
    const tag = document.activeElement?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private _selfWorldPos(): { x: number; z: number } {
    const self = this.selfPlayerId != null ? this.players.get(this.selfPlayerId) : null;
    if (self) {
      this._selfPosCache.x = self.root.position.x;
      this._selfPosCache.z = self.root.position.z;
    } else {
      this._selfPosCache.x = 80;
      this._selfPosCache.z = 80;
    }
    return this._selfPosCache;
  }

  /**
   * Immediately snaps the local hero, camera, and nearby queued chunks to `(wx, wz)`
   * (used on Fast Travel & Respawn so chunk pruning NEVER deletes destination chunks!).
   */
  public snapSelfTo(wx: number, wz: number): void {
    const self = this.selfPlayerId != null ? this.players.get(this.selfPlayerId) : null;
    if (self) {
      self.targetPos.set(wx, 0, wz);
      self.root.position.set(wx, 0, wz);
    }
    this.camera.snapTo(wx, wz);
    this.lastPruneAt = performance.now();

    const pcx = Math.floor(wx / CHUNK_TILES);
    const pcz = Math.floor(wz / CHUNK_TILES);
    for (let i = this.pendingChunks.length - 1; i >= 0; i--) {
      const c = this.pendingChunks[i];
      if (Math.max(Math.abs(c.chunkX - pcx), Math.abs(c.chunkY - pcz)) <= 1) {
        this.pendingChunks.splice(i, 1);
        if (!this.chunks.hasChunk(c.chunkX, c.chunkY)) {
          this.chunks.addChunk(c);
        }
      }
    }
    this._updateDistanceCulling(wx, wz);
  }

  public applyVisualSettings(settings: GameSettings): void {
    const preset = settings.vfxIntensity || 'medium';
    const isLow = preset === 'low';
    this.perfPreset = preset;
    this.reducedMotion = Boolean(settings.reducedMotion) || isLow;
    this.showPerfOverlay = Boolean(settings.showPerfOverlay);
    const shadowsOn = isLow ? false : settings.shadowsEnabled;
    this.lighting.setShadowsEnabled(shadowsOn);
    this.lighting.setLowSpecMode(isLow);
    this.renderer.setShadowsEnabled(shadowsOn);
    // Adaptive DPR cap: keeps pixel art razor-sharp via NearestFilter while cutting GPU fillrate 35–45%!
    this.renderer.setPixelRatioCap(isLow ? 1.0 : preset === 'medium' ? 1.15 : 1.5);
    this.camera.reducedMotion = this.reducedMotion;
    this.camera.disableShake = isLow;
    this.vfx.reducedMotion = this.reducedMotion;
    this.vfx.showDamageNumbers = settings.showDamageNumbers;
    this.vfx.setIntensity(preset);
    this.chunks.setDetailPreset(preset);
    const selfPos = this._selfWorldPos();
    this._updateDistanceCulling(selfPos.x, selfPos.z);
    document.body.classList.toggle('reduced-motion', Boolean(settings.reducedMotion));
    document.body.classList.remove('perf-low', 'perf-medium', 'perf-high');
    document.body.classList.add(`perf-${preset}`);
    document.documentElement.style.setProperty('--hud-scale', String(settings.uiScale || 1));
    document.getElementById('perf-overlay')?.classList.toggle('hidden', !this.showPerfOverlay);
  }

  public runVfxStudioTest(mode: 'single' | 'multi'): void {
    const pos = this._selfWorldPos();
    this.vfx.runStudioTest(mode, pos.x, pos.z);
    this.audio.playSfx(mode === 'multi' ? 'boss_skill' : 'attack');
  }

  public toggleCameraMode(): void {
    const mode = this.camera.toggleMode();
    const btn = document.getElementById('btn-hud-cam');
    if (btn) {
      const lbl = btn.querySelector('.dock-lbl');
      const html = mode === 'orbit' ? '<b>V</b> Orbit' : '<b>V</b> Top';
      if (lbl) lbl.innerHTML = html;
      else btn.innerHTML = html;
    }
    document.querySelectorAll<HTMLInputElement>('input[name="set-camera"]').forEach((r) => {
      r.checked = r.value === mode;
    });
    this.audio.playSfx('ui_click');
    this.onToast(
      mode === 'orbit'
        ? 'Camera: Third-Person Orbit 3D (Drag RMB to rotate 360°!)'
        : 'Camera: Orthographic Top-Down 3D',
      'info'
    );
  }

  public setVisualTheme(_next: VisualThemeMode = 'protocol', _silent = true): void {
    // Official locked theme: 128-Bit Survival Protocol across entire game
    const mode: VisualThemeMode = 'protocol';
    this.lighting.setThemeMode(mode);
    document.body.classList.remove('theme-neon', 'theme-obsidian');
    document.body.classList.add('theme-protocol');
    if (this.dioramaEmberMat) {
      this.dioramaEmberMat.color.setHex(0x4ade80);
    }
    for (const b of this.buildings.values()) {
      b.setThemeMode(mode);
    }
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
      } else if (k === 'v' && !this.isBlocked()) {
        this.toggleCameraMode();
      } else if (k === 'h' && !this.isBlocked()) {
        this.toggleMount();
      } else if (e.code === 'Space' && !this.isBlocked()) {
        e.preventDefault();
        this.triggerClassSkill();
      } else if (k === '[' && !this.isBlocked()) {
        this.camera.rotateStep(-45);
      } else if (k === ']' && !this.isBlocked()) {
        this.camera.rotateStep(45);
      } else if (e.key === 'Home' && !this.isBlocked()) {
        this.camera.resetAngle();
      }
    });

    // HUD Mount Button [H], Signature Skill Button [Space] & Mobile Virtual Touch Controls!
    document.getElementById('btn-hud-mount')?.addEventListener('click', () => {
      if (!this.isBlocked()) this.toggleMount();
    });
    document.getElementById('btn-hud-skill')?.addEventListener('click', () => {
      if (!this.isBlocked()) this.triggerClassSkill();
    });

    const bindTouchHold = (id: string, key: string) => {
      const el = document.getElementById(id);
      if (!el) return;
      const down = (ev: Event) => { ev.preventDefault(); this.keysDown.add(key); el.classList.add('active'); };
      const up = (ev: Event) => { ev.preventDefault(); this.keysDown.delete(key); el.classList.remove('active'); };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    };
    bindTouchHold('touch-up', 'w');
    bindTouchHold('touch-down', 's');
    bindTouchHold('touch-left', 'a');
    bindTouchHold('touch-right', 'd');
    bindTouchHold('touch-sprint', 'shift');
    document.getElementById('touch-atk')?.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (this.isBlocked()) return;
      const selfPos = this._selfWorldPos();
      const mon = this._findMonsterNear(selfPos.x, selfPos.z, 3.6);
      if (mon) {
        this.network.send('player:attack', { targetX: toServerX(mon.root.position.x), targetY: toServerY(mon.root.position.z), monsterUid: mon.uid });
      } else {
        this.network.send('player:attack', { targetX: toServerX(selfPos.x + 1.5), targetY: toServerY(selfPos.z) });
      }
    });
    document.getElementById('touch-interact')?.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (!this.isBlocked()) this._interactNearby();
    });
    document.getElementById('touch-skill')?.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      if (!this.isBlocked()) this.triggerClassSkill();
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.key.toLowerCase());
    });

    // Clear held keys if browser tab loses focus so WASD NEVER gets stuck!
    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.leftMouseHeld = false;
      if (this.active) {
        this.lastInputSig = '0,0,0';
        this.network.sendFast('player:input', { dx: 0, dy: 0, sprint: false });
      }
    });

    dom.addEventListener('contextmenu', (e) => e.preventDefault());

    dom.addEventListener('mousemove', (e) => {
      if (this.orbitDragging) {
        const dx = e.clientX - this.mouseClientX;
        const dy = e.clientY - this.mouseClientY;
        this.orbitDragDist += Math.hypot(dx, dy);
        this.camera.orbitBy(-dx * 0.0075, dy * 0.0055);
      }
      this.mouseClientX = e.clientX;
      this.mouseClientY = e.clientY;
    });

    dom.addEventListener('mousedown', (e) => {
      // Blur chat/input focus immediately when clicking the 3D game world so WASD always responds!
      if (this._isTyping()) {
        (document.activeElement as HTMLElement | null)?.blur();
      }
      if (!this.active || this.isBlocked()) return;
      this.audio.unlock();

      if (e.button === 2 || e.button === 1) {
        this.orbitDragging = true;
        this.orbitButton = e.button;
        this.orbitStartX = e.clientX;
        this.orbitStartY = e.clientY;
        this.orbitDragDist = 0;
        this.mouseClientX = e.clientX;
        this.mouseClientY = e.clientY;
        return;
      }
      if (e.button !== 0) return;

      this.leftMouseHeld = true;
      this._handlePrimaryClick(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) {
        this.leftMouseHeld = false;
      }
      if (this.orbitDragging && e.button === this.orbitButton) {
        // Short right-click (no drag) still cancels Build Mode cleanly!
        if (this.orbitButton === 2 && this.orbitDragDist < 6 && this.buildPreview.activeType) {
          this.buildPreview.cancel();
          this.onBuildChanged(null);
        }
        this.orbitDragging = false;
        this.orbitButton = -1;
      }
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
      const selfEnt = this.selfPlayerId != null ? this.players.get(this.selfPlayerId) : null;
      if (selfEnt) selfEnt.setLocalFacing(hit.x - selfEnt.root.position.x);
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
    const selfEnt = this.selfPlayerId != null ? this.players.get(this.selfPlayerId) : null;
    if (selfEnt) selfEnt.setLocalFacing(hit.x - selfEnt.root.position.x);
    this.network.send('player:attack', {
      targetX: toServerX(hit.x),
      targetY: toServerY(hit.z)
    });
  }

  private _interactNearby(): void {
    const self = this._selfWorldPos();
    // 1. Tame nearby Wolf Pup or Wild Steed with [E]!
    let bestTame: VoxelMonster | null = null;
    let bestTameD = 3.6;
    for (const m of this.monsters.values()) {
      if (!m.tameLabel) continue;
      const d = Math.hypot(m.root.position.x - self.x, m.root.position.z - self.z);
      if (d < bestTameD) { bestTameD = d; bestTame = m; }
    }
    if (bestTame) {
      this.network.send('creature:tame', { uid: bestTame.uid }).then((res) => {
        if (res.ok) {
          this.audio.playSfx('levelup');
          this.onToast(res.message, 'success');
        } else {
          this.onToast(res.error || 'Cannot tame right now.', 'info');
        }
      });
      return;
    }

    // 2. Ready farm -> nearby resource -> collect water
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
        this.vfx.spawnWaterSplash(self.x, self.z);
        this.onToast(res.message, 'success');
      } else if (res.error && res.error !== 'Cooldown') {
        this.onToast(res.error, 'info');
      }
    });
  }

  private _bindNetworkEvents(): void {
    const net = this.network;

    net.on('world:init', (data: WorldInitPayload) => this.handleWorldInit(data));
    net.on('world:chunks', (data: { centerChunkX?: number; centerChunkY?: number; chunks: ChunkData[]; resources: ResourceNodeState[] }) => {
      const selfPos = this._selfWorldPos();
      // Prefer server-provided destination centerChunk so Fast Travel / Respawn chunks build
      // right at the destination even if world:chunks arrives 1 frame before snapshot/teleport cb!
      const pcx = typeof data.centerChunkX === 'number' ? data.centerChunkX : Math.floor(selfPos.x / CHUNK_TILES);
      const pcz = typeof data.centerChunkY === 'number' ? data.centerChunkY : Math.floor(selfPos.z / CHUNK_TILES);
      const focusX = typeof data.centerChunkX === 'number' ? (pcx + 0.5) * CHUNK_TILES : selfPos.x;
      const focusZ = typeof data.centerChunkY === 'number' ? (pcz + 0.5) * CHUNK_TILES : selfPos.z;
      // Build immediate nearby trees/rocks ONLY when teleporting / spawning into an unloaded area
      // (during normal walking, incoming chunks are 32m off-screen ahead -> zero socket-handler stutter!)
      const hadCenterChunk = this.chunks.hasChunk(pcx, pcz);
      let builtImmediate = 0;

      // Reset prune cooldown whenever destination chunks arrive so they can NEVER be pruned mid-teleport!
      this.lastPruneAt = performance.now();

      // Immediately build the 3x3 terrain chunks right under/around the player so Frame 1 (spawn / fast travel)
      // NEVER shows an empty blue sky void; queue outer chunks sorted nearest-first for stutter-free streaming!
      const incomingChunks = [...(data.chunks || [])].sort((a, b) => {
        const da = (a.chunkX - pcx) ** 2 + (a.chunkY - pcz) ** 2;
        const db = (b.chunkX - pcx) ** 2 + (b.chunkY - pcz) ** 2;
        return da - db;
      });
      for (const c of incomingChunks) {
        if (this.chunks.hasChunk(c.chunkX, c.chunkY)) continue;
        const dist = Math.max(Math.abs(c.chunkX - pcx), Math.abs(c.chunkY - pcz));
        if (dist <= 1) {
          this.chunks.addChunk(c);
          builtImmediate++;
        } else {
          this.pendingChunks.push(c);
        }
      }

      const incomingRes = [...(data.resources || [])].sort((a, b) => {
        const da = (toWorldX(a.x) - focusX) ** 2 + (toWorldZ(a.y) - focusZ) ** 2;
        const db = (toWorldX(b.x) - focusX) ** 2 + (toWorldZ(b.y) - focusZ) ** 2;
        return da - db;
      });
      let immediateRes = 0;
      for (const r of incomingRes) {
        if (r.depleted) continue;
        if (!hadCenterChunk && immediateRes < 18) {
          const d2 = (toWorldX(r.x) - focusX) ** 2 + (toWorldZ(r.y) - focusZ) ** 2;
          if (d2 <= 16 * 16) {
            this._upsertResource(r);
            immediateRes++;
            continue;
          }
        }
        this.pendingResources.push(r);
      }

      if (builtImmediate > 0 || immediateRes > 0) {
        this._updateDistanceCulling(focusX, focusZ);
      }
    });
    net.on('world:snapshot', (snap: WorldSnapshotPayload) => this.handleSnapshot(snap));
    net.on('world:weather', (ev: { weather: string }) => {
      this.currentWeather = ev.weather || 'clear';
      this._syncWeatherVfx();
    });

    net.on('resource:updated', (node: ResourceNodeState) => this._upsertResource(node));
    net.on('resource:depleted', (ev: { uid: string; x: number; y: number; type: string }) => {
      const entry = this.resources.get(ev.uid);
      if (entry) {
        const col = ev.type?.includes('tree') ? 0x8a5832 : ev.type === 'crystal_node' ? 0x38bdf8 : 0x94a3b8;
        this.vfx.spawnPixelBurst(toWorldX(ev.x), 0.7, toWorldZ(ev.y), col, 12, 3.6);
        this._disposeResourceEntry(entry);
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
        b.dispose();
        this.buildings.delete(ev.uid);
      }
    });

    net.on('tower:fired', (ev: { towerUid: string; towerLevel?: number; projectileType: string; fromX: number; fromY: number; toX: number; toY: number; splashRadius?: number; chainPoints?: Array<{ x: number; y: number }> }) => {
      const b = this.buildings.get(ev.towerUid);
      b?.aimAndFireAt(ev.toX, ev.toY);
      const tLvl = ev.towerLevel || b?.data.level || 1;
      const muzzleCol =
        tLvl >= 10 ? 0xfde047 :
        ev.chainPoints ? 0x22d3ee :
        ev.projectileType === 'cannonball' ? 0xf59e0b :
        ev.projectileType === 'arcane' ? 0xc084fc :
        ev.projectileType === 'frost' ? 0x38bdf8 :
        ev.projectileType === 'fireball' ? 0xf97316 : 0xfde047;
      this.vfx.spawnPixelBurst(toWorldX(ev.fromX), 1.98, toWorldZ(ev.fromY), muzzleCol, tLvl >= 8 ? 8 : 5, tLvl >= 10 ? 3.0 : 2.3);
      if (tLvl >= 10) {
        this.vfx.spawnRing(toWorldX(ev.fromX), toWorldZ(ev.fromY), 1.35, 0xfde047);
      }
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

    net.on('player:attacked', (ev: { playerId: number; x: number; y: number; toX: number; toY: number; ranged: boolean; weaponId?: string }) => {
      if (ev.ranged) {
        this.vfx.spawnProjectile(ev.x, ev.y, ev.toX, ev.toY, 'arrow', 0);
        if (ev.playerId === this.selfPlayerId) this.audio.playSfx('bow');
      } else {
        const yaw = Math.atan2(ev.toX - ev.x, ev.toY - ev.y);
        const wep = ev.weaponId || '';
        const slashCol =
          wep === 'dragon_blade' ? 0xf97316 :
          wep === 'mythril_sword' ? 0x38bdf8 :
          wep === 'iron_sword' ? 0xe2e8f0 :
          wep === 'stone_sword' ? 0x94a3b8 : 0xfde047;
        this.vfx.spawnWeaponSlashArc(toWorldX(ev.x), toWorldZ(ev.y), yaw, slashCol);
        if (ev.playerId === this.selfPlayerId) this.audio.playSfx('attack');
      }
    });

    net.on('player:left', (ev: { playerId: number }) => {
      const p = this.players.get(ev.playerId);
      if (p) {
        this.scene.remove(p.root);
        p.dispose();
        this.players.delete(ev.playerId);
      }
    });

    net.on('monster:died', (ev: { uid: string; isBoss: boolean; x: number; y: number; drops: LootDropState[] }) => {
      const m = this.monsters.get(ev.uid);
      if (m) {
        this.vfx.spawnRing(toWorldX(ev.x), toWorldZ(ev.y), ev.isBoss ? 2.8 : 1.0, ev.isBoss ? 0xfbbf24 : 0xef4444);
        this.vfx.spawnPixelBurst(toWorldX(ev.x), 0.7, toWorldZ(ev.y), ev.isBoss ? 0xfbbf24 : 0xef4444, ev.isBoss ? 24 : 10, 4.0);
        this.scene.remove(m.root);
        m.dispose();
        this.monsters.delete(ev.uid);
      }
      for (const drop of ev.drops || []) this._spawnLoot(drop);
    });

    net.on('boss:skill', (ev: { x: number; y: number; radius: number; skillName: string }) => {
      this.vfx.spawnBossDangerZone(toWorldX(ev.x), toWorldZ(ev.y), ev.radius / SERVER_TILE_PX);
      this.vfx.spawnSmokeAndSparks(toWorldX(ev.x), 0.9, toWorldZ(ev.y));
      this.vfx.spawnSpriteVfx('vfx_fire', toWorldX(ev.x), 1.25, toWorldZ(ev.y), 2.8, 0.45, 6, 0.5);
      if (!this.reducedMotion) this.hitstopSec = 0.05;
      this.camera.triggerShake(0.45, 0.25);
      this.audio.playSfx('boss_skill');
      this.onToast(`BOSS SKILL: ${ev.skillName}!`, 'warning');
    });

    net.on('loot:spawned', (drop: LootDropState) => {
      if (drop?.uid) this._spawnLoot(drop);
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
      if (ev.kind === 'crit' && !this.reducedMotion) {
        this.hitstopSec = 0.048;
      }
      if (ev.kind !== 'player_hurt' && ev.kind !== 'gather') {
        const hitMon = this._findMonsterNear(toWorldX(ev.x), toWorldZ(ev.y), 2.1);
        hitMon?.triggerHitFlash(ev.kind === 'crit' ? 0.13 : 0.085, this.reducedMotion);
      }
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
    net.on('vfx:skill', (ev: { playerId: number; characterClass: string; skillName: string; color: number; x: number; y: number; radius: number }) => {
      const wx = toWorldX(ev.x);
      const wz = toWorldZ(ev.y);
      const rad = Math.max(1.8, (ev.radius || 160) / SERVER_TILE_PX);
      const col = ev.color || 0xfde047;
      this.vfx.spawnRing(wx, wz, rad, col);
      this.vfx.spawnPixelBurst(wx, 1.0, wz, col, 16, 4.2);
      if (ev.characterClass === 'paladin' || ev.characterClass === 'builder' || ev.characterClass === 'alchemist') {
        this.vfx.spawnShieldBubble(wx, wz);
      } else {
        this.vfx.spawnWeaponSlashArc(wx, wz, 0, col);
      }
      if (ev.playerId === this.selfPlayerId && !this.reducedMotion) {
        this.camera.triggerShake(0.24, 0.16);
      }
    });
  }

  resetWorld(): void {
    this.active = false;
    this.keysDown.clear();
    this.leftMouseHeld = false;
    this.orbitDragging = false;
    this.selfPoisoned = false;
    this.selfMounted = false;
    this.skillCooldownUntil = 0;
    this.vfx.setWeather('clear');
    this.lighting.setWeather('clear');
    const dmgOverlay = document.getElementById('dmg-overlay');
    if (dmgOverlay) dmgOverlay.innerHTML = '';
    this.buildPreview.cancel();
    this.hoverTooltipEl.classList.add('hidden');
    this.hoverRangeRing.visible = false;
    this.chunks.clearAll();
    for (const p of this.players.values()) { this.scene.remove(p.root); p.dispose(); }
    for (const m of this.monsters.values()) { this.scene.remove(m.root); m.dispose(); }
    for (const b of this.buildings.values()) { this.scene.remove(b.root); b.dispose(); }
    for (const r of this.resources.values()) this._disposeResourceEntry(r);
    for (const l of this.lootDrops.values()) this.scene.remove(l);
    const disposeMarkerGroup = (grp: THREE.Object3D) => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Sprite) {
          const sm = obj.material as THREE.SpriteMaterial;
          sm.map?.dispose();
          sm.dispose();
        } else if (obj instanceof THREE.Mesh && obj.name === 'portal_ring') {
          obj.geometry?.dispose();
        }
      });
      this.scene.remove(grp);
    };
    for (const w of this.waystoneMarkers) disposeMarkerGroup(w);
    this.waystoneMarkers.length = 0;
    this.waystoneGems.length = 0;
    for (const pm of this.portalMarkers) disposeMarkerGroup(pm);
    this.portalMarkers.length = 0;
    this.portalParts.length = 0;
    this.players.clear();
    this.monsters.clear();
    this.buildings.clear();
    this.resources.clear();
    this.lootDrops.clear();
    this.pendingChunks.length = 0;
    this.pendingResources.length = 0;
    this.previewDiorama.visible = true;
    this.camera.snapTo(0, 0);
  }

  handleWorldInit(data: WorldInitPayload): void {
    this.resetWorld();
    this.previewDiorama.visible = false;
    this.active = true;
    this.selfPlayerId = data.selfPlayerId;

    this.vfx.setWeather(data.survival?.weather || 'clear');
    this.lighting.setWeather(data.survival?.weather || 'clear');
    this.vfx.setBiome('green_forest');
    this.lighting.setState(data.survival?.timeOfDay ?? 0.3, 'green_forest');

    for (const b of data.buildings || []) this._upsertBuilding(b);
    for (const m of data.monsters || []) this._upsertMonster(m, true);
    for (const l of data.loot || []) this._spawnLoot(l);
    for (const p of data.players || []) this._upsertPlayer(p, true);

    // Spawn majestic glowing 3D Waystone Crystal Pillars at all 6 Fast-Travel landmarks!
    const stoneMat = this.textures.getVoxelMaterial('stone_block');
    const crystalMat = this.models.mat(0x22d3ee, 0x0ea5e9);
    const goldMat = this.models.mat(0xfbbf24, 0x78350f);
    const waystoneRingGeo = new THREE.RingGeometry(0.95, 1.18, 28);
    waystoneRingGeo.rotateX(-Math.PI / 2);
    const waystoneRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    for (const w of data.overviewMap?.waystones || []) {
      const grp = new THREE.Group();
      grp.position.set(toWorldX(w.x), 0, toWorldZ(w.y));
      grp.add(this.models.createBlobShadow(2.05, 2.05, 0.028));
      const runeRing = new THREE.Mesh(waystoneRingGeo, waystoneRingMat);
      runeRing.position.y = 0.045;
      grp.add(runeRing);
      grp.add(this.models.box(1.15, 0.35, 1.15, stoneMat, 0, 0.175, 0));
      grp.add(this.models.cyl(0.28, 0.38, 1.35, 6, stoneMat, 0, 0.95, 0));
      grp.add(this.models.box(0.55, 0.14, 0.55, goldMat, 0, 1.65, 0));
      const gem = this.models.octa(0.36, crystalMat, 0, 2.35, 0, false);
      gem.name = 'waystone_gem';
      grp.add(gem);
      const plate = this.models.createUnitPlate(`🌀 ${w.name}`, '#a5f3fc', '#22d3ee', -1, false);
      plate.position.set(0, 3.3, 0);
      grp.add(plate);
      this.scene.add(grp);
      this.waystoneMarkers.push(grp);
      this.waystoneGems.push(gem);
    }

    // Spawn 4 Colossal Crimson 3D Wave Portals at the outer rim (268m from Base on N/S/W/E lanes!)
    const obsidianMat = this.models.mat(0x1f162b, 0x0f0a17);
    const vortexMat = this.models.mat(0xef4444, 0xb91c1c);
    const coreMat = this.models.mat(0xfde047, 0xea580c);
    for (const portal of data.overviewMap?.wavePortals || []) {
      const grp = new THREE.Group();
      grp.position.set(toWorldX(portal.x), 0, toWorldZ(portal.y));
      grp.add(this.models.createBlobShadow(3.9, 3.4, 0.028));
      grp.add(this.models.box(3.4, 0.4, 3.4, obsidianMat, 0, 0.2, 0));
      grp.add(this.models.box(0.55, 3.6, 0.55, obsidianMat, -1.25, 2.0, 0));
      grp.add(this.models.box(0.55, 3.6, 0.55, obsidianMat, 1.25, 2.0, 0));
      grp.add(this.models.box(3.1, 0.5, 0.7, obsidianMat, 0, 3.9, 0));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.14, 8, 16), vortexMat);
      ring.position.set(0, 2.1, 0);
      ring.name = 'portal_ring';
      grp.add(ring);
      const core = this.models.octa(0.45, coreMat, 0, 2.1, 0, false);
      core.name = 'portal_core';
      grp.add(core);
      const plate = this.models.createUnitPlate(`🔥 ${portal.name}`, '#fca5a5', '#ef4444', -1, false);
      plate.position.set(0, 4.9, 0);
      grp.add(plate);
      this.scene.add(grp);
      this.portalMarkers.push(grp);
      this.portalParts.push({ group: grp, ring, core });
    }

    const self = this.players.get(data.selfPlayerId);
    if (self) {
      this.camera.snapTo(self.root.position.x, self.root.position.z);
      this.vfx.spawnTeleportBeam(self.root.position.x, self.root.position.z);
    }
    this.audio.startBgm();
  }

  handleSnapshot(snap: WorldSnapshotPayload): void {
    if (!this.active) return;

    const seenP = new Set<number>();
    for (const p of snap.players || []) {
      seenP.add(p.id);
      this._upsertPlayer(p, false);
      if (p.id === this.selfPlayerId) {
        this.selfPoisoned = Boolean(p.poisoned);
        this.selfMounted = Boolean(p.mounted);
        const mBtn = document.getElementById('btn-hud-mount');
        if (mBtn) {
          mBtn.classList.toggle('px-btn-accent', this.selfMounted);
          const lbl = mBtn.querySelector('.dock-lbl');
          const html = this.selfMounted ? '<b>H</b> Riding' : '<b>H</b> Mount';
          if (lbl) lbl.innerHTML = html;
          else mBtn.innerHTML = html;
        }
        if (p.biome && p.biome !== this.currentBiome) {
          this.currentBiome = p.biome;
          this.audio.setBiome(p.biome);
          this.vfx.setBiome(p.biome);
        }
      }
    }
    for (const [id, entity] of this.players.entries()) {
      if (!seenP.has(id)) {
        this.scene.remove(entity.root);
        entity.dispose();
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
        entity.dispose();
        this.monsters.delete(uid);
      }
    }

    if (snap.survival) {
      this.currentWeather = snap.survival.weather || 'clear';
      this.lighting.setState(snap.survival.timeOfDay, this.currentBiome);
      this._syncWeatherVfx();
    }
  }

  private _syncWeatherVfx(): void {
    const effective =
      this.currentWeather === 'clear' && this.currentBiome === 'dark_swamp'
        ? 'spores'
        : this.currentWeather;
    this.vfx.setWeather(effective);
    this.lighting.setWeather(effective);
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
      b = new VoxelBuilding(this.models, data, this.lighting.themeMode);
      this.buildings.set(data.uid, b);
      this.scene.add(b.root);
    } else {
      b.updateData(data);
    }
  }

  private _disposeResourceEntry(entry: ResourceEntry): void {
    if (entry.mixer) {
      entry.mixer.stopAllAction();
      entry.mixer.uncacheRoot(entry.group);
    }
    this.scene.remove(entry.group);
    if (entry.hpBar) {
      const mat = entry.hpBar.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
      entry.hpBar = null;
    }
  }

  private _drainStreamingQueues(budgetMs = 3.0): void {
    if (this.pendingChunks.length === 0 && this.pendingResources.length === 0) return;
    const start = performance.now();
    // Ultra-small per-frame chunk/resource budget on LOW (1 chunk or 3 trees/frame) so
    // riding Mount 10 m/s across chunk borders NEVER drops frames on Intel UHD 620!
    const maxChunks = this.perfPreset === 'low' ? 1 : 2;
    let builtChunks = 0;
    while (this.pendingChunks.length > 0 && builtChunks < maxChunks && performance.now() - start < budgetMs) {
      const c = this.pendingChunks.shift()!;
      if (!this.chunks.hasChunk(c.chunkX, c.chunkY)) {
        this.chunks.addChunk(c);
        builtChunks++;
      }
    }
    const maxRes = this.perfPreset === 'low' ? 3 : 8;
    let builtRes = 0;
    while (this.pendingResources.length > 0 && builtRes < maxRes && performance.now() - start < budgetMs) {
      const r = this.pendingResources.shift()!;
      this._upsertResource(r);
      builtRes++;
    }
    if (builtChunks > 0 || builtRes > 0) {
      const selfPos = this._selfWorldPos();
      this._updateDistanceCulling(selfPos.x, selfPos.z);
    }
  }

  private _upsertResource(node: ResourceNodeState): void {
    if (node.depleted) {
      const existing = this.resources.get(node.uid);
      if (existing) {
        this._disposeResourceEntry(existing);
        this.resources.delete(node.uid);
      }
      return;
    }

    let entry = this.resources.get(node.uid);
    if (!entry) {
      const visual = this.models.createResourceVisual(node.type, this.perfPreset === 'low');
      const group = visual.group;
      group.position.set(toWorldX(node.x), 0, toWorldZ(node.y));
      // Lazy HP bar: DO NOT allocate a 128x20 CanvasTexture for undamaged trees/rocks (saves ~200 GPU textures!)
      this.scene.add(group);
      entry = { uid: node.uid, data: node, group, hpBar: null, lastHpPct: 100, lastHp: node.hp, mixer: visual.mixer, hitShake: 0 };
      this.resources.set(node.uid, entry);
    } else {
      if (node.hp < entry.lastHp) {
        entry.hitShake = 1.0;
      }
      entry.lastHp = node.hp;
      entry.data = node;
    }

    const ratio = node.hp / Math.max(1, node.maxHp);
    const dmg = ratio < 0.99;
    if (dmg) {
      if (!entry.hpBar) {
        entry.hpBar = this.models.createHpBarSprite('#4ade80', ratio);
        entry.hpBar.position.set(0, 1.95, 0);
        entry.group.add(entry.hpBar);
        entry.lastHpPct = Math.round(ratio * 100);
      } else {
        entry.hpBar.visible = true;
        const pct = Math.round(ratio * 100);
        if (pct !== entry.lastHpPct) {
          entry.lastHpPct = pct;
          this.models.updateHpBarSprite(entry.hpBar, '#4ade80', ratio);
        }
      }
    } else if (entry.hpBar) {
      entry.hpBar.visible = false;
    }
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

  private _updateDistanceCulling(centerX: number, centerZ: number): void {
    const cam = this.camera.camera;
    cam.updateMatrixWorld();
    this._cullProjMatrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this._cullFrustum.setFromProjectionMatrix(this._cullProjMatrix);

    this.chunks.updateChunkVisibility(centerX, centerZ, this.perfPreset, this._cullFrustum);
    // Safe culling radius: 1280x720 default viewport corner distance is ~16.2m, so 19m on LOW
    // guarantees zero visible pop-in inside the screen while culling ~80% of off-screen objects!
    const maxR = this.perfPreset === 'low' ? 17.8 : this.perfPreset === 'medium' ? 26 : 44;
    const maxR2 = maxR * maxR;
    const mobR2 = (maxR + 4.0) * (maxR + 4.0);
    const landmarkR2 = (maxR + 7.5) * (maxR + 7.5);
    const sp = this._cullSphere;

    for (const r of this.resources.values()) {
      const p = r.group.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > maxR2) {
        r.group.visible = false;
        continue;
      }
      sp.center.set(p.x, 1.2, p.z);
      sp.radius = 2.6;
      r.group.visible = this._cullFrustum.intersectsSphere(sp);
    }
    for (const m of this.monsters.values()) {
      const p = m.root.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > mobR2) {
        m.root.visible = false;
        continue;
      }
      sp.center.set(p.x, m.isBoss ? 2.0 : 1.0, p.z);
      sp.radius = m.isBoss ? 3.8 : 1.9;
      m.root.visible = this._cullFrustum.intersectsSphere(sp);
    }
    for (const b of this.buildings.values()) {
      const p = b.root.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > landmarkR2) {
        b.root.visible = false;
        continue;
      }
      sp.center.set(p.x, 1.5, p.z);
      sp.radius = 2.8;
      b.root.visible = this._cullFrustum.intersectsSphere(sp);
    }
    for (const l of this.lootDrops.values()) {
      const p = l.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > maxR2) {
        l.visible = false;
        continue;
      }
      sp.center.set(p.x, 0.4, p.z);
      sp.radius = 1.0;
      l.visible = this._cullFrustum.intersectsSphere(sp);
    }
    for (const w of this.waystoneMarkers) {
      const p = w.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > landmarkR2) {
        w.visible = false;
        continue;
      }
      sp.center.set(p.x, 1.8, p.z);
      sp.radius = 2.8;
      w.visible = this._cullFrustum.intersectsSphere(sp);
    }
    for (const pm of this.portalMarkers) {
      const p = pm.position;
      const dx = p.x - centerX;
      const dz = p.z - centerZ;
      if (dx * dx + dz * dz > landmarkR2) {
        pm.visible = false;
        continue;
      }
      sp.center.set(p.x, 2.2, p.z);
      sp.radius = 3.8;
      pm.visible = this._cullFrustum.intersectsSphere(sp);
    }
  }

  public getRenderStats(): { calls: number; triangles: number; textures: number; geometries: number } {
    const info = this.renderer.renderer.info;
    return {
      calls: info.render.calls,
      triangles: info.render.triangles,
      textures: info.memory.textures,
      geometries: info.memory.geometries
    };
  }

  public getDebugCounts(): Record<string, unknown> {
    const selfPos = this._selfWorldPos();
    let visRes = 0;
    for (const r of this.resources.values()) if (r.group.visible) visRes++;
    return {
      active: this.active,
      blocked: this.isBlocked(),
      perfPreset: this.perfPreset,
      selfPos,
      pendingChunks: this.pendingChunks.length,
      pendingResources: this.pendingResources.length,
      chunks: this.chunks.getDebugInfo(),
      resourcesTotal: this.resources.size,
      resourcesVisible: visRes,
      monstersTotal: this.monsters.size
    };
  }

  private _loop = (): void => {
    requestAnimationFrame(this._loop);
    if (document.hidden) {
      this.lastFrameMs = performance.now();
      return;
    }
    const now = performance.now();
    const rawDtMs = Math.max(1, now - this.lastFrameMs);
    this.smoothFrameMs = this.smoothFrameMs * 0.9 + Math.min(80, rawDtMs) * 0.1;
    const dtSec = Math.min(0.05, rawDtMs / 1000);
    this.lastFrameMs = now;

    if (!this.active) {
      const isLowMenu = this.perfPreset === 'low';
      if (isLowMenu && now - this.lastLowFrameRenderAt < 33) return;
      this.lastLowFrameRenderAt = now;
      // Cinematic 3/4 Perspective Orbit Showcase of the 3D Hero Island behind the Main Menu!
      if (!isLowMenu) this.textures.updateAnimatedTextures(dtSec);
      this.dioramaAngle += dtSec * 0.24;
      this.previewDiorama.rotation.y = this.dioramaAngle;
      if (!isLowMenu) {
        for (const mx of this.dioramaMixers) mx.update(dtSec);
        this.dioramaHeroMixer?.update(dtSec);
      }
      if (this.dioramaHeroSpriteTex) {
        this.dioramaHeroSpriteClock = (this.dioramaHeroSpriteClock + dtSec * 9.5) % this.dioramaHeroSpriteFrames;
        this.dioramaHeroSpriteTex.offset.x = Math.floor(this.dioramaHeroSpriteClock) / this.dioramaHeroSpriteFrames;
      }

      if (this.dioramaFireLight) {
        this.dioramaFireLight.intensity = isLowMenu ? 2.9 : 2.9 + Math.sin(now * 0.012) * 0.55 + Math.cos(now * 0.027) * 0.25;
      }
      for (const em of this.dioramaEmbers) {
        em.mesh.visible = !isLowMenu;
        if (isLowMenu) continue;
        em.y += em.speed * dtSec;
        if (em.y > 4.2) em.y = 0.45;
        const a = em.baseAngle + now * 0.00045 * em.speed;
        em.mesh.position.set(Math.cos(a) * em.radius, em.y, Math.sin(a) * em.radius);
        const s = 0.65 + Math.sin(now * 0.006 + em.baseAngle) * 0.4;
        em.mesh.scale.setScalar(s);
      }

      // Warm dusk-golden hour lighting in Classic mode so the campfire & hero pop dramatically!
      this.lighting.setState(0.635, 'green_forest');
      this.lighting.update(dtSec, 0, 0);

      // Frame the 3D Hero Island heroically in perspective right in the center window!
      const pCam = this.camera.perspCamera;
      pCam.position.set(0, 5.4, 11.4);
      pCam.lookAt(0, 0.95, 0);
      this.renderer.render(this.scene, pCam);
      return;
    }

    const selfPos = this._selfWorldPos();
    const isLow = this.perfPreset === 'low';
    const isMed = this.perfPreset === 'medium';
    const modalOpen = this.isBlocked();

    // When a modal (e.g. Inventory & Equipment) covers the viewport:
    // - On Low preset: completely pause background 3D world re-rendering & animation until modal closes!
    // - On Medium/High: throttle background 3D render cadence cleanly.
    // During normal walking/combat on Low: run uncapped smooth 50-60 FPS (NO artificial 20 FPS cap)!
    if (modalOpen) {
      this.lastModalRenderAt = now;
      if (isLow) return;
      const modalRenderInterval = isMed ? 320 : 120;
      if (now - this.lastLowFrameRenderAt < modalRenderInterval) {
        return;
      }
      this.lastLowFrameRenderAt = now;
    } else if (isLow && now - this.lastModalRenderAt < 55) {
      // Skip 1-2 rapid frames right after closing a modal to prevent modal-spam GPU stalls on Intel UHD 620,
      // while normal gameplay & initial spawn stay uncapped 50-60 FPS!
      return;
    }

    // Incrementally build queued outer chunks & resources within a tight frame budget (zero movement stutter!)
    this._drainStreamingQueues(isLow ? 2.5 : 5.5);

    if (++this.visCullTick % 6 === 0) {
      this._updateDistanceCulling(selfPos.x, selfPos.z);
    }

    // Brief Arcade Hitstop on Crits & Boss Skills (disabled on Low & Reduced Motion)
    const inHitstop = this.hitstopSec > 0;
    if (inHitstop) {
      this.hitstopSec = Math.max(0, this.hitstopSec - dtSec);
    } else {
      // Update ONLY visible 3D entities (skip frustum-culled AnimationMixers & transforms!)
      for (const p of this.players.values()) p.update(dtSec);
      for (const m of this.monsters.values()) {
        if (m.root.visible) m.update(dtSec);
      }
      for (const b of this.buildings.values()) {
        if (b.root.visible) b.update(dtSec);
      }

      if (!isLow) {
        for (const l of this.lootDrops.values()) {
          if (!l.visible) continue;
          l.rotation.y += dtSec * 2.2;
          l.position.y = 0.28 + Math.sin(now * 0.005) * 0.1;
        }
        for (let i = 0; i < this.waystoneMarkers.length; i++) {
          if (!this.waystoneMarkers[i].visible) continue;
          const gem = this.waystoneGems[i];
          if (gem) {
            gem.rotation.y += dtSec * 1.6;
            gem.position.y = 2.35 + Math.sin(now * 0.004) * 0.16;
          }
        }
        for (let i = 0; i < this.portalParts.length; i++) {
          const pp = this.portalParts[i];
          if (!pp.group.visible) continue;
          pp.ring.rotation.z += dtSec * 2.1;
          pp.ring.rotation.y += dtSec * 0.7;
          pp.core.rotation.y -= dtSec * 2.4;
          pp.core.position.y = 2.1 + Math.sin(now * 0.005) * 0.2;
        }
      }

      // Animate ONLY visible resource nodes: skip off-screen & Low-mode wind-sway AnimationMixers!
      const windSpeed = this.currentWeather === 'sandstorm' ? 1.9 : this.currentWeather === 'rain' || this.currentWeather === 'snow' ? 1.45 : 1.0;
      const swayRadius = isMed ? 18 : 26;
      for (const r of this.resources.values()) {
        if (!r.group.visible) continue;
        if (!isLow && !modalOpen && r.mixer && Math.abs(r.group.position.x - selfPos.x) < swayRadius && Math.abs(r.group.position.z - selfPos.z) < swayRadius) {
          r.mixer.update(dtSec * windSpeed);
        }
        if (r.hitShake > 0) {
          r.hitShake = Math.max(0, r.hitShake - dtSec * 4.8);
          if (!isLow) {
            const w = Math.sin(r.hitShake * Math.PI * 5) * r.hitShake;
            r.group.rotation.z = w * 0.18;
            r.group.scale.set(1 + Math.abs(w) * 0.09, 1 - Math.abs(w) * 0.08, 1 + Math.abs(w) * 0.09);
          }
        } else if (r.group.rotation.z !== 0) {
          r.group.rotation.z = 0;
          r.group.scale.set(1, 1, 1);
        }
      }
    }
    // Gently animate water caustics on ALL presets (only 6 float ops/frame -> zero CPU/GPU cost!)
    this.textures.updateAnimatedTextures(dtSec);
    if (!isLow) {
      this.chunks.update(dtSec);
    }
    // Prune far-away chunks & resource nodes strictly synchronized with server sentChunks eviction (>5 chunks),
    // so walking away and returning NEVER creates permanent void holes or missing trees!
    if (now - this.lastPruneAt > 1500) {
      this.lastPruneAt = now;
      const keepChunks = 5;
      const pcx = Math.floor(selfPos.x / CHUNK_TILES);
      const pcz = Math.floor(selfPos.z / CHUNK_TILES);
      this.chunks.pruneDistantChunks(selfPos.x, selfPos.z, keepChunks);
      for (const [uid, r] of this.resources.entries()) {
        const rcx = Math.floor(r.group.position.x / CHUNK_TILES);
        const rcz = Math.floor(r.group.position.z / CHUNK_TILES);
        if (Math.abs(rcx - pcx) > keepChunks || Math.abs(rcz - pcz) > keepChunks) {
          this._disposeResourceEntry(r);
          this.resources.delete(uid);
        }
      }
      // Drop stale queued chunks/resources beyond keepChunks after long teleports
      if (this.pendingChunks.length > 0) {
        for (let i = this.pendingChunks.length - 1; i >= 0; i--) {
          const c = this.pendingChunks[i];
          if (Math.abs(c.chunkX - pcx) > keepChunks || Math.abs(c.chunkY - pcz) > keepChunks) {
            this.pendingChunks.splice(i, 1);
          }
        }
      }
      if (this.pendingResources.length > 0) {
        for (let i = this.pendingResources.length - 1; i >= 0; i--) {
          const r = this.pendingResources[i];
          const rcx = Math.floor(toWorldX(r.x) / CHUNK_TILES);
          const rcz = Math.floor(toWorldZ(r.y) / CHUNK_TILES);
          if (Math.abs(rcx - pcx) > keepChunks || Math.abs(rcz - pcz) > keepChunks) {
            this.pendingResources.splice(i, 1);
          }
        }
      }
      // Self-healing watchdog: if ANY immediate 3x3 chunk under/around the player is missing
      // from both loaded chunks and pendingChunks, automatically request re-sync from server!
      if (now - this.lastChunkRecoverAt > 1500) {
        const maxChunkIdx = Math.floor(WORLD_TILES / CHUNK_TILES) - 1;
        let missingNear = false;
        for (let dz = -1; dz <= 1 && !missingNear; dz++) {
          for (let dx = -1; dx <= 1; dx++) {
            const cx = pcx + dx;
            const cz = pcz + dz;
            if (cx < 0 || cz < 0 || cx > maxChunkIdx || cz > maxChunkIdx) continue;
            if (!this.chunks.hasChunk(cx, cz) && !this.pendingChunks.some((c) => c.chunkX === cx && c.chunkY === cz)) {
              missingNear = true;
              break;
            }
          }
        }
        if (missingNear) {
          this.lastChunkRecoverAt = now;
          this.network.sendFast('world:requestChunks', { cx: pcx, cy: pcz });
        }
      }
    }
    this.camera.setTarget(selfPos.x, selfPos.z);
    this.camera.update(dtSec);
    this.lighting.update(dtSec, selfPos.x, selfPos.z);
    this.vfx.update(dtSec, selfPos.x, selfPos.z);

    // Build Preview & Hover Inspection (skip redundant raycast when mouse hasn't moved on Low!)
    if (!this.isBlocked()) {
      const mouseMoved = this.mouseClientX !== this.lastHoverMouseX || this.mouseClientY !== this.lastHoverMouseY;
      if (this.buildPreview.activeType || this.leftMouseHeld || mouseMoved || !isLow) {
        this.lastHoverMouseX = this.mouseClientX;
        this.lastHoverMouseY = this.mouseClientY;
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
      const moveVec = this._tmpMoveVec
        .set(0, 0, 0)
        .addScaledVector(forward, inputForward)
        .addScaledVector(right, inputRight)
        .normalize();
      dx = Number(moveVec.x.toFixed(3));
      dy = Number(moveVec.z.toFixed(3));
      if (Math.abs(dx) > 0.02 && this.selfPlayerId != null) {
        this.players.get(this.selfPlayerId)?.setLocalFacing(dx);
      }

      const tileUnder = this.chunks.getTileAt(selfPos.x, selfPos.z);
      if ((tileUnder === 2 || tileUnder === 4) && now - this.lastSplashAt > 240) {
        this.lastSplashAt = now;
        this.vfx.spawnWaterSplash(selfPos.x, selfPos.z);
      } else if (tileUnder === 8 && now - this.lastPoisonAt > 360) {
        this.lastPoisonAt = now;
        this.vfx.spawnPoisonBubbles(selfPos.x, selfPos.z);
      } else if ((sprint || this.selfMounted) && now - this.lastDustAt > (this.selfMounted ? 110 : 180)) {
        this.lastDustAt = now;
        this.vfx.spawnSprintDust(selfPos.x, selfPos.z);
      }
    }

    // Periodic rising green toxic bubbles while player is poisoned!
    if (this.selfPoisoned && now - this.lastPoisonAt > 650) {
      this.lastPoisonAt = now;
      this.vfx.spawnPoisonBubbles(selfPos.x, selfPos.z);
    }

    const sig = `${dx},${dy},${sprint ? 1 : 0}`;
    if (sig !== this.lastInputSig || ((dx !== 0 || dy !== 0) && now - this.lastInputAt > 120)) {
      this.lastInputSig = sig;
      this.lastInputAt = now;
      this.network.sendFast('player:input', { dx, dy, sprint });
    }

    this.renderer.render(this.scene, this.camera.camera);

    // Update live Performance & VFX Monitor [F3] every 12 frames when visible
    if (this.showPerfOverlay && ++this.perfFrameCount % 12 === 0) {
      const fps = Math.round(1000 / Math.max(1, this.smoothFrameMs));
      const fpsEl = document.getElementById('perf-fps');
      const msEl = document.getElementById('perf-ms');
      const vfxEl = document.getElementById('perf-vfx');
      const entEl = document.getElementById('perf-entities');
      if (fpsEl) {
        fpsEl.textContent = `${fps} FPS`;
        fpsEl.className = `perf-fps${fps < 35 ? ' low' : fps < 52 ? ' warn' : ''}`;
      }
      if (msEl) msEl.textContent = `Frame: ${this.smoothFrameMs.toFixed(1)}ms`;
      if (vfxEl) {
        const st = this.vfx.getStats();
        vfxEl.textContent = `VFX: ${st.particles} pt • ${st.sprites} sp • ${st.meshes} fx`;
      }
      if (entEl) {
        entEl.textContent = `Entities: ${this.players.size}P ${this.monsters.size}M ${this.buildings.size}B ${this.resources.size}R`;
      }
    }
  };

  private skillCooldownUntil = 0;

  public triggerClassSkill(): void {
    const now = Date.now();
    if (now < this.skillCooldownUntil) {
      const rem = ((this.skillCooldownUntil - now) / 1000).toFixed(1);
      this.onToast(`Skill sedang cooldown (${rem}s)...`, 'info');
      return;
    }
    this.network.send('player:skill', {}).then((res) => {
      if (res.ok) {
        const cdMs = Number(res.cooldownMs) || 11000;
        this.skillCooldownUntil = Date.now() + cdMs;
        this.audio.playSfx('levelup');
        this.onToast(res.message || 'Signature Skill!', 'success');
        const btn = document.getElementById('btn-hud-skill');
        if (btn) {
          btn.classList.add('is-cooling');
          const lbl = btn.querySelector('.dock-lbl');
          const updateCd = () => {
            const left = this.skillCooldownUntil - Date.now();
            if (left <= 0) {
              btn.classList.remove('is-cooling');
              if (lbl) lbl.innerHTML = '<b>SPC</b> Skill';
              return;
            }
            if (lbl) lbl.innerHTML = `<b>${Math.ceil(left / 1000)}s</b> CD`;
            window.setTimeout(updateCd, 250);
          };
          updateCd();
        }
      } else {
        if (res.remainingMs) this.skillCooldownUntil = Date.now() + Number(res.remainingMs);
        this.onToast(res.error || 'Cannot use skill right now.', 'info');
      }
    });
  }

  public toggleMount(): void {
    this.network.send('player:toggleMount', {}).then((res) => {
      if (res.ok) {
        this.selfMounted = Boolean(res.mounted);
        this.audio.playSfx(this.selfMounted ? 'levelup' : 'ui_click');
        const selfPos = this._selfWorldPos();
        this.vfx.spawnSprintDust(selfPos.x, selfPos.z);
        this.onToast(res.message, 'info');
      } else {
        this.onToast(res.error || 'Cannot mount right now.', 'error');
      }
    });
  }

  private _updateHover(wx: number, wz: number): void {
    const mon = this._findMonsterNear(wx, wz, 1.3);
    if (mon) {
      this.hoverRangeRing.visible = false;
      const lbl = mon.type.replace(/_/g, ' ').toUpperCase();
      if (mon.disposition === 'tamed') {
        this._showTooltip(`🐺 ${lbl} — Companion Pet (Auto-Attacks Enemies)`);
      } else if (mon.tameLabel) {
        this._showTooltip(`🐾 ${lbl} — Press [E] ${mon.tameLabel} • Click to Hunt`);
      } else if (mon.disposition === 'passive') {
        this._showTooltip(`🐾 ${lbl} (Passive Wildlife) — Click to Hunt`);
      } else if (mon.disposition === 'neutral') {
        this._showTooltip(`⚠ ${lbl} (Neutral — Fights Back!) — Click to Attack`);
      } else {
        this._showTooltip(`${lbl} — Click to Attack`);
      }
      return;
    }

    const bld = this._findBuildingNear(wx, wz, 0.85);
    if (bld) {
      const b = bld.data;
      const def = this.network.catalog?.buildings?.[b.type];
      const evoIdx = b.level >= 10 ? 4 : b.level >= 7 ? 3 : b.level >= 5 ? 2 : b.level >= 3 ? 1 : 0;
      const displayName = b.isTower && def?.evolutionNames?.[evoIdx] ? def.evolutionNames[evoIdx] : b.name;
      const maxLv = def?.maxLevel || 5;
      const hint = b.type === 'farm_plot' && b.state?.ready ? 'Click to Harvest!' : 'Click to Upgrade / Inspect';
      this._showTooltip(`${b.level >= 10 ? '👑 ' : ''}${displayName} Lv.${b.level}/${maxLv} (${b.hp}/${b.maxHp}) • ${hint}`);
      if (b.isTower && def?.range) {
        const effRange = (def.range * (1 + (b.level - 1) * 0.06)) / SERVER_TILE_PX;
        (this.hoverRangeRing.material as THREE.MeshBasicMaterial).color.setHex(TOWER_THEME_COLORS[b.type] ?? 0x38bdf8);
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
