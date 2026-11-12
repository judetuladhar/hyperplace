import * as THREE from 'three';

export interface WorkspaceEntity {
  readonly id: string;
  name: string;
  readonly kind: 'mirror' | 'reference';
  readonly position: THREE.Vector3;
  readonly rotation: THREE.Euler;
  readonly scale: THREE.Vector3;

  subscribe(listener: () => void): () => void;
  notifyChanged(): void;
  setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void;
}

