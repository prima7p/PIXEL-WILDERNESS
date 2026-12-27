import * as THREE from 'three';

export type CameraMode = 'topdown' | 'orbit';

/**
 * Dual-Mode 3D Voxel Camera supporting:
 * 1. `topdown` — Crisp Orthographic Top-Down 3D (now 360° rotatable!)
 * 2. `orbit`   — Cinematic Third-Person Perspective 3D with free 360° yaw & pitch tilt
 *
 * Keeps camera-relative WASD axes (`getMoveAxesXZ`) and ground-plane raycasting
 * (`screenToGround`) working identically at every angle in both modes.
 */
export class TopDownCamera {
  public readonly orthoCamera: THREE.OrthographicCamera;
  public readonly perspCamera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'topdown';

  public target = new THREE.Vector3(512, 0, 512);
  private currentLook = new THREE.Vector3(512, 0, 512);

  // Spherical orbit parameters (default matches original offset ~(6.5, 22, 16.5))
  private yaw = Math.atan2(6.5, 16.5);
  private targetYaw = Math.atan2(6.5, 16.5);
  private pitch = 0.89; // ~51 deg elevation
  private targetPitch = 0.89;
  private distance = 28.2;
  private targetDistance = 28.2;

  private readonly baseFrustumHeight = 15.5;
  private aspect = 1280 / 720;
  public zoom = 1.05;
  private readonly minZoom = 0.65;
  private readonly maxZoom = 2.15;

  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  // Shake support (disabled completely on Low preset; softened on Reduced Motion)
  public reducedMotion = false;
  public disableShake = false;
  private shakeIntensity = 0;
  private shakeTime = 0;

  constructor(width = 1280, height = 720) {
    this.aspect = width / Math.max(1, height);
    const halfH = this.baseFrustumHeight / 2;
    const halfW = halfH * this.aspect;

    this.orthoCamera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 160);
    this.orthoCamera.zoom = this.zoom;
    this.orthoCamera.updateProjectionMatrix();

    this.perspCamera = new THREE.PerspectiveCamera(48, this.aspect, 0.25, 160);
    this.perspCamera.updateProjectionMatrix();

    this._applyPose(0, 0);
  }

  public get camera(): THREE.Camera {
    return this.mode === 'orbit' ? this.perspCamera : this.orthoCamera;
  }

  public toggleMode(): CameraMode {
    this.setMode(this.mode === 'topdown' ? 'orbit' : 'topdown');
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
    if (mode === 'orbit') {
      // Closer, dramatic third-person voxel perspective
      this.targetPitch = 0.56; // ~32 deg
      this.targetDistance = 13.5;
    } else {
      // Classic angled top-down 3D orthographic view
      this.targetPitch = 0.89; // ~51 deg
      this.targetDistance = 28.2;
    }
  }

  public orbitBy(deltaYaw: number, deltaPitch = 0): void {
    this.targetYaw += deltaYaw;
    this.targetPitch = THREE.MathUtils.clamp(this.targetPitch + deltaPitch, 0.32, 1.24);
  }

  public rotateStep(degrees: number): void {
    this.targetYaw += (degrees * Math.PI) / 180;
  }

  public resetAngle(): void {
    this.targetYaw = Math.atan2(6.5, 16.5);
    this.targetPitch = this.mode === 'orbit' ? 0.56 : 0.89;
    this.targetDistance = this.mode === 'orbit' ? 13.5 : 28.2;
    this.zoom = 1.05;
    this.orthoCamera.zoom = this.zoom;
    this.orthoCamera.updateProjectionMatrix();
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    const halfH = this.baseFrustumHeight / 2;
    const halfW = halfH * this.aspect;
    this.orthoCamera.left = -halfW;
    this.orthoCamera.right = halfW;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.updateProjectionMatrix();

    this.perspCamera.aspect = this.aspect;
    this.perspCamera.updateProjectionMatrix();
  }

  adjustZoom(deltaY: number): void {
    if (this.mode === 'orbit') {
      this.targetDistance = THREE.MathUtils.clamp(this.targetDistance + deltaY * 0.012, 7.0, 26.0);
    } else {
      this.zoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.zoom - deltaY * 0.0009));
      this.orthoCamera.zoom = this.zoom;
      this.orthoCamera.updateProjectionMatrix();
    }
  }

  snapTo(x: number, z: number): void {
    this.target.set(x, 0, z);
    this.currentLook.set(x, 0, z);
    this.yaw = this.targetYaw;
    this.pitch = this.targetPitch;
    this.distance = this.targetDistance;
    this._applyPose(0, 0);
  }

  setTarget(x: number, z: number): void {
    this.target.set(x, 0, z);
  }

  triggerShake(intensity = 0.25, duration = 0.16): void {
    if (this.disableShake) {
      this.shakeIntensity = 0;
      this.shakeTime = 0;
      return;
    }
    const effInt = this.reducedMotion ? intensity * 0.18 : intensity;
    const effDur = this.reducedMotion ? Math.min(duration, 0.06) : duration;
    this.shakeIntensity = Math.max(this.shakeIntensity, effInt);
    this.shakeTime = Math.max(this.shakeTime, effDur);
  }

  private _applyPose(sx: number, sz: number): void {
    const horiz = Math.cos(this.pitch) * this.distance;
    const ox = Math.sin(this.yaw) * horiz;
    const oy = Math.sin(this.pitch) * this.distance;
    const oz = Math.cos(this.yaw) * horiz;

    const lookY = this.mode === 'orbit' ? 0.85 : 0;
    const px = this.currentLook.x + ox + sx;
    const py = oy + lookY;
    const pz = this.currentLook.z + oz + sz;

    this.orthoCamera.position.set(px, py, pz);
    this.orthoCamera.lookAt(this.currentLook.x + sx * 0.5, 0, this.currentLook.z + sz * 0.5);

    this.perspCamera.position.set(px, py, pz);
    this.perspCamera.lookAt(this.currentLook.x + sx * 0.5, lookY, this.currentLook.z + sz * 0.5);
  }

  update(dtSec: number): void {
    const smooth = 1 - Math.exp(-8.5 * dtSec);
    const orbitSmooth = 1 - Math.exp(-12.0 * dtSec);
    this.currentLook.lerp(this.target, smooth);
    this.yaw += (this.targetYaw - this.yaw) * orbitSmooth;
    this.pitch += (this.targetPitch - this.pitch) * orbitSmooth;
    this.distance += (this.targetDistance - this.distance) * orbitSmooth;

    let sx = 0;
    let sz = 0;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dtSec);
      sx = (Math.random() - 0.5) * this.shakeIntensity;
      sz = (Math.random() - 0.5) * this.shakeIntensity;
      if (this.shakeTime <= 0) this.shakeIntensity = 0;
    }

    this._applyPose(sx, sz);
  }

  /**
   * Returns normalized camera-relative forward & right vectors projected onto XZ plane
   * so WASD ALWAYS moves exactly Up/Down/Left/Right on screen at ANY 360° orbit angle!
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
