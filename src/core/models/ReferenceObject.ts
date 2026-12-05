import * as THREE from 'three';
import { WorkspaceEntity, RotationAxisMode, ActiveRotationAxis, rotateEntityAroundAxis } from './Entity';

export type ReferenceShape = 'cube' | 'sphere';

export interface ReferenceObjectConfig {
  id?: string;
  name?: string;
  parentId?: string;
  shape?: ReferenceShape;
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
  scale?: THREE.Vector3;
  color?: number;
  rotationAxisMode?: RotationAxisMode;
  customAxisAnchor?: THREE.Vector3;
  customAxisDirection?: THREE.Vector3;
}

export class ReferenceObject implements WorkspaceEntity {
  public readonly kind = 'reference' as const;
  public readonly id: string;
  public name: string;
  public parentId?: string;
  public readonly shape: ReferenceShape;
  public readonly position: THREE.Vector3;
  public readonly rotation: THREE.Euler;
  public readonly scale: THREE.Vector3;
  public readonly color: number;
  public rotationAxisMode: RotationAxisMode;
  public customAxisAnchor: THREE.Vector3;
  public customAxisDirection: THREE.Vector3;

  private readonly updateListeners: Set<() => void> = new Set();

  constructor(config: ReferenceObjectConfig = {}) {
    this.id = config.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    this.shape = config.shape ?? 'cube';
    this.name = config.name ?? (this.shape === 'cube' ? 'Reference Cube' : 'Reference Sphere');
    this.parentId = config.parentId;
    this.position = config.position ? config.position.clone() : new THREE.Vector3(0, 1.0, 2.0);
    this.rotation = config.rotation ? config.rotation.clone() : new THREE.Euler(0, 0, 0);
    this.scale = config.scale ? config.scale.clone() : new THREE.Vector3(1, 1, 1);
    this.color = config.color ?? (this.shape === 'cube' ? 0xf59e0b : 0x10b981);
    this.rotationAxisMode = config.rotationAxisMode ?? 'center';
    this.customAxisAnchor = config.customAxisAnchor ? config.customAxisAnchor.clone() : this.position.clone();
    this.customAxisDirection = config.customAxisDirection ? config.customAxisDirection.clone().normalize() : new THREE.Vector3(0, 1, 0);
  }

  public subscribe(listener: () => void): () => void {
    this.updateListeners.add(listener);
    return () => this.updateListeners.delete(listener);
  }

  public notifyChanged(): void {
    for (const listener of this.updateListeners) {
      listener();
    }
  }

  public setRotationAxisMode(mode: RotationAxisMode): void {
    if (this.rotationAxisMode === mode) return;
    this.rotationAxisMode = mode;
    this.notifyChanged();
  }

  public setCustomRotationAxis(anchor: THREE.Vector3, direction: THREE.Vector3): void {
    this.customAxisAnchor.copy(anchor);
    const norm = direction.clone().normalize();
    if (norm.lengthSq() > 1e-6) {
      this.customAxisDirection.copy(norm);
    }
    this.notifyChanged();
  }

  public getRotationAxis(): ActiveRotationAxis {
    const quat = new THREE.Quaternion().setFromEuler(this.rotation);

    if (this.rotationAxisMode === 'custom') {
      const dir = this.customAxisDirection.clone().normalize();
      if (dir.lengthSq() < 1e-6) dir.set(0, 1, 0);
      return {
        anchor: this.customAxisAnchor.clone(),
        direction: dir,
        isCustom: true,
        mode: 'custom'
      };
    }

    return {
      anchor: this.position.clone(),
      direction: new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize(),
      isCustom: false,
      mode: 'center'
    };
  }

  public rotateAroundAxis(axisPoint: THREE.Vector3, axisDir: THREE.Vector3, angleRadians: number): void {
    rotateEntityAroundAxis(this, axisPoint, axisDir, angleRadians);
  }

  public setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void {
    this.position.copy(position);
    this.rotation.copy(rotation);
    this.scale.copy(scale);
    this.notifyChanged();
  }
}

