import * as THREE from 'three';
import { BIOME_FOG_COLORS } from '../core/constants.ts';

/**
 * Dynamic 3D Lighting & Fog Controller.
 * Drives Ambient + Hemisphere + Directional Sun/Moon light (with lightweight shadow map
 * following the player), personal Night Lantern PointLight, and smooth Biome/Day-Night Fog.
 */
export class LightingController {
  private readonly scene: THREE.Scene;
  private readonly ambient: THREE.AmbientLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly sun: THREE.DirectionalLight;
  private readonly playerLantern: THREE.PointLight;
  private readonly fog: THREE.Fog;

  private currentBiome = 'green_forest';
  private timeOfDay = 0.3;
  private readonly skyColor = new THREE.Color(0x7cb8d8);
  private readonly targetSkyColor = new THREE.Color(0x7cb8d8);

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.ambient = new THREE.AmbientLight(0xffffff, 0.58);
    this.hemi = new THREE.HemisphereLight(0xbbe4ff, 0x3a5233, 0.55);

    this.sun = new THREE.DirectionalLight(0xfff5db, 1.25);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 65;
    const d = 18;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0012;

    this.playerLantern = new THREE.PointLight(0xffd27d, 0, 9.5, 1.6);
    this.playerLantern.position.set(80, 1.8, 80);

    this.fog = new THREE.Fog(0x7cb8d8, 28, 62);
    this.scene.fog = this.fog;
    this.scene.background = this.skyColor;

    this.scene.add(this.ambient, this.hemi, this.sun, this.sun.target, this.playerLantern);
  }

  setState(timeOfDay: number, biome: string): void {
    this.timeOfDay = timeOfDay;
    this.currentBiome = biome || 'green_forest';
  }

  update(dtSec: number, focusX: number, focusZ: number): void {
    const t = this.timeOfDay;
    const isNight = t >= 0.72 || t < 0.20;
    const isDusk = t >= 0.64 && t < 0.72;
    const isDawn = t >= 0.20 && t < 0.28;
    const isDungeon = this.currentBiome === 'ancient_dungeon';

    let nightFactor = 0;
    if (isNight) nightFactor = 1;
    else if (isDusk) nightFactor = (t - 0.64) / 0.08;
    else if (isDawn) nightFactor = 1 - (t - 0.20) / 0.08;
    if (isDungeon) nightFactor = Math.max(nightFactor, 0.78);

    // Move sun/moon along an arc above the player so shadows stay crisp!
    const angle = (t - 0.25) * Math.PI * 2;
    const sunX = focusX + Math.cos(angle) * 18;
    const sunY = Math.max(12, Math.abs(Math.sin(angle)) * 22 + 10);
    const sunZ = focusZ + 12;
    this.sun.position.set(sunX, sunY, sunZ);
    this.sun.target.position.set(focusX, 0, focusZ);
    this.sun.target.updateMatrixWorld();

    // Blend light intensities
    this.sun.intensity = THREE.MathUtils.lerp(1.25, 0.36, nightFactor);
    this.sun.color.setHex(isDusk ? 0xff9f59 : nightFactor > 0.6 ? 0x8bb4ff : 0xfff6dc);
    this.ambient.intensity = THREE.MathUtils.lerp(0.56, 0.22, nightFactor);
    this.hemi.intensity = THREE.MathUtils.lerp(0.55, 0.2, nightFactor);

    // Player lantern activates softly at dusk/night or in dungeon
    this.playerLantern.position.set(focusX, 1.8, focusZ);
    this.playerLantern.intensity = nightFactor * 2.1;

    // Smooth Sky & Fog transition per biome + time of day
    const dayFogHex = BIOME_FOG_COLORS[this.currentBiome] ?? 0x7cb8d8;
    const nightFogColor = new THREE.Color(isDungeon ? 0x120d1d : 0x0b1228);
    this.targetSkyColor.setHex(dayFogHex).lerp(nightFogColor, nightFactor * 0.88);
    if (isDusk) {
      this.targetSkyColor.lerp(new THREE.Color(0xc26138), 0.35);
    }

    this.skyColor.lerp(this.targetSkyColor, Math.min(1, dtSec * 3.5));
    this.fog.color.copy(this.skyColor);
    this.fog.near = this.currentBiome === 'dark_swamp' ? 20 : 28;
    this.fog.far = this.currentBiome === 'dark_swamp' ? 46 : 64;
  }
}
