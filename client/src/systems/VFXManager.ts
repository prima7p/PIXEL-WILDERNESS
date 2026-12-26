import * as THREE from 'three';
import { SERVER_TILE_PX, toWorldX, toWorldZ } from '../core/constants.ts';
import type { AssetLoader } from '../core/AssetLoader.ts';
import type { TopDownCamera } from '../camera/TopDownCamera.ts';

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
 * 3D Voxel VFX Manager: capped pixel particle pool, 3D flying projectiles,
 * Tesla chain lightning bolts, expanding explosion/boss AoE rings, 3D Weather
 * (Rain/Snow/Sandstorm), and projected floating Damage Numbers.
 */
export class VFXManager {
  private readonly scene: THREE.Scene;
  private readonly camera: TopDownCamera;
  private readonly domElement: HTMLElement;
  private readonly overlayEl: HTMLElement;
  private readonly assets?: AssetLoader;
  public showDamageNumbers = true;
  public vfxIntensity: 'low' | 'medium' | 'high' = 'medium';
  public reducedMotion = false;

  private readonly cubeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private readonly projGeo = new THREE.BoxGeometry(0.22, 0.22, 0.36);
  private readonly particles: Particle3D[] = [];
  private readonly projectiles: Projectile3D[] = [];
  private readonly rings: RingFX[] = [];
  private readonly lightnings: LightningFX[] = [];
  private readonly spriteFx: SpriteVfxFX[] = [];
  private readonly meshFx: MeshFxItem[] = [];
  private elapsedClock = 0;

