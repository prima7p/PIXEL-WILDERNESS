import * as THREE from 'three';
import { SERVER_TILE_PX, toWorldX, toWorldZ } from '../core/constants.ts';
import type { AssetLoader } from '../core/AssetLoader.ts';
import type { TopDownCamera } from '../camera/TopDownCamera.ts';

export type PerfPreset = 'low' | 'medium' | 'high';

interface PresetLimits {
  particlesEnabled: boolean;
  glowEnabled: boolean;
  shakeEnabled: boolean;
  maxParticles: number;
  maxSprites: number;
  maxRings: number;
  maxMeshFx: number;
  maxLightnings: number;
  maxWeather: number;
  maxAmbient: number;
  maxDomDmg: number;
  maxBurstsPerFrame: number;
}

const PRESET_LIMITS: Record<PerfPreset, PresetLimits> = {
  low: {
    particlesEnabled: false,
    glowEnabled: false,
    shakeEnabled: false,
    maxParticles: 0,
    maxSprites: 0,
    maxRings: 0,
    maxMeshFx: 0,
    maxLightnings: 2,
    maxWeather: 0,
    maxAmbient: 0,
    maxDomDmg: 6,
    maxBurstsPerFrame: 0
  },
  medium: {
    particlesEnabled: true,
    glowEnabled: true,
    shakeEnabled: true,
    maxParticles: 48,
    maxSprites: 12,
    maxRings: 8,
    maxMeshFx: 6,
    maxLightnings: 4,
    maxWeather: 72,
    maxAmbient: 18,
    maxDomDmg: 14,
    maxBurstsPerFrame: 4
  },
  high: {
    particlesEnabled: true,
    glowEnabled: true,
    shakeEnabled: true,
    maxParticles: 120,
    maxSprites: 28,
    maxRings: 14,
    maxMeshFx: 10,
    maxLightnings: 6,
    maxWeather: 140,
    maxAmbient: 42,
    maxDomDmg: 24,
    maxBurstsPerFrame: 10
  }
};

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity?: number;
}

interface Projectile3D {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  elapsed: number;
  duration: number;
  splashRadius: number;
  kind: string;
}

interface RingFX {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
  maxScale: number;
}

interface LightningFX {
  line: THREE.Line;
  life: number;
}

interface SpriteVfxFX {
  sprite: THREE.Sprite;
  tex: THREE.Texture;
  elapsed: number;
  duration: number;
  frames: number;
  riseSpeed: number;
}

interface MeshFxItem {
  mesh: THREE.Mesh;
  elapsed: number;
  duration: number;
  kind: 'shield' | 'teleport';
}

/**
 * 3D Voxel VFX Manager with Low-Spec Performance & Compatibility presets:
 * - Reuses pooled 3D particle meshes, billboard sprites, rings, and shared geometries/materials
 * - Strictly caps concurrent effects per frame and per preset
 * - Completely disables particles, glow meshes, weather motes, and camera shake on `low`
 */
export class VFXManager {
  private readonly scene: THREE.Scene;
  private readonly camera: TopDownCamera;
  private readonly domElement: HTMLElement;
  private readonly overlayEl: HTMLElement;
  private readonly assets?: AssetLoader;
  public showDamageNumbers = true;
  public vfxIntensity: PerfPreset = 'medium';
  public reducedMotion = false;

