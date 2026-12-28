import * as THREE from 'three';
import { BIOME_FOG_COLORS } from '../core/constants.ts';

export type VisualThemeMode = 'classic' | 'neon' | 'obsidian' | 'protocol';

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
  private readonly neonCyan: THREE.PointLight;
  private readonly neonMagenta: THREE.PointLight;
  private readonly fog: THREE.Fog;

  private currentBiome = 'green_forest';
  private currentWeather = 'clear';
  private timeOfDay = 0.3;
  public themeMode: VisualThemeMode = 'protocol';
  private readonly skyColor = new THREE.Color(0x7cb8d8);
  private readonly targetSkyColor = new THREE.Color(0x7cb8d8);
  private readonly scratchNightColor = new THREE.Color(0x0b1228);
  private readonly scratchTintColor = new THREE.Color(0xc26138);

  public setWeather(weather: string): void {
    this.currentWeather = weather || 'clear';
  }

  public get neonMode(): boolean {
    return this.themeMode === 'neon';
  }

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.ambient = new THREE.AmbientLight(0xffffff, 0.58);
    this.hemi = new THREE.HemisphereLight(0xbbe4ff, 0x3a5233, 0.55);

    this.sun = new THREE.DirectionalLight(0xfff5db, 1.28);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.width = 1024;
    this.sun.shadow.mapSize.height = 1024;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 68;
    const d = 20;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.0008;

    this.playerLantern = new THREE.PointLight(0xffd27d, 0, 10.5, 1.5);
    this.playerLantern.position.set(512, 1.8, 512);

    // Dual electric rim lights activated in Neon 128-Bit Mode!
    this.neonCyan = new THREE.PointLight(0x22d3ee, 0, 16, 1.3);
    this.neonMagenta = new THREE.PointLight(0xe879f9, 0, 16, 1.3);

    this.fog = new THREE.Fog(0x7cb8d8, 28, 62);
    this.scene.fog = this.fog;
    this.scene.background = this.skyColor;

    this.scene.add(this.ambient, this.hemi, this.sun, this.sun.target, this.playerLantern, this.neonCyan, this.neonMagenta);
  }

  setNeonMode(enabled: boolean): void {
    this.themeMode = enabled ? 'neon' : 'classic';
  }

  private lowSpecMode = false;

  setThemeMode(mode: VisualThemeMode): void {
    this.themeMode = mode;
  }

  setShadowsEnabled(enabled: boolean): void {
    this.sun.castShadow = enabled;
  }

  setLowSpecMode(isLow: boolean): void {
    this.lowSpecMode = isLow;
    if (isLow) {
      this.neonCyan.intensity = 0;
      this.neonMagenta.intensity = 0;
      this.neonCyan.visible = false;
      this.neonMagenta.visible = false;
    } else {
      this.neonCyan.visible = true;
      this.neonMagenta.visible = true;
    }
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

    if (this.themeMode === 'neon') {
      // Dramatic Neon 64-Bit Arcade / Cyber-Arcane Lighting!
      this.sun.intensity = 0.78;
      this.sun.color.setHex(0x8be9fd);
      this.ambient.intensity = 0.42;
      this.ambient.color.setHex(0x8b5cf6);
      this.hemi.intensity = 0.52;
      this.hemi.color.setHex(0x38bdf8);
      this.hemi.groundColor.setHex(0x3b0764);

      this.playerLantern.position.set(focusX, 1.8, focusZ);
      this.playerLantern.intensity = 1.6;
      this.playerLantern.color.setHex(0x38bdf8);

      if (!this.lowSpecMode) {
        this.neonCyan.color.setHex(0x22d3ee);
        this.neonCyan.position.set(focusX - 4.5, 3.2, focusZ + 3.5);
        this.neonCyan.intensity = 2.6;
        this.neonMagenta.color.setHex(0xe879f9);
        this.neonMagenta.position.set(focusX + 4.5, 3.2, focusZ - 3.5);
        this.neonMagenta.intensity = 2.4;
      }

      this.targetSkyColor.setHex(0x0d0a24);
      this.skyColor.lerp(this.targetSkyColor, Math.min(1, dtSec * 4.5));
      this.fog.color.copy(this.skyColor);
      this.fog.near = 18;
      this.fog.far = 52;
      return;
    }

    if (this.themeMode === 'obsidian') {
      // Dark Dungeon Boss Raid Atmosphere (Violet Rim + Molten Ember Torchlight!)
      this.sun.intensity = 0.65;
      this.sun.color.setHex(0xfb923c);
      this.ambient.intensity = 0.36;
      this.ambient.color.setHex(0x7e22ce);
      this.hemi.intensity = 0.45;
      this.hemi.color.setHex(0xa855f7);
      this.hemi.groundColor.setHex(0x1f0c18);

      this.playerLantern.position.set(focusX, 1.8, focusZ);
      this.playerLantern.intensity = 2.2;
      this.playerLantern.color.setHex(0xf97316);

      if (!this.lowSpecMode) {
        this.neonCyan.color.setHex(0xa855f7);
        this.neonCyan.position.set(focusX - 4.5, 3.4, focusZ + 3.0);
        this.neonCyan.intensity = 2.3;
        this.neonMagenta.color.setHex(0xf97316);
        this.neonMagenta.position.set(focusX + 4.5, 2.8, focusZ - 3.0);
        this.neonMagenta.intensity = 2.1;
      }

      this.targetSkyColor.setHex(0x130a1e);
      this.skyColor.lerp(this.targetSkyColor, Math.min(1, dtSec * 4.5));
      this.fog.color.copy(this.skyColor);
      this.fog.near = 16;
      this.fog.far = 48;
      return;
    }

    // Stylized 3D Fantasy Clean Daylight/Night Lighting (vibrant sunlit highlights + cool sky bounce!)
    this.ambient.color.setHex(isDawn ? 0xfff1d6 : isDusk ? 0xffcaa6 : nightFactor > 0.6 ? 0x6b82b8 : 0xffffff);
    this.hemi.color.setHex(isDawn ? 0xffe8c2 : isDusk ? 0xffb380 : nightFactor > 0.6 ? 0x4f6db3 : 0xd6f3ff);
    this.hemi.groundColor.setHex(nightFactor > 0.6 ? 0x1a2638 : 0x487a46);
    this.playerLantern.color.setHex(0xffd27d);
    if (this.themeMode === 'protocol' && !this.lowSpecMode && nightFactor > 0.45) {
      // Subtle cool tactical rim light at night for crisp silhouette readability
      this.neonCyan.color.setHex(0x38bdf8);
      this.neonCyan.position.set(focusX - 5.0, 3.6, focusZ + 3.5);
      this.neonCyan.intensity = (nightFactor - 0.45) * 1.1;
      this.neonMagenta.intensity = 0;
    } else {
      this.neonCyan.intensity = 0;
      this.neonMagenta.intensity = 0;
    }

    // Blend light intensities (crisp warm golden sun by day, luminous silver-blue moonlight by night)
    this.sun.intensity = THREE.MathUtils.lerp(1.46, 0.56, nightFactor);
    this.sun.color.setHex(isDusk ? 0xff9e54 : isDawn ? 0xffe3a8 : nightFactor > 0.6 ? 0x93c5fd : 0xfff9e6);
    this.ambient.intensity = THREE.MathUtils.lerp(0.68, 0.34, nightFactor);
    this.hemi.intensity = THREE.MathUtils.lerp(0.72, 0.32, nightFactor);

    // Player lantern activates softly at dusk/night or in dungeon
    this.playerLantern.position.set(focusX, 1.85, focusZ);
    this.playerLantern.intensity = nightFactor * 2.75;

    // Smooth Sky & Fog transition per biome + time of day + weather (reused scratch colors)
    const dayFogHex = BIOME_FOG_COLORS[this.currentBiome] ?? 0x8fd3f4;
    this.scratchNightColor.setHex(isDungeon ? 0x161026 : 0x101c3a);
    this.targetSkyColor.setHex(dayFogHex).lerp(this.scratchNightColor, nightFactor * 0.84);
    if (isDusk) {
      this.scratchTintColor.setHex(0xd47144);
      this.targetSkyColor.lerp(this.scratchTintColor, 0.32);
    } else if (isDawn) {
      this.scratchTintColor.setHex(0xf2be85);
      this.targetSkyColor.lerp(this.scratchTintColor, 0.22);
    }
    if (this.currentWeather === 'fog') {
      this.scratchTintColor.setHex(0x9fb3c4);
      this.targetSkyColor.lerp(this.scratchTintColor, 0.45);
    }

    this.skyColor.lerp(this.targetSkyColor, Math.min(1, dtSec * 3.5));
    this.fog.color.copy(this.skyColor);
    const isFoggy = this.currentWeather === 'fog';
    this.fog.near = isFoggy ? 10 : this.currentBiome === 'dark_swamp' ? 14 : 28;
    this.fog.far = isFoggy ? 28 : this.currentBiome === 'dark_swamp' ? 38 : 64;
  }
}