  // 3D Weather system (InstancedMesh capped at 140 drops/flakes/spores!)
  private weatherType = 'clear';
  private readonly weatherCount = 140;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherDrops: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
  private readonly weatherMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.6 });

  // Always-alive subtle 3D Biome Ambient Particles (Fireflies / Pollen / Frost / Runes)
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
    const active = ['rain', 'snow', 'sandstorm', 'spores'].includes(this.weatherType);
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
   * Plays an animated 6-frame 64-bit pixel-art VFX sprite sheet (`384x64`)
   * as a crisp NearestFilter billboard in 3D space!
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
    const base = this.assets?.getSpriteTexture(key);
    if (!base) return;
    if (this.spriteFx.length >= 36) {
      const oldest = this.spriteFx.shift()!;
      this.scene.remove(oldest.sprite);
      oldest.tex.dispose();
      oldest.sprite.material.dispose();
    }
    const tex = base.clone();
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(1 / frames, 1);
    tex.offset.set(0, 0);
    tex.needsUpdate = true;

    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthWrite: false
    });
    const sprite = new THREE.Sprite(mat);
    const sz = size * (this.vfxIntensity === 'low' ? 0.82 : this.vfxIntensity === 'high' ? 1.18 : 1.0);
    sprite.position.set(wx, wy, wz);
    sprite.scale.set(sz, sz, 1);
    this.scene.add(sprite);
    this.spriteFx.push({ sprite, tex, elapsed: 0, duration, frames, riseSpeed });
  }

  spawnSprintDust(wx: number, wz: number): void {
    this.spawnPixelBurst(wx, 0.12, wz, 0xd6d3d1, 2, 1.2);
    this.spawnSpriteVfx('vfx_dust', wx, 0.34, wz, 0.9, 0.28, 6, 0.28);
  }

  /**
   * Translucent glowing cyan Shield Bubble sphere around Hero when equipping gear / buffing!
   */
  spawnShieldBubble(wx: number, wz: number): void {
    const geo = new THREE.IcosahedronGeometry(0.95, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wx, 0.95, wz);
    this.scene.add(mesh);
    this.meshFx.push({ mesh, elapsed: 0, duration: 0.78, kind: 'shield' });
    this.spawnRing(wx, wz, 1.45, 0x22d3ee);
  }

  /**
   * Vertical glowing Teleport Light Beam + rising cyan/gold sparkles on Spawn & Respawn!
   */
  spawnTeleportBeam(wx: number, wz: number): void {
    const geo = new THREE.CylinderGeometry(0.55, 0.72, 6.5, 12, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wx, 3.25, wz);
    this.scene.add(mesh);
    this.meshFx.push({ mesh, elapsed: 0, duration: 0.85, kind: 'teleport' });
    this.spawnRing(wx, wz, 2.0, 0xfde047);
    this.spawnPixelBurst(wx, 0.9, wz, 0x38bdf8, 14, 3.8);
  }

  /**
   * Rising charcoal smoke puffs + orange ember sparks for Fireballs, Cannons & Boss Skills!
   */
  spawnSmokeAndSparks(wx: number, wy: number, wz: number): void {
    this.spawnPixelBurst(wx, wy, wz, 0x52525b, 7, 2.0);
    this.spawnPixelBurst(wx, wy + 0.15, wz, 0xf97316, 9, 3.6);
  }

  /**
   * 128-Bit Water Splash VFX (+ Cipratan air): expanding turquoise/white concentric ripples
   * + arcing luminous droplets when walking/splashing in lakes or oases!
   */
  spawnWaterSplash(wx: number, wz: number): void {
    this.spawnRing(wx, wz, 1.15, 0xbae6fd);
    const count = Math.max(3, Math.round(7 * this._intensityScale()));
    const matA = new THREE.MeshBasicMaterial({ color: 0x7dd3fc });
    const matB = new THREE.MeshBasicMaterial({ color: 0xf0f9ff });
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 140) {
        const oldest = this.particles.shift()!;
        this.scene.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.cubeGeo, i % 2 === 0 ? matA : matB);
      mesh.position.set(wx, 0.08, wz);
      this.scene.add(mesh);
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

  /**
   * 128-Bit Poison Bubbles VFX (+ Racun): glowing lime-green toxic bubbles rising smoothly
   * above poisoned heroes, toxic swamp pools, and poison-hit monsters!
   */
  spawnPoisonBubbles(wx: number, wz: number): void {
    const count = Math.max(2, Math.round(5 * this._intensityScale()));
    const matA = new THREE.MeshBasicMaterial({ color: 0xa3e635 });
    const matB = new THREE.MeshBasicMaterial({ color: 0xd9f99d });
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= 140) {
        const oldest = this.particles.shift()!;
        this.scene.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.cubeGeo, i % 2 === 0 ? matA : matB);
      mesh.position.set(wx + (Math.random() - 0.5) * 0.65, 0.55 + Math.random() * 0.4, wz + (Math.random() - 0.5) * 0.65);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vx: (Math.random() - 0.5) * 0.45,
        vy: 1.35 + Math.random() * 0.85,
        vz: (Math.random() - 0.5) * 0.45,
        life: 0.55 + Math.random() * 0.35,
        maxLife: 0.9,
        gravity: -0.6 // floats upward gently like bubbles!
      });
    }
  }

  private _intensityScale(): number {
    return this.vfxIntensity === 'low' ? 0.45 : this.vfxIntensity === 'high' ? 1.6 : 1.0;
  }

  setIntensity(level: 'low' | 'medium' | 'high'): void {
    this.vfxIntensity = level;
    const weatherLimit = level === 'low' ? 50 : level === 'high' ? this.weatherCount : 100;
    const ambientLimit = level === 'low' ? 14 : level === 'high' ? this.ambientCount : 28;
    this.weatherMesh.count = weatherLimit;
    this.ambientMesh.count = ambientLimit;
  }

  getStats(): { particles: number; sprites: number; projectiles: number; meshes: number } {
    return {
      particles: this.particles.length,
      sprites: this.spriteFx.length,
      projectiles: this.projectiles.length,
      meshes: this.meshFx.length + this.rings.length + this.lightnings.length
    };
  }

  /**
   * Studio Checkpoint Test: fire either a single readable effect or a multi-VFX stress burst
   * right around `(wx, wz)` to evaluate visual priority, readability & live FPS!
   */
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
    this.camera.triggerShake(0.28, 0.16);
  }

  spawnPixelBurst(wx: number, wy: number, wz: number, colorHex: number, count = 8, speed = 3.2): void {
    const scaledCount = Math.max(2, Math.round(count * this._intensityScale()));
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < scaledCount; i++) {
      if (this.particles.length >= 140) {
        const oldest = this.particles.shift()!;
        this.scene.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.cubeGeo, mat);
      mesh.position.set(wx, wy, wz);
      this.scene.add(mesh);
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
    const mat = new THREE.MeshBasicMaterial({ color: colorMap[kind] ?? 0xfde68a });
    const mesh = new THREE.Mesh(this.projGeo, mat);
    const from = new THREE.Vector3(toWorldX(fromSx), 1.65, toWorldZ(fromSy));
    const to = new THREE.Vector3(toWorldX(toSx), 0.7, toWorldZ(toSy));
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.scene.add(mesh);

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
    const mat = new THREE.LineBasicMaterial({ color: 0x7dd3fc });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.lightnings.push({ line, life: 0.22 });
    const tail = points[points.length - 1];
    this.spawnSpriteVfx('vfx_lightning', toWorldX(tail.x), 1.15, toWorldZ(tail.y), 1.85, 0.3, 6, 0.2);
  }

  spawnRing(wx: number, wz: number, maxRadius: number, colorHex: number): void {
    const geo = new THREE.RingGeometry(0.75, 1.0, 28);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.78, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(wx, 0.08, wz);
    mesh.scale.set(0.2, 0.2, 1);
    this.scene.add(mesh);
    this.rings.push({ mesh, elapsed: 0, duration: 0.34, maxScale: Math.max(0.8, maxRadius) });
  }

  spawnDamageNumber(serverX: number, serverY: number, amount: number, kind = 'player'): void {
    const wx = toWorldX(serverX);
    const wz = toWorldZ(serverY);

    if (kind === 'gather') this.spawnPixelBurst(wx, 0.7, wz, 0xb88652, 6, 2.8);
    else if (kind === 'crit') {
      this.spawnPixelBurst(wx, 0.9, wz, 0xfde047, 12, 4.3);
      this.spawnSpriteVfx('vfx_slash', wx, 1.05, wz, 2.2, 0.34, 6, 0.35);
      this.camera.triggerShake(0.28, 0.14);
    } else if (kind === 'player_hurt') {
      this.spawnPixelBurst(wx, 0.9, wz, 0xef4444, 7, 3.2);
      this.camera.triggerShake(0.28, 0.14);
    } else if (kind === 'heal') {
      this.spawnPixelBurst(wx, 0.9, wz, 0x4ade80, 10, 2.8);
      this.spawnRing(wx, wz, 1.35, 0x4ade80);
    } else if (kind === 'fire' || kind === 'cannon_tower') {
      this.spawnPixelBurst(wx, 0.85, wz, 0xf97316, 7, 3.3);
      this.spawnSpriteVfx('vfx_fire', wx, 0.95, wz, 1.75, 0.34, 6, 0.4);
    } else if (kind === 'ice_tower') {
      this.spawnPixelBurst(wx, 0.85, wz, 0x7dd3fc, 7, 2.8);
      this.spawnSpriteVfx('vfx_frost', wx, 0.95, wz, 1.65, 0.34, 6, 0.2);
    } else if (kind === 'tesla_tower') {
      this.spawnPixelBurst(wx, 0.9, wz, 0x38bdf8, 6, 3.1);
      this.spawnSpriteVfx('vfx_lightning', wx, 1.05, wz, 1.65, 0.28, 6, 0.2);
    } else if (kind === 'poison') {
      this.spawnPoisonBubbles(wx, wz);
    } else {
      this.spawnPixelBurst(wx, 0.8, wz, 0xf87171, 5, 2.8);
      if (kind === 'player') this.spawnSpriteVfx('vfx_slash', wx, 0.95, wz, 1.45, 0.26, 6, 0.25);
    }

    if (!this.showDamageNumbers) return;
    const screen = this.camera.worldToScreen(new THREE.Vector3(wx, 1.55, wz), this.domElement);
    if (!screen.visible) return;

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
    const el = document.createElement('div');
    el.className = kind === 'crit' ? 'floating-dmg crit' : 'floating-dmg';
    el.textContent = `${prefixMap[kind] ?? '-'}${amount}`;
    el.style.left = `${Math.round(screen.x + (Math.random() - 0.5) * 18)}px`;
    el.style.top = `${Math.round(screen.y)}px`;
    el.style.color = colorMap[kind] || '#ffffff';
    this.overlayEl.appendChild(el);
    setTimeout(() => el.remove(), kind === 'crit' ? 900 : 780);
  }

  spawnLevelUp(serverX: number, serverY: number, level: number): void {
    const wx = toWorldX(serverX);
    const wz = toWorldZ(serverY);
    this.spawnRing(wx, wz, 2.6, 0xfde047);
    this.spawnPixelBurst(wx, 1.0, wz, 0xfde047, 18, 4.5);
    this.spawnSpriteVfx('vfx_levelup', wx, 1.45, wz, 2.65, 0.72, 6, 0.75);
    const screen = this.camera.worldToScreen(new THREE.Vector3(wx, 2.3, wz), this.domElement);
    if (screen.visible) {
      const el = document.createElement('div');
      el.className = 'floating-dmg levelup';
      el.textContent = `LEVEL UP! LV.${level}`;
      el.style.left = `${Math.round(screen.x)}px`;
      el.style.top = `${Math.round(screen.y)}px`;
      this.overlayEl.appendChild(el);
      setTimeout(() => el.remove(), 1400);
    }
  }

  update(dtSec: number, focusX: number, focusZ: number): void {
    this.elapsedClock += dtSec;

    // 1. Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dtSec;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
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

    // 2. Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.elapsed += dtSec;
      const t = Math.min(1, pr.elapsed / pr.duration);
      pr.mesh.position.lerpVectors(pr.from, pr.to, t);
      pr.mesh.position.y += Math.sin(t * Math.PI) * 0.45; // nice 3D arc!
      if (t >= 1) {
        this.scene.remove(pr.mesh);
        if (pr.splashRadius > 0) {
          this.spawnRing(pr.to.x, pr.to.z, pr.splashRadius, pr.kind === 'fireball' ? 0xf97316 : 0xfacc15);
          this.spawnSmokeAndSparks(pr.to.x, 0.55, pr.to.z);
          this.spawnSpriteVfx('vfx_fire', pr.to.x, 0.9, pr.to.z, 2.05, 0.36, 6, 0.4);
          this.camera.triggerShake(0.26, 0.14);
        } else if (pr.kind === 'frost') {
          this.spawnRing(pr.to.x, pr.to.z, 0.9, 0x38bdf8);
          this.spawnSpriteVfx('vfx_frost', pr.to.x, 0.85, pr.to.z, 1.6, 0.34, 6, 0.2);
        }
        this.projectiles.splice(i, 1);
      }
    }

    // 3. Expanding rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.elapsed += dtSec;
      const t = Math.min(1, r.elapsed / r.duration);
      const sc = THREE.MathUtils.lerp(0.25, r.maxScale, t);
      r.mesh.scale.set(sc, sc, 1);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.78;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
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

    // 4b. Animated 64-Bit Billboard Sprite VFX
    for (let i = this.spriteFx.length - 1; i >= 0; i--) {
      const fx = this.spriteFx[i];
      fx.elapsed += dtSec;
      const p = fx.elapsed / fx.duration;
      if (p >= 1) {
        this.scene.remove(fx.sprite);
        fx.tex.dispose();
        fx.sprite.material.dispose();
        this.spriteFx.splice(i, 1);
        continue;
      }
      const frameIdx = Math.min(fx.frames - 1, Math.floor(p * fx.frames));
      fx.tex.offset.x = frameIdx / fx.frames;
      fx.sprite.position.y += fx.riseSpeed * dtSec;
      fx.sprite.material.opacity = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
    }

    // 4c. 3D Shield Bubbles & Teleport Light Beams
    for (let i = this.meshFx.length - 1; i >= 0; i--) {
      const m = this.meshFx[i];
      m.elapsed += dtSec;
      const p = m.elapsed / m.duration;
      if (p >= 1) {
        this.scene.remove(m.mesh);
        m.mesh.geometry.dispose();
        (m.mesh.material as THREE.Material).dispose();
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

    // 5. 3D Weather particles centered around player (Rain, Snow, Sandstorm, Swamp Spores)
    if (this.weatherMesh.visible) {
      const isSnow = this.weatherType === 'snow';
      const isSand = this.weatherType === 'sandstorm';
      const isSpores = this.weatherType === 'spores';
      for (let i = 0; i < this.weatherCount; i++) {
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

    // 6. Always-alive subtle Biome Ambient Fireflies / Motes floating around the player
    for (let i = 0; i < this.ambientCount; i++) {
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