  // Shared geometries & cached color materials (zero per-burst geometry/material leaks!)
  private readonly cubeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private readonly projGeo = new THREE.BoxGeometry(0.22, 0.22, 0.36);
  private readonly ringGeo = new THREE.RingGeometry(0.75, 1.0, 24);
  private readonly shieldGeo = new THREE.IcosahedronGeometry(0.95, 1);
  private readonly beamGeo = new THREE.CylinderGeometry(0.55, 0.72, 6.5, 10, 1, true);
  private readonly basicMatCache = new Map<number, THREE.MeshBasicMaterial>();
  private readonly lightningMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc });

  // Reusable object pools (Sprite & Mesh Reuse!)
  private readonly particlePool: THREE.Mesh[] = [];
  private readonly projPool: THREE.Mesh[] = [];
  private readonly ringPool: THREE.Mesh[] = [];
  private readonly spritePool: THREE.Sprite[] = [];
  private readonly shieldPool: THREE.Mesh[] = [];
  private readonly beamPool: THREE.Mesh[] = [];
  private readonly domDmgPool: HTMLDivElement[] = [];

  private readonly particles: Particle3D[] = [];
  private readonly projectiles: Projectile3D[] = [];
  private readonly rings: RingFX[] = [];
  private readonly lightnings: LightningFX[] = [];
  private readonly spriteFx: SpriteVfxFX[] = [];
  private readonly meshFx: MeshFxItem[] = [];
  private readonly activeDomDmg: Array<{ el: HTMLDivElement; remaining: number }> = [];
  private elapsedClock = 0;
  private burstsThisFrame = 0;

  // 3D Weather system (InstancedMesh capped per preset; hidden on Low)
  private weatherType = 'clear';
  private readonly weatherCount = 140;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherDrops: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
  private readonly weatherMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.6 });

  // Biome Ambient Particles (hidden & skipped on Low)
  private readonly ambientCount = 42;
  private readonly ambientMesh: THREE.InstancedMesh;
  private readonly ambientMat = new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.72 });
  private readonly ambientMotes: Array<{ ox: number; oy: number; oz: number; sp: number; ph: number }> = [];
  private readonly dummy = new THREE.Object3D();

  constructor(
    scene: THREE.Scene,
    camera: TopDownCamera,
    domElement: HTMLElement,
    overlayEl: HTMLElement,
    assets?: AssetLoader
  ) {
    this.scene = scene;
    this.camera = camera;
    this.domElement = domElement;
    this.overlayEl = overlayEl;
    this.assets = assets;

    this.weatherMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), this.weatherMat, this.weatherCount);
    this.weatherMesh.frustumCulled = false;
    this.weatherMesh.visible = false;
    for (let i = 0; i < this.weatherCount; i++) {
      this.weatherDrops.push({
        ox: (Math.random() - 0.5) * 28,
        oy: Math.random() * 16,
        oz: (Math.random() - 0.5) * 28,
        speed: 9 + Math.random() * 7
      });
    }
    this.scene.add(this.weatherMesh);

    this.ambientMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.09, 0.09), this.ambientMat, this.ambientCount);
    this.ambientMesh.frustumCulled = false;
    for (let i = 0; i < this.ambientCount; i++) {
      this.ambientMotes.push({
        ox: (Math.random() - 0.5) * 24,
        oy: 0.4 + Math.random() * 4.5,
        oz: (Math.random() - 0.5) * 24,
        sp: 0.25 + Math.random() * 0.45,
        ph: Math.random() * Math.PI * 2
      });
    }
    this.scene.add(this.ambientMesh);
    this.setIntensity(this.vfxIntensity);
  }

  private _limits(): PresetLimits {
    return PRESET_LIMITS[this.vfxIntensity] || PRESET_LIMITS.medium;
  }

  private _getBasicMat(colorHex: number): THREE.MeshBasicMaterial {
    let mat = this.basicMatCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex });
      this.basicMatCache.set(colorHex, mat);
    }
    return mat;
  }

  private _acquireParticleMesh(colorHex: number): THREE.Mesh {
    const mat = this._getBasicMat(colorHex);
    const pooled = this.particlePool.pop();
    if (pooled) {
      pooled.material = mat;
      pooled.scale.setScalar(1);
      pooled.visible = true;
      return pooled;
    }
    const mesh = new THREE.Mesh(this.cubeGeo, mat);
    this.scene.add(mesh);
    return mesh;
  }

  private _releaseParticleMesh(mesh: THREE.Mesh): void {
    mesh.visible = false;
    if (this.particlePool.length < 140) this.particlePool.push(mesh);
    else this.scene.remove(mesh);
  }

  private _acquireProjMesh(colorHex: number): THREE.Mesh {
    const mat = this._getBasicMat(colorHex);
    const pooled = this.projPool.pop();
    if (pooled) {
      pooled.material = mat;
      pooled.visible = true;
      return pooled;
    }
    const mesh = new THREE.Mesh(this.projGeo, mat);
    this.scene.add(mesh);
    return mesh;
  }

  private _releaseProjMesh(mesh: THREE.Mesh): void {
    mesh.visible = false;
    if (this.projPool.length < 40) this.projPool.push(mesh);
    else this.scene.remove(mesh);
  }

  private _acquireRingMesh(colorHex: number): THREE.Mesh {
    const pooled = this.ringPool.pop();
    if (pooled) {
      const mat = pooled.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 0.78;
      pooled.scale.set(0.2, 0.2, 1);
      pooled.visible = true;
      return pooled;
    }
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.rotation.x = -Math.PI / 2;
    this.scene.add(mesh);
    return mesh;
  }

  private _releaseRingMesh(mesh: THREE.Mesh): void {
    mesh.visible = false;
    if (this.ringPool.length < 20) this.ringPool.push(mesh);
    else {
      this.scene.remove(mesh);
      (mesh.material as THREE.Material).dispose();
    }
  }

  private _acquireSprite(tex: THREE.Texture): THREE.Sprite {
    const pooled = this.spritePool.pop();
    if (pooled) {
      const mat = pooled.material as THREE.SpriteMaterial;
      mat.map = tex;
      mat.opacity = 1;
      mat.needsUpdate = true;
      pooled.visible = true;
      return pooled;
    }
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    this.scene.add(sprite);
    return sprite;
  }

  private _releaseSprite(fx: SpriteVfxFX): void {
    fx.sprite.visible = false;
    (fx.sprite.material as THREE.SpriteMaterial).map = null;
    fx.tex.dispose();
    if (this.spritePool.length < 32) this.spritePool.push(fx.sprite);
    else {
      this.scene.remove(fx.sprite);
      fx.sprite.material.dispose();
    }
  }

  private _acquireMeshFx(kind: 'shield' | 'teleport'): THREE.Mesh {
    const pool = kind === 'shield' ? this.shieldPool : this.beamPool;
    const pooled = pool.pop();
    if (pooled) {
      const mat = pooled.material as THREE.MeshBasicMaterial;
      mat.opacity = kind === 'shield' ? 0.42 : 0.55;
      pooled.scale.setScalar(1);
      pooled.rotation.set(0, 0, 0);
      pooled.visible = true;
      return pooled;
    }
    const mat = new THREE.MeshBasicMaterial({
      color: kind === 'shield' ? 0x38bdf8 : 0x22d3ee,
      transparent: true,
      opacity: kind === 'shield' ? 0.42 : 0.55,
      side: kind === 'teleport' ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(kind === 'shield' ? this.shieldGeo : this.beamGeo, mat);
    this.scene.add(mesh);
    return mesh;
  }

  private _releaseMeshFx(item: MeshFxItem): void {
    item.mesh.visible = false;
    const pool = item.kind === 'shield' ? this.shieldPool : this.beamPool;
    if (pool.length < 12) pool.push(item.mesh);
    else {
      this.scene.remove(item.mesh);
      (item.mesh.material as THREE.Material).dispose();
    }
  }

  private _acquireDomDmg(): HTMLDivElement {
    const pooled = this.domDmgPool.pop();
    if (pooled) {
      pooled.style.display = '';
      return pooled;
    }
    const el = document.createElement('div');
    this.overlayEl.appendChild(el);
    return el;
  }

  private _releaseDomDmg(el: HTMLDivElement): void {
    el.style.display = 'none';
    el.className = '';
    if (this.domDmgPool.length < 28) this.domDmgPool.push(el);
    else el.remove();
  }

  setBiome(biome: string): void {
    const map: Record<string, { hex: number; opacity: number }> = {
      green_forest:    { hex: 0xfef08a, opacity: 0.72 },
      snow_mountain:   { hex: 0xe0f2fe, opacity: 0.80 },
      desert:          { hex: 0xfde68a, opacity: 0.65 },
      dark_swamp:      { hex: 0xbef264, opacity: 0.82 },
      ancient_dungeon: { hex: 0xc084fc, opacity: 0.80 }
    };
    const style = map[biome] || map.green_forest;
    this.ambientMat.color.setHex(style.hex);
    this.ambientMat.opacity = style.opacity;
  }

  setWeather(weather: string): void {
    this.weatherType = weather || 'clear';
    const lim = this._limits();
    const active = lim.maxWeather > 0 && ['rain', 'snow', 'sandstorm', 'spores'].includes(this.weatherType);
    this.weatherMesh.visible = active;
    if (this.weatherType === 'rain') {
      this.weatherMat.color.setHex(0x93c5fd);
      this.weatherMat.opacity = 0.58;
    } else if (this.weatherType === 'snow') {
      this.weatherMat.color.setHex(0xf8fafc);
      this.weatherMat.opacity = 0.85;
    } else if (this.weatherType === 'sandstorm') {
      this.weatherMat.color.setHex(0xfbbf24);
      this.weatherMat.opacity = 0.52;
    } else if (this.weatherType === 'spores') {
      this.weatherMat.color.setHex(0xbef264);
      this.weatherMat.opacity = 0.78;
    }
  }

  /**
   * Plays a pooled animated 6-frame 64-bit pixel-art VFX sprite sheet (`384x64`).
   * Disabled completely on `low` preset.
   */
  spawnSpriteVfx(
    key: 'vfx_slash' | 'vfx_fire' | 'vfx_lightning' | 'vfx_frost' | 'vfx_levelup' | 'vfx_dust',
    wx: number,
    wy: number,
    wz: number,
    size = 1.6,
    duration = 0.34,
    frames = 6,
    riseSpeed = 0.3
  ): void {
    const lim = this._limits();
    if (!lim.particlesEnabled || lim.maxSprites <= 0) return;
    const base = this.assets?.getSpriteTexture(key);
    if (!base) return;
    if (this.spriteFx.length >= lim.maxSprites) {
      const oldest = this.spriteFx.shift()!;
      this._releaseSprite(oldest);
    }
    const tex = base.clone();
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1 / frames, 1);
    tex.offset.set(0, 0);
    tex.needsUpdate = true;

    const sprite = this._acquireSprite(tex);
    const sz = size * (this.vfxIntensity === 'high' ? 1.15 : 1.0);
    sprite.position.set(wx, wy, wz);
    sprite.scale.set(sz, sz, 1);
    this.spriteFx.push({ sprite, tex, elapsed: 0, duration, frames, riseSpeed });
  }

  spawnSprintDust(wx: number, wz: number): void {
    if (!this._limits().particlesEnabled) return;
    this.spawnPixelBurst(wx, 0.12, wz, 0xd6d3d1, 2, 1.2);
    this.spawnSpriteVfx('vfx_dust', wx, 0.34, wz, 0.9, 0.28, 6, 0.28);
  }

  /**
   * Translucent glowing cyan Shield Bubble sphere around Hero when equipping gear / buffing!
   * Disabled on `low` (direct stat change + crisp outline used instead!).
   */
  spawnShieldBubble(wx: number, wz: number): void {
    const lim = this._limits();
    if (!lim.glowEnabled || lim.maxMeshFx <= 0) return;
    if (this.meshFx.length >= lim.maxMeshFx) {
      const oldest = this.meshFx.shift()!;
      this._releaseMeshFx(oldest);
    }
    const mesh = this._acquireMeshFx('shield');
    mesh.position.set(wx, 0.95, wz);
    this.meshFx.push({ mesh, elapsed: 0, duration: 0.72, kind: 'shield' });
    this.spawnRing(wx, wz, 1.45, 0x22d3ee);
  }

  /**
   * Vertical glowing Teleport Light Beam on Spawn & Respawn (disabled on `low`).
   */
  spawnTeleportBeam(wx: number, wz: number): void {
    const lim = this._limits();
    if (!lim.glowEnabled || lim.maxMeshFx <= 0) return;
    if (this.meshFx.length >= lim.maxMeshFx) {
      const oldest = this.meshFx.shift()!;
      this._releaseMeshFx(oldest);
    }
    const mesh = this._acquireMeshFx('teleport');
    mesh.position.set(wx, 3.25, wz);
    this.meshFx.push({ mesh, elapsed: 0, duration: 0.85, kind: 'teleport' });
    this.spawnRing(wx, wz, 2.0, 0xfde047);
    this.spawnPixelBurst(wx, 0.9, wz, 0x38bdf8, 12, 3.6);
  }

  spawnSmokeAndSparks(wx: number, wy: number, wz: number): void {
    if (!this._limits().particlesEnabled) return;
    this.spawnPixelBurst(wx, wy, wz, 0x52525b, 6, 2.0);
    this.spawnPixelBurst(wx, wy + 0.15, wz, 0xf97316, 8, 3.4);
  }

  spawnWeaponSlashArc(wx: number, wz: number, yaw: number, colorHex = 0xfef08a): void {
    const lim = this._limits();
    if (!lim.particlesEnabled) return;
    const steps = Math.max(4, Math.round(7 * this._intensityScale()));
    for (let i = 0; i < steps; i++) {
      if (this.particles.length >= lim.maxParticles) {
        const oldest = this.particles.shift()!;
        this._releaseParticleMesh(oldest.mesh);
      }
      const frac = i / Math.max(1, steps - 1);
      const a = yaw - 1.15 + frac * 2.3;
      const r = 1.05 + Math.sin(frac * Math.PI) * 0.35;
      const mesh = this._acquireParticleMesh(i % 2 === 0 ? colorHex : 0xffffff);
      mesh.position.set(wx + Math.sin(a) * r, 0.85, wz + Math.cos(a) * r);
      mesh.scale.setScalar(1.25 - Math.abs(frac - 0.5) * 0.6);
      this.particles.push({
        mesh,
        vx: Math.sin(a) * 2.2,
        vy: 0.4 + Math.random() * 0.6,
        vz: Math.cos(a) * 2.2,
        life: 0.16 + frac * 0.08,
        maxLife: 0.24,
        gravity: 0
      });
    }
  }

  spawnBossDangerZone(wx: number, wz: number, radius: number): void {
    const lim = this._limits();
    if (lim.maxRings <= 0) return;
    this.spawnRing(wx, wz, radius, 0xef4444);
    this.spawnRing(wx, wz, radius * 0.68, 0xfde047);
  }

  spawnWaterSplash(wx: number, wz: number): void {
    const lim = this._limits();
    if (!lim.particlesEnabled) return;
    this.spawnRing(wx, wz, 1.15, 0xbae6fd);
    const count = Math.max(2, Math.round(6 * this._intensityScale()));
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= lim.maxParticles) {
        const oldest = this.particles.shift()!;
        this._releaseParticleMesh(oldest.mesh);
      }
      const mesh = this._acquireParticleMesh(i % 2 === 0 ? 0x7dd3fc : 0xf0f9ff);
      mesh.position.set(wx, 0.08, wz);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 1.8;
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 2.8 + Math.random() * 1.6,
        vz: Math.sin(a) * spd,
        life: 0.36 + Math.random() * 0.18,
        maxLife: 0.54,
        gravity: 11.5
      });
    }
  }

  spawnPoisonBubbles(wx: number, wz: number): void {
    const lim = this._limits();
    if (!lim.particlesEnabled) return;
    const count = Math.max(2, Math.round(4 * this._intensityScale()));
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= lim.maxParticles) {
        const oldest = this.particles.shift()!;
        this._releaseParticleMesh(oldest.mesh);
      }
      const mesh = this._acquireParticleMesh(i % 2 === 0 ? 0xa3e635 : 0xd9f99d);
      mesh.position.set(wx + (Math.random() - 0.5) * 0.65, 0.55 + Math.random() * 0.4, wz + (Math.random() - 0.5) * 0.65);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 1.35 + Math.random() * 0.85,
        vz: (Math.random() - 0.5) * 0.45,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        gravity: -0.6
      });
    }
  }

  private _intensityScale(): number {
    return this.vfxIntensity === 'low' ? 0 : this.vfxIntensity === 'high' ? 1.35 : 0.85;
  }

  setIntensity(level: PerfPreset): void {
    this.vfxIntensity = level;
    const lim = this._limits();
    this.camera.disableShake = !lim.shakeEnabled;

    this.weatherMesh.count = lim.maxWeather;
    this.ambientMesh.count = lim.maxAmbient;
    this.ambientMesh.visible = lim.maxAmbient > 0;
    this.setWeather(this.weatherType);

    // Immediately trim / release excess active VFX so switching to Low drops cost right away
    while (this.particles.length > lim.maxParticles) {
      this._releaseParticleMesh(this.particles.shift()!.mesh);
    }
    while (this.spriteFx.length > lim.maxSprites) {
      this._releaseSprite(this.spriteFx.shift()!);
    }
    while (this.rings.length > lim.maxRings) {
      this._releaseRingMesh(this.rings.shift()!.mesh);
    }
    while (this.meshFx.length > lim.maxMeshFx) {
      this._releaseMeshFx(this.meshFx.shift()!);
    }
  }

  getStats(): { particles: number; sprites: number; projectiles: number; meshes: number; pooled: number } {
    return {
      particles: this.particles.length,
      sprites: this.spriteFx.length,
      projectiles: this.projectiles.length,
      meshes: this.meshFx.length + this.rings.length + this.lightnings.length,
      pooled: this.particlePool.length + this.spritePool.length + this.ringPool.length + this.projPool.length + this.shieldPool.length + this.beamPool.length
    };
  }

  runStudioTest(mode: 'single' | 'multi', wx: number, wz: number): void {
    if (mode === 'single') {
      this.spawnSpriteVfx('vfx_slash', wx + 1.4, 1.05, wz, 2.0, 0.36);
      this.spawnPixelBurst(wx + 1.4, 0.9, wz, 0xfde047, 10, 3.6);
      this.spawnRing(wx + 1.4, wz, 1.35, 0x38bdf8);
      return;
    }
    this.spawnSpriteVfx('vfx_slash', wx + 1.6, 1.0, wz, 2.2, 0.4);
    this.spawnSpriteVfx('vfx_fire', wx - 1.6, 1.0, wz - 0.8, 2.1, 0.45);
    this.spawnSpriteVfx('vfx_frost', wx + 1.4, 1.0, wz + 1.4, 1.9, 0.45);
    this.spawnSpriteVfx('vfx_lightning', wx - 1.2, 1.2, wz + 1.4, 2.0, 0.4);
    this.spawnSpriteVfx('vfx_levelup', wx, 1.4, wz, 2.5, 0.72, 6, 0.65);
    this.spawnShieldBubble(wx, wz);
    this.spawnSmokeAndSparks(wx - 1.6, 0.8, wz - 0.8);
    this.spawnWaterSplash(wx + 1.4, wz - 1.2);
    this.spawnPoisonBubbles(wx - 1.4, wz + 0.6);
    this.spawnRing(wx, wz, 2.5, 0xfde047);
    if (this._limits().shakeEnabled) this.camera.triggerShake(0.28, 0.16);
  }

  spawnPixelBurst(wx: number, wy: number, wz: number, colorHex: number, count = 8, speed = 3.2): void {
    const lim = this._limits();
    if (!lim.particlesEnabled || lim.maxParticles <= 0) return;
    if (this.burstsThisFrame >= lim.maxBurstsPerFrame) return;
    this.burstsThisFrame++;

    const scaledCount = Math.max(2, Math.round(count * this._intensityScale()));
    for (let i = 0; i < scaledCount; i++) {
      if (this.particles.length >= lim.maxParticles) {
        const oldest = this.particles.shift()!;
        this._releaseParticleMesh(oldest.mesh);
      }
      const mesh = this._acquireParticleMesh(colorHex);
      mesh.position.set(wx, wy, wz);
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.particles.push({
        mesh,
        vx: Math.cos(a) * spd,
        vy: 2.2 + Math.random() * 2.5,
        vz: Math.sin(a) * spd,
        life: 0.42 + Math.random() * 0.25,
        maxLife: 0.65
      });
    }
  }

  spawnProjectile(fromSx: number, fromSy: number, toSx: number, toSy: number, kind = 'arrow', splashPx = 0): void {
    const colorMap: Record<string, number> = {
      arrow: 0xfde68a,
      cannonball: 0x1f2937,
      arcane: 0xc084fc,
      frost: 0x38bdf8,
      fireball: 0xf97316
    };
    const mesh = this._acquireProjMesh(colorMap[kind] ?? 0xfde68a);
    const from = new THREE.Vector3(toWorldX(fromSx), 1.65, toWorldZ(fromSy));
    const to = new THREE.Vector3(toWorldX(toSx), 0.7, toWorldZ(toSy));
    mesh.position.copy(from);
    mesh.lookAt(to);

    const dist = from.distanceTo(to);
    this.projectiles.push({
      mesh,
      from,
      to,
      elapsed: 0,
      duration: Math.max(0.11, Math.min(0.35, dist * 0.032)),
      splashRadius: splashPx / SERVER_TILE_PX,
      kind
    });
  }

  spawnChainLightning(points: Array<{ x: number; y: number }>): void {
    if (points.length < 2) return;
    const lim = this._limits();
    if (this.lightnings.length >= lim.maxLightnings) {
      const old = this.lightnings.shift()!;
      this.scene.remove(old.line);
      old.line.geometry.dispose();
    }
    const verts: THREE.Vector3[] = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      verts.push(new THREE.Vector3(toWorldX(p.x), i === 0 ? 2.1 : 0.9, toWorldZ(p.y)));
      if (i < points.length - 1) {
        const n = points[i + 1];
        verts.push(new THREE.Vector3(
          (toWorldX(p.x) + toWorldX(n.x)) / 2 + (Math.random() - 0.5) * 0.45,
          1.35 + (Math.random() - 0.5) * 0.3,
          (toWorldZ(p.y) + toWorldZ(n.y)) / 2 + (Math.random() - 0.5) * 0.45
        ));
      }
    }
    const geo = new THREE.BufferGeometry().setFromPoints(verts);
    const line = new THREE.Line(geo, this.lightningMat);
    this.scene.add(line);
    this.lightnings.push({ line, life: 0.22 });
    const tail = points[points.length - 1];
    this.spawnSpriteVfx('vfx_lightning', toWorldX(tail.x), 1.15, toWorldZ(tail.y), 1.85, 0.3, 6, 0.2);
  }

  spawnRing(wx: number, wz: number, maxRadius: number, colorHex: number): void {
    const lim = this._limits();
    if (!lim.glowEnabled || lim.maxRings <= 0) return;
    if (this.rings.length >= lim.maxRings) {
      const oldest = this.rings.shift()!;
      this._releaseRingMesh(oldest.mesh);
    }
    const mesh = this._acquireRingMesh(colorHex);
    mesh.position.set(wx, 0.08, wz);
    this.rings.push({ mesh, elapsed: 0, duration: 0.34, maxScale: Math.max(0.8, maxRadius) });
  }

  spawnDamageNumber(serverX: number, serverY: number, amount: number, kind = 'player'): void {
    const wx = toWorldX(serverX);
    const wz = toWorldZ(serverY);
    const lim = this._limits();

    if (lim.particlesEnabled) {
      if (kind === 'gather') this.spawnPixelBurst(wx, 0.7, wz, 0xb88652, 6, 2.8);
      else if (kind === 'crit') {
        this.spawnPixelBurst(wx, 0.9, wz, 0xfde047, 10, 4.1);
        this.spawnSpriteVfx('vfx_slash', wx, 1.05, wz, 2.1, 0.34, 6, 0.35);
        if (lim.shakeEnabled) this.camera.triggerShake(0.28, 0.14);
      } else if (kind === 'player_hurt') {
        this.spawnPixelBurst(wx, 0.9, wz, 0xef4444, 6, 3.1);
        if (lim.shakeEnabled) this.camera.triggerShake(0.28, 0.14);
      } else if (kind === 'heal') {
        this.spawnPixelBurst(wx, 0.9, wz, 0x4ade80, 8, 2.6);
        this.spawnRing(wx, wz, 1.35, 0x4ade80);
      } else if (kind === 'fire' || kind === 'cannon_tower') {
        this.spawnPixelBurst(wx, 0.85, wz, 0xf97316, 6, 3.1);
        this.spawnSpriteVfx('vfx_fire', wx, 0.95, wz, 1.7, 0.34, 6, 0.4);
      } else if (kind === 'ice_tower') {
        this.spawnPixelBurst(wx, 0.85, wz, 0x7dd3fc, 6, 2.7);
        this.spawnSpriteVfx('vfx_frost', wx, 0.95, wz, 1.6, 0.34, 6, 0.2);
      } else if (kind === 'tesla_tower') {
        this.spawnPixelBurst(wx, 0.9, wz, 0x38bdf8, 5, 3.0);
        this.spawnSpriteVfx('vfx_lightning', wx, 1.05, wz, 1.6, 0.28, 6, 0.2);
      } else if (kind === 'poison') {
        this.spawnPoisonBubbles(wx, wz);
      } else {
        this.spawnPixelBurst(wx, 0.8, wz, 0xf87171, 5, 2.8);
        if (kind === 'player') this.spawnSpriteVfx('vfx_slash', wx, 0.95, wz, 1.45, 0.26, 6, 0.25);
      }
    }

    if (!this.showDamageNumbers) return;
    const screen = this.camera.worldToScreen(new THREE.Vector3(wx, 1.55, wz), this.domElement);
    if (!screen.visible) return;

    while (this.activeDomDmg.length >= lim.maxDomDmg) {
      const old = this.activeDomDmg.shift()!;
      this._releaseDomDmg(old.el);
    }

    const colorMap: Record<string, string> = {
      player: '#fef08a',
      crit: '#fde047',
      player_hurt: '#ef4444',
      gather: '#86efac',
      heal: '#4ade80',
      fire: '#f97316',
      poison: '#a3e635',
      trap: '#f43f5e',
      cannon_tower: '#fb923c',
      magic_tower: '#d8b4fe',
      ice_tower: '#7dd3fc',
      tesla_tower: '#38bdf8'
    };

    const prefixMap: Record<string, string> = {
      crit: '✦ CRIT -',
      heal: '✚ +',
      gather: '⛏ +',
      fire: '🔥 -',
      cannon_tower: '🔥 -',
      ice_tower: '❄ -',
      tesla_tower: '⚡ -',
      magic_tower: '✧ -',
      poison: '☠ -'
    };
    const el = this._acquireDomDmg();
    el.className = kind === 'crit' ? 'floating-dmg crit' : 'floating-dmg';
    el.textContent = `${prefixMap[kind] ?? '-'}${amount}`;
    el.style.left = `${Math.round(screen.x + (Math.random() - 0.5) * 18)}px`;
    el.style.top = `${Math.round(screen.y)}px`;
    el.style.color = colorMap[kind] || '#ffffff';
    this.activeDomDmg.push({ el, remaining: kind === 'crit' ? 0.9 : 0.78 });
  }

  spawnLevelUp(serverX: number, serverY: number, level: number): void {
    const wx = toWorldX(serverX);
    const wz = toWorldZ(serverY);
    if (this._limits().particlesEnabled) {
      this.spawnRing(wx, wz, 2.6, 0xfde047);
      this.spawnPixelBurst(wx, 1.0, wz, 0xfde047, 16, 4.2);
      this.spawnSpriteVfx('vfx_levelup', wx, 1.45, wz, 2.5, 0.72, 6, 0.75);
    }
    const screen = this.camera.worldToScreen(new THREE.Vector3(wx, 2.3, wz), this.domElement);
    if (screen.visible) {
      const el = this._acquireDomDmg();
      el.className = 'floating-dmg levelup';
      el.textContent = `LEVEL UP! LV.${level}`;
      el.style.left = `${Math.round(screen.x)}px`;
      el.style.top = `${Math.round(screen.y)}px`;
      el.style.color = '#fde047';
      this.activeDomDmg.push({ el, remaining: 1.4 });
    }
  }

  update(dtSec: number, focusX: number, focusZ: number): void {
    this.elapsedClock += dtSec;
    this.burstsThisFrame = 0;

    // 0. Pooled floating damage DOM elements (no setTimeout GC churn)
    for (let i = this.activeDomDmg.length - 1; i >= 0; i--) {
      const item = this.activeDomDmg[i];
      item.remaining -= dtSec;
      if (item.remaining <= 0) {
        this._releaseDomDmg(item.el);
        this.activeDomDmg.splice(i, 1);
      }
    }

    // 1. Pooled Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this._releaseParticleMesh(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dtSec;
      p.mesh.position.y += p.vy * dtSec;
      p.mesh.position.z += p.vz * dtSec;
      p.vy -= (p.gravity ?? 9.5) * dtSec;
      if (p.mesh.position.y < 0.08) p.mesh.position.y = 0.08;
      const s = Math.max(0.1, p.life / p.maxLife);
      p.mesh.scale.setScalar(s);
    }

    // 2. Pooled Projectiles
    const lim = this._limits();
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.elapsed += dtSec;
      const t = Math.min(1, pr.elapsed / pr.duration);
      pr.mesh.position.lerpVectors(pr.from, pr.to, t);
      pr.mesh.position.y += Math.sin(t * Math.PI) * 0.45;
      if (t >= 1) {
        this._releaseProjMesh(pr.mesh);
        if (lim.particlesEnabled) {
          if (pr.splashRadius > 0) {
            this.spawnRing(pr.to.x, pr.to.z, pr.splashRadius, pr.kind === 'fireball' ? 0xf97316 : 0xfacc15);
            this.spawnSmokeAndSparks(pr.to.x, 0.55, pr.to.z);
            this.spawnSpriteVfx('vfx_fire', pr.to.x, 0.9, pr.to.z, 2.05, 0.36, 6, 0.4);
            if (lim.shakeEnabled) this.camera.triggerShake(0.26, 0.14);
          } else if (pr.kind === 'frost') {
            this.spawnRing(pr.to.x, pr.to.z, 0.9, 0x38bdf8);
            this.spawnSpriteVfx('vfx_frost', pr.to.x, 0.85, pr.to.z, 1.6, 0.34, 6, 0.2);
          }
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 3. Pooled Expanding Rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.elapsed += dtSec;
      const t = Math.min(1, r.elapsed / r.duration);
      const sc = THREE.MathUtils.lerp(0.25, r.maxScale, t);
      r.mesh.scale.set(sc, sc, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.78;
      if (t >= 1) {
        this._releaseRingMesh(r.mesh);
        this.rings.splice(i, 1);
      }
    }

    // 4. Tesla lightning lines
    for (let i = this.lightnings.length - 1; i >= 0; i--) {
      const l = this.lightnings[i];
      l.life -= dtSec;
      if (l.life <= 0) {
        this.scene.remove(l.line);
        l.line.geometry.dispose();
        this.lightnings.splice(i, 1);
      }
    }

    // 4b. Pooled Animated 64-Bit Billboard Sprite VFX
    for (let i = this.spriteFx.length - 1; i >= 0; i--) {
      const fx = this.spriteFx[i];
      fx.elapsed += dtSec;
      const p = fx.elapsed / fx.duration;
      if (p >= 1) {
        this._releaseSprite(fx);
        this.spriteFx.splice(i, 1);
        continue;
      }
      const frameIdx = Math.min(fx.frames - 1, Math.floor(p * fx.frames));
      fx.tex.offset.x = frameIdx / fx.frames;
      fx.sprite.position.y += fx.riseSpeed * dtSec;
      fx.sprite.material.opacity = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    }

    // 4c. Pooled 3D Shield Bubbles & Teleport Light Beams
    for (let i = this.meshFx.length - 1; i >= 0; i--) {
      const m = this.meshFx[i];
      m.elapsed += dtSec;
      const p = m.elapsed / m.duration;
      if (p >= 1) {
        this._releaseMeshFx(m);
        this.meshFx.splice(i, 1);
        continue;
      }
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      if (m.kind === 'shield') {
        const sc = 0.85 + p * 0.45;
        m.mesh.scale.setScalar(sc);
        m.mesh.rotation.y += dtSec * 2.4;
        mat.opacity = (1 - p) * 0.44;
      } else {
        const rad = Math.max(0.08, 1 - p * 0.85);
        m.mesh.scale.set(rad, 1 + p * 0.35, rad);
        m.mesh.rotation.y += dtSec * 4.0;
        mat.opacity = (1 - p) * 0.6;
      }
    }

    // 5. 3D Weather particles (skipped completely when Low / hidden!)
    if (this.weatherMesh.visible && lim.maxWeather > 0) {
      const isSnow = this.weatherType === 'snow';
      const isSand = this.weatherType === 'sandstorm';
      const isSpores = this.weatherType === 'spores';
      const count = lim.maxWeather;
      for (let i = 0; i < count; i++) {
        const d = this.weatherDrops[i];
        if (isSpores) {
          d.oy += d.speed * 0.12 * dtSec;
          d.ox += Math.sin(this.elapsedClock * 1.4 + i) * 0.65 * dtSec;
          if (d.oy > 7.5) {
            d.oy = 0.25 + Math.random() * 1.2;
            d.ox = (Math.random() - 0.5) * 26;
            d.oz = (Math.random() - 0.5) * 26;
          }
          this.dummy.position.set(focusX + d.ox, d.oy, focusZ + d.oz);
          this.dummy.scale.set(2.2, 0.38, 2.2);
        } else {
          d.oy -= d.speed * (isSnow ? 0.28 : isSand ? 0.25 : 1.0) * dtSec;
          d.ox -= (isSand ? 14 : isSnow ? 1.5 : 2.2) * dtSec;
          if (d.oy < 0) {
            d.oy = 15 + Math.random() * 4;
            d.ox = (Math.random() - 0.5) * 28;
            d.oz = (Math.random() - 0.5) * 28;
          }
          if (d.ox < -15) d.ox += 30;
          this.dummy.position.set(focusX + d.ox, d.oy, focusZ + d.oz);
          this.dummy.scale.set(isSnow ? 2.0 : isSand ? 3.5 : 1, isSnow ? 0.35 : isSand ? 0.25 : 1, isSnow ? 2.0 : 1);
        }
        this.dummy.updateMatrix();
        this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.weatherMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Biome Ambient Fireflies / Motes (skipped completely on Low!)
    if (this.ambientMesh.visible && lim.maxAmbient > 0) {
      const count = lim.maxAmbient;
      for (let i = 0; i < count; i++) {
        const m = this.ambientMotes[i];
        m.oy += m.sp * dtSec;
        m.ox += Math.sin(this.elapsedClock * 1.1 + m.ph) * 0.45 * dtSec;
        m.oz += Math.cos(this.elapsedClock * 0.9 + m.ph) * 0.35 * dtSec;
        if (m.oy > 5.2) {
          m.oy = 0.25 + Math.random() * 0.6;
          m.ox = (Math.random() - 0.5) * 24;
          m.oz = (Math.random() - 0.5) * 24;
        }
        const pulse = 0.65 + Math.sin(this.elapsedClock * 3.2 + m.ph) * 0.45;
        this.dummy.position.set(focusX + m.ox, m.oy, focusZ + m.oz);
        this.dummy.scale.setScalar(pulse);
        this.dummy.updateMatrix();
        this.ambientMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.ambientMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
