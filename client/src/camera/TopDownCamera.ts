import * as THREE from 'three';

/**
 * Orthographic Top-Down 3D Camera with angled voxel perspective,
 * smooth follow damping, zoom clamping, camera-aligned XZ movement axes,
 * and ground-plane raycasting.
 */
export class TopDownCamera {
  public readonly camera: THREE.OrthographicCamera;
  public target = new THREE.Vector3(80, 0, 80);
  private currentLook = new THREE.Vector3(80, 0, 80);

  // Angled top-down 3D offset showing top + front + right voxel faces clearly!
  private readonly offset = new THREE.Vector3(6.5, 22, 16.5);
  private readonly baseFrustumHeight = 15.5;
  private aspect = 1280 / 720;
  public zoom = 1.05;
  private readonly minZoom = 0.65;
  private readonly maxZoom = 2.15;

  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Shake support
  private shakeIntensity = 0;
  private shakeTime = 0;

  constructor(width = 1280, height = 720) {
    this.aspect = width / Math.max(1, height);
    const halfH = this.baseFrustumHeight / 2;
    const halfW = halfH * this.aspect;

    this.camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 140);
    this.camera.zoom = this.zoom;
    this.camera.position.copy(this.currentLook).add(this.offset);
    this.camera.lookAt(this.currentLook);
    this.camera.updateProjectionMatrix();
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    const halfH = this.baseFrustumHeight / 2;
    const halfW = halfH * this.aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
  }

  adjustZoom(deltaY: number): void {
    this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom - deltaY * 0.0009));
    this.camera.zoom = this.zoom;
    this.camera.updateProjectionMatrix();
  }

  snapTo(x: number, z: number): void {
    this.target.set(x, 0, z);
    this.currentLook.set(x, 0, z);
    this.camera.position.copy(this.currentLook).add(this.offset);
    this.camera.lookAt(this.currentLook);
  }

  setTarget(x: number, z: number): void {
    this.target.set(x, 0, z);
  }

  triggerShake(intensity = 0.25, duration = 0.16): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  update(dtSec: number): void {
    // Exponential smoothing for silky non-stiff camera follow
    const smooth = 1 - Math.exp(-8.5 * dtSec);
    this.currentLook.lerp(this.target, smooth);

    let sx = 0;
    let sz = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dtSec);
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sz = (Math.random() - 0.5) * this.shakeIntensity;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }

    this.camera.position.set(
      this.currentLook.x + this.offset.x + sx,
      this.offset.y,
      this.currentLook.z + this.offset.z + sz
    );
    this.camera.lookAt(this.currentLook.x + sx * 0.5, 0, this.currentLook.z + sz * 0.5);
  }

  /**
   * Returns normalized camera-relative forward & right vectors projected onto XZ plane
   * so WASD ALWAYS moves exactly Up/Down/Left/Right on screen (never inverted!).
   */
  getMoveAxesXZ(): { forward: THREE.Vector3; right: THREE.Vector3 } {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP).normalize();
    return { forward, right };
  }

  /**
   * Projects mouse screen coordinates onto the Y=0 voxel ground plane.
   */
  screenToGround(clientX: number, clientY: number, domElement: HTMLElement): THREE.Vector3 | null {
    const rect = domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.groundPlane, out);
  }

  /**
   * Projects a 3D world point to 2D viewport pixel coordinates (for floating damage numbers).
   */
  worldToScreen(pos: THREE.Vector3, domElement: HTMLElement): { x: number; y: number; visible: boolean } {
    const projected = pos.clone().project(this.camera);
    const rect = domElement.getBoundingClientRect();
    return {
      x: (projected.x * 0.5 + 0.5) * rect.width,
      y: (-projected.y * 0.5 + 0.5) * rect.height,
      visible: projected.z < 1 && projected.z > -1
    };
  }
}
