import * as THREE from 'three';
import { WorkspaceEntity } from './Entity';

export interface MirrorConfig {
  id?: string;
  name?: string;
  localVertices?: THREE.Vector3[];
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
  scale?: THREE.Vector3;
  zeroThickness?: boolean;
}

/**
 * Pure mathematical representation of a planar mirror.
 * Separated from Three.js scene/rendering objects to support future vertex manipulation,
 * snapping topologies, and virtual chamber reflection trees.
 */
export class Mirror implements WorkspaceEntity {
  public readonly kind = 'mirror' as const;
  public readonly id: string;
  public name: string;
  public localVertices: THREE.Vector3[];
  public readonly position: THREE.Vector3;
  public readonly rotation: THREE.Euler;
  public readonly scale: THREE.Vector3;
  public zeroThickness: boolean;

  private readonly updateListeners: Set<() => void> = new Set();

  constructor(config: MirrorConfig = {}) {
    this.id = config.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `mirror_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    this.name = config.name ?? 'Mirror';

    // Default to a 2x2 meter square centered on local XY plane with normal facing +Z
    this.localVertices = config.localVertices ?? [
      new THREE.Vector3(-1, -1, 0),
      new THREE.Vector3(1, -1, 0),
      new THREE.Vector3(1, 1, 0),
      new THREE.Vector3(-1, 1, 0)
    ];

    this.position = config.position ? config.position.clone() : new THREE.Vector3(0, 1, 0);
    this.rotation = config.rotation ? config.rotation.clone() : new THREE.Euler(0, 0, 0);
    this.scale = config.scale ? config.scale.clone() : new THREE.Vector3(1, 1, 1);
    this.zeroThickness = config.zeroThickness ?? true;
  }

  /**
   * Subscribe to model state mutations.
   */
  public subscribe(listener: () => void): () => void {
    this.updateListeners.add(listener);
    return () => this.updateListeners.delete(listener);
  }

  public notifyChanged(): void {
    for (const listener of this.updateListeners) {
      listener();
    }
  }

  /**
   * Sets zero-thickness state.
   */
  public setZeroThickness(active: boolean): void {
    if (this.zeroThickness === active) return;
    this.zeroThickness = active;
    this.notifyChanged();
  }

  /**
   * Computes the 4x4 affine transformation matrix of the mirror in world coordinates.
   */
  public getMatrix(): THREE.Matrix4 {
    const mat = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(this.rotation);
    mat.compose(this.position, quaternion, this.scale);
    return mat;
  }

  /**
   * Returns vertices in world coordinate space.
   */
  public getWorldVertices(): THREE.Vector3[] {
    const matrix = this.getMatrix();
    return this.localVertices.map((vertex) => vertex.clone().applyMatrix4(matrix));
  }

  /**
   * Computes unit surface normal in world space using Newell's method for arbitrary coplanar polygons.
   */
  public getWorldNormal(): THREE.Vector3 {
    const worldVerts = this.getWorldVertices();
    if (worldVerts.length < 3) {
      return new THREE.Vector3(0, 0, 1);
    }

    const normal = new THREE.Vector3(0, 0, 0);
    const n = worldVerts.length;

    for (let i = 0; i < n; i++) {
      const current = worldVerts[i];
      const next = worldVerts[(i + 1) % n];

      normal.x += (current.y - next.y) * (current.z + next.z);
      normal.y += (current.z - next.z) * (current.x + next.x);
      normal.z += (current.x - next.x) * (current.y + next.y);
    }

    if (normal.lengthSq() < 1e-12) {
      return new THREE.Vector3(0, 0, 1);
    }

    return normal.normalize();
  }

  /**
   * Returns mathematical THREE.Plane corresponding to the mirror's current world state.
   */
  public getPlane(): THREE.Plane {
    const normal = this.getWorldNormal();
    const worldVerts = this.getWorldVertices();
    const coplanarPoint = worldVerts[0] ?? this.position;
    return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, coplanarPoint);
  }

  /**
   * Reflects an arbitrary point in 3D space across the infinite plane of this mirror.
   */
  public reflectPoint(point: THREE.Vector3): THREE.Vector3 {
    const plane = this.getPlane();
    const distance = plane.distanceToPoint(point);
    const normal = plane.normal;
    return point.clone().sub(normal.clone().multiplyScalar(2 * distance));
  }

  /**
   * Returns world coordinate for a single local vertex.
   */
  public getVertexWorldPosition(index: number): THREE.Vector3 {
    if (index < 0 || index >= this.localVertices.length) {
      return this.position.clone();
    }
    const matrix = this.getMatrix();
    return this.localVertices[index].clone().applyMatrix4(matrix);
  }

  /**
   * Checks whether a 3D point is on the reflective (positive normal) side of the mirror.
   */
  public isPointInFront(point: THREE.Vector3): boolean {
    const plane = this.getPlane();
    return plane.distanceToPoint(point) > 0.001;
  }

  /**
   * Adds a new vertex at the midpoint between the last vertex and first vertex.
   */
  public addVertex(customPos?: THREE.Vector3): void {
    if (customPos) {
      this.localVertices.push(customPos.clone());
    } else {
      const n = this.localVertices.length;
      if (n >= 2) {
        const vLast = this.localVertices[n - 1];
        const vFirst = this.localVertices[0];
        const midpoint = new THREE.Vector3().addVectors(vLast, vFirst).multiplyScalar(0.5);
        this.localVertices.push(midpoint);
      } else {
        this.localVertices.push(new THREE.Vector3(0, 0, 0));
      }
    }
    this.notifyChanged();
  }
  public setLocalVertices(newVertices: THREE.Vector3[]): void {
    this.localVertices = newVertices.map((v) => v.clone());
    this.notifyChanged();
  }

  /**
   * Updates a single local vertex by index.
   */
  public updateVertex(index: number, newPosition: THREE.Vector3): void {
    if (index >= 0 && index < this.localVertices.length) {
      this.localVertices[index].copy(newPosition);
      this.notifyChanged();
    }
  }

  /**
   * Converts the mirror into a 3-vertex triangle.
   */
  public convertToTriangle(): void {
    if (this.localVertices.length === 3) return;

    this.localVertices = [
      new THREE.Vector3(-1, -1, 0),
      new THREE.Vector3(1, -1, 0),
      new THREE.Vector3(0, 1, 0)
    ];
    this.notifyChanged();
  }

  /**
   * Resets the mirror into a 4-vertex centered square.
   */
  public resetToSquare(size = 2): void {
    const half = size / 2;
    this.localVertices = [
      new THREE.Vector3(-half, -half, 0),
      new THREE.Vector3(half, -half, 0),
      new THREE.Vector3(half, half, 0),
      new THREE.Vector3(-half, half, 0)
    ];
    this.notifyChanged();
  }

  /**
   * Synchronizes mirror transform state from external source.
   */
  public setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void {
    this.position.copy(position);
    this.rotation.copy(rotation);
    this.scale.copy(scale);
    this.notifyChanged();
  }
}
