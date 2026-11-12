import * as THREE from 'three';
import { WorkspaceEntity } from './Entity';

export type ReferenceShape = 'cube' | 'sphere';

export interface ReferenceObjectConfig {
  id?: string;
  name?: string;
  shape?: ReferenceShape;
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
  scale?: THREE.Vector3;
  color?: number;
}

export class ReferenceObject implements WorkspaceEntity {
  public readonly kind = 'reference' as const;
  public readonly id: string;
  public name: string;
  public readonly shape: ReferenceShape;
  public readonly position: THREE.Vector3;
  public readonly rotation: THREE.Euler;
  public readonly scale: THREE.Vector3;
  public readonly color: number;

  private readonly updateListeners: Set<() => void> = new Set();

  constructor(config: ReferenceObjectConfig = {}) {
    this.id = config.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `ref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    this.shape = config.shape ?? 'cube';
    this.name = config.name ?? (this.shape === 'cube' ? 'Reference Cube' : 'Reference Sphere');
    this.position = config.position ? config.position.clone() : new THREE.Vector3(0, 1.0, 2.0);
    this.rotation = config.rotation ? config.rotation.clone() : new THREE.Euler(0, 0, 0);
    this.scale = config.scale ? config.scale.clone() : new THREE.Vector3(1, 1, 1);
    this.color = config.color ?? (this.shape === 'cube' ? 0xf59e0b : 0x10b981);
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

  public setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void {
    this.position.copy(position);
    this.rotation.copy(rotation);
    this.scale.copy(scale);
    this.notifyChanged();
  }
}

