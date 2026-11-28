import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CameraNavigatorOptions {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  moveSpeed?: number;
  fastMultiplier?: number;
}

export class CameraNavigator {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;

  private readonly moveSpeed: number;
  private readonly fastMultiplier: number;
  private readonly activeKeys = new Set<string>();

  constructor(options: CameraNavigatorOptions) {
    this.camera = options.camera;
    this.controls = options.controls;
    this.moveSpeed = options.moveSpeed ?? 7.0;
    this.fastMultiplier = options.fastMultiplier ?? 2.2;

    this.bindEvents();
  }

  private bindEvents(): void {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  private handleBlur = (): void => {
    this.activeKeys.clear();
  };

  private isTyping(): boolean {
    const active = document.activeElement;
    return active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isTyping()) return;

    const key = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'q', 'e', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
      this.activeKeys.add(key);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    this.activeKeys.delete(key);
  };

  public update(delta: number): void {
    if (this.isTyping()) return;
    if (this.activeKeys.size === 0) return;

    const isFast = this.activeKeys.has('shift');
    const speed = this.moveSpeed * (isFast ? this.fastMultiplier : 1.0) * delta;

    // Exact 3D look direction vector
    const forward3D = new THREE.Vector3();
    this.camera.getWorldDirection(forward3D).normalize();

    // Right vector perpendicular to camera forward and up
    const rightVector = new THREE.Vector3().crossVectors(forward3D, this.camera.up).normalize();

    const moveDir = new THREE.Vector3(0, 0, 0);

    // Forward / Backward along exact 3D camera vector
    if (this.activeKeys.has('w') || this.activeKeys.has('arrowup')) {
      moveDir.add(forward3D);
    }
    if (this.activeKeys.has('s') || this.activeKeys.has('arrowdown')) {
      moveDir.sub(forward3D);
    }

    // Lateral strafe
    if (this.activeKeys.has('d') || this.activeKeys.has('arrowright')) {
      moveDir.add(rightVector);
    }
    if (this.activeKeys.has('a') || this.activeKeys.has('arrowleft')) {
      moveDir.sub(rightVector);
    }

    // Vertical elevation
    if (this.activeKeys.has('e') || this.activeKeys.has(' ')) {
      moveDir.y += 1;
    }
    if (this.activeKeys.has('q')) {
      moveDir.y -= 1;
    }

    if (moveDir.lengthSq() > 0) {
      moveDir.normalize().multiplyScalar(speed);
      this.camera.position.add(moveDir);
      this.controls.target.add(moveDir);
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}
