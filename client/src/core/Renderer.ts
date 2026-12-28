import * as THREE from 'three';

/**
 * WebGL baseline renderer with automatic availability check + graceful fallback UI.
 * Optimized for crisp 3D voxel pixel art at 60 FPS on desktop browsers.
 */
export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

export class GameRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly container: HTMLElement;

  constructor(container: HTMLElement) {
    this.container = container;
    if (!isWebGLAvailable()) {
      throw new Error('WEBGL_UNAVAILABLE');
    }

    this.renderer = new THREE.WebGLRenderer({
      antialias: false, // keep crisp pixel edges!
      powerPreference: 'high-performance',
      alpha: false,
      stencil: false
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(container.clientWidth || 1280, container.clientHeight || 720);
    this.renderer.shadowMap.enabled = true;
    // BasicShadowMap gives crisp pixel-art shadow edges and runs ~2x faster than PCFSoft on integrated GPUs!
    this.renderer.shadowMap.type = THREE.BasicShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.imageRendering = 'pixelated';

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);
  }

  private shadowsActive = true;
  private currentPixelRatioCap = 2;

  setShadowsEnabled(enabled: boolean): void {
    if (this.shadowsActive === enabled) return;
    this.shadowsActive = enabled;
    // Toggle autoUpdate instead of renderer.shadowMap.enabled to avoid 800-1000ms GLSL shader recompilation stalls!
    this.renderer.shadowMap.autoUpdate = enabled;
    this.renderer.shadowMap.needsUpdate = true;
  }

  setPixelRatioCap(cap: number): void {
    // Never drop below 1.0 DPR so pixel-art text, name tags & sprites stay razor-sharp!
    const next = Math.min(window.devicePixelRatio || 1, Math.max(1.0, cap));
    if (Math.abs(next - this.currentPixelRatioCap) < 0.02) return;
    this.currentPixelRatioCap = next;
    this.renderer.setPixelRatio(next);
    this.resize();
  }

  resize(): { width: number; height: number } {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    return { width, height };
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.render(scene, camera);
  }

  dispose(): void {
    this.renderer.dispose();
  }
}
