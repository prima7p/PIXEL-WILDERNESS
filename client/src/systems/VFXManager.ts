import * as THREE from 'three';
import { SERVER_TILE_PX, toWorldX, toWorldZ } from '../core/constants.ts';
import type { TopDownCamera } from '../camera/TopDownCamera.ts';

interface Particle3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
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
  public showDamageNumbers = true;

  private readonly cubeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
  private readonly projGeo = new THREE.BoxGeometry(0.22, 0.22, 0.36);
  private readonly particles: Particle3D[] = [];
  private readonly projectiles: Projectile3D[] = [];
  private readonly rings: RingFX[] = [];
  private readonly lightnings: LightningFX[] = [];

  // 3D Weather system (InstancedMesh capped at 140 drops/flakes!)
  private weatherType = 'clear';
  private readonly weatherCount = 140;
  private readonly weatherMesh: THREE.InstancedMesh;
  private readonly weatherDrops: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
  private readonly weatherMat = new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.6 });
  private readonly dummy = new THREE.Object3D();

  constructor(scene: THREE.Scene, camera: TopDownCamera, domElement: HTMLElement, overlayEl: HTMLElement) {
    this.scene = scene;
    this.camera = camera;
    this.domElement = domElement;
    this.overlayEl = overlayEl;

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
  }

  setWeather(weather: string): void {
    this.weatherType = weather || 'clear';
    const active = ['rain', 'snow', 'sandstorm'].includes(this.weatherType);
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
    }
  }

  spawnPixelBurst(wx: number, wy: number, wz: number, colorHex: number, count = 8, speed = 3.2): void {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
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
      this.spawnPixelBurst(wx, 0.9, wz, 0xfde047, 10, 4.0);
      this.camera.triggerShake(0.22, 0.12);
    } else if (kind === 'player_hurt') {
      this.spawnPixelBurst(wx, 0.9, wz, 0xef4444, 7, 3.2);
      this.camera.triggerShake(0.28, 0.14);
    } else if (kind === 'heal') {
      this.spawnPixelBurst(wx, 0.9, wz, 0x4ade80, 8, 2.5);
    } else {
      this.spawnPixelBurst(wx, 0.8, wz, 0xf87171, 5, 2.8);
    }

    if (!this.showDamageNumbers) return;
    const screen = this.camera.worldToScreen(new THREE.Vector3(wx, 1.55, wz), this.domElement);
    if (!screen.visible) return;

    const colorMap: Record<string, string> = {
      player: '#fef08a',
      crit: '#fb923c',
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

    const el = document.createElement('div');
    el.className = 'floating-dmg';
    el.textContent = `${kind === 'heal' ? '+' : kind === 'crit' ? 'CRIT -' : '-'}${amount}`;
    el.style.left = `${Math.round(screen.x + (Math.random() - 0.5) * 18)}px`;
    el.style.top = `${Math.round(screen.y)}px`;
    el.style.color = colorMap[kind] || '#ffffff';
    this.overlayEl.appendChild(el);
    setTimeout(() => el.remove(), 750);
  }

  spawnLevelUp(serverX: number, serverY: number, level: number): void {
    const wx = toWorldX(serverX);
    const wz = toWorldZ(serverY);
    this.spawnRing(wx, wz, 2.5, 0xfde047);
    this.spawnPixelBurst(wx, 1.0, wz, 0xfde047, 18, 4.5);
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
      p.vy -= 9.5 * dtSec;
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
          this.spawnPixelBurst(pr.to.x, 0.5, pr.to.z, 0xf97316, 12, 4.2);
          this.camera.triggerShake(0.26, 0.14);
        } else if (pr.kind === 'frost') {
          this.spawnRing(pr.to.x, pr.to.z, 0.9, 0x38bdf8);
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

    // 5. 3D Weather particles centered around player
    if (this.weatherMesh.visible) {
      const isSnow = this.weatherType === 'snow';
      const isSand = this.weatherType === 'sandstorm';
      for (let i = 0; i < this.weatherCount; i++) {
        const d = this.weatherDrops[i];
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
        this.dummy.updateMatrix();
        this.weatherMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.weatherMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
