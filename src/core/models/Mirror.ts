import * as THREE from 'three';
import { WorkspaceEntity, RotationAxisMode, ActiveRotationAxis, rotateEntityAroundAxis } from './Entity';

export type HingeAxis = 'center' | 'left' | 'right';
export type MirrorShapePreset = 'square' | 'triangle' | 'equilateral' | 'pentagon' | 'hexagon' | 'octagon' | 'circle';

export function buildMirrorShapeVertices(shape: MirrorShapePreset, radius = 1.2): THREE.Vector3[] {
  if (shape === 'square') {
    return [
      new THREE.Vector3(-1, -1, 0),
      new THREE.Vector3(1, -1, 0),
      new THREE.Vector3(1, 1, 0),
      new THREE.Vector3(-1, 1, 0)
    ];
  }
  if (shape === 'triangle') {
    return [
      new THREE.Vector3(-1, -1, 0),
      new THREE.Vector3(1, -1, 0),
      new THREE.Vector3(-1, 1, 0)
    ];
  }
  const sides =
    shape === 'equilateral'
      ? 3
      : shape === 'pentagon'
        ? 5
        : shape === 'hexagon'
          ? 6
          : shape === 'octagon'
            ? 8
            : 24;
  const startAngle = sides % 2 === 1 ? Math.PI * 0.5 : Math.PI * 0.5 - Math.PI / sides;
  const verts: THREE.Vector3[] = [];
  for (let i = 0; i < sides; i++) {
    const theta = startAngle + (i * 2 * Math.PI) / sides;
    verts.push(new THREE.Vector3(Math.cos(theta) * radius, Math.sin(theta) * radius, 0));
  }
  return verts;
}

export interface MirrorConfig {
  id?: string;
  name?: string;
  localVertices?: THREE.Vector3[];
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
  scale?: THREE.Vector3;
  zeroThickness?: boolean;
  doubleSided?: boolean;
  hingeAxis?: HingeAxis;
  rotationAxisMode?: RotationAxisMode;
  customAxisAnchor?: THREE.Vector3;
  customAxisDirection?: THREE.Vector3;
  bundleId?: string;
  parentId?: string;
}

export class Mirror implements WorkspaceEntity {
  public readonly kind = 'mirror' as const;
  public readonly id: string;
  public name: string;
  public parentId?: string;
  public localVertices: THREE.Vector3[];
  public verticesVersion = 0;
  public readonly position: THREE.Vector3;
  public readonly rotation: THREE.Euler;
  public readonly scale: THREE.Vector3;
  public zeroThickness: boolean;
  public doubleSided: boolean;
  public hingeAxis: HingeAxis;
  public rotationAxisMode: RotationAxisMode;
  public customAxisAnchor: THREE.Vector3;
  public customAxisDirection: THREE.Vector3;
  public bundleId?: string;

  private readonly updateListeners: Set<() => void> = new Set();

  constructor(config: MirrorConfig = {}) {
    this.id = config.id ?? (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `mirror_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    this.name = config.name ?? 'Mirror';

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
    this.doubleSided = config.doubleSided ?? false;

    if (config.rotationAxisMode) {
      this.rotationAxisMode = config.rotationAxisMode;
      this.hingeAxis = config.rotationAxisMode === 'left_edge' ? 'left' : config.rotationAxisMode === 'right_edge' ? 'right' : 'center';
    } else if (config.hingeAxis && config.hingeAxis !== 'center') {
      this.hingeAxis = config.hingeAxis;
      this.rotationAxisMode = config.hingeAxis === 'left' ? 'left_edge' : 'right_edge';
    } else {
      this.hingeAxis = 'center';
      this.rotationAxisMode = 'center';
    }

    this.customAxisAnchor = config.customAxisAnchor ? config.customAxisAnchor.clone() : this.position.clone();
    this.customAxisDirection = config.customAxisDirection ? config.customAxisDirection.clone().normalize() : new THREE.Vector3(0, 1, 0);
    this.bundleId = config.bundleId;
    this.parentId = config.parentId;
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

  public setZeroThickness(active: boolean): void {
    if (this.zeroThickness === active) return;
    this.zeroThickness = active;
    this.notifyChanged();
  }

  public setDoubleSided(active: boolean): void {
    if (this.doubleSided === active) return;
    this.doubleSided = active;
    this.notifyChanged();
  }

  public setHingeAxis(axis: HingeAxis): void {
    if (this.hingeAxis === axis) return;
    this.hingeAxis = axis;
    this.rotationAxisMode = axis === 'left' ? 'left_edge' : axis === 'right' ? 'right_edge' : 'center';
    if (axis === 'left' || axis === 'right') {
      this.customAxisAnchor.copy(this.getHingeWorldPosition());
      const quat = new THREE.Quaternion().setFromEuler(this.rotation);
      this.customAxisDirection.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize());
    }
    this.notifyChanged();
  }

  public setRotationAxisMode(mode: RotationAxisMode): void {
    if (this.rotationAxisMode === mode) return;
    this.rotationAxisMode = mode;
    this.hingeAxis = mode === 'left_edge' ? 'left' : mode === 'right_edge' ? 'right' : 'center';
    if (mode === 'left_edge' || mode === 'right_edge') {
      this.customAxisAnchor.copy(this.getHingeWorldPosition());
      const quat = new THREE.Quaternion().setFromEuler(this.rotation);
      this.customAxisDirection.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize());
    }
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

  public static readonly STATIC_HALF_WIDTH = 1.0;
  public static readonly STATIC_HALF_HEIGHT = 1.0;

  public getStaticEdgeOffset(): THREE.Vector3 {
    if (this.rotationAxisMode === 'left_edge' || this.hingeAxis === 'left') {
      return new THREE.Vector3(-Mirror.STATIC_HALF_WIDTH * this.scale.x, 0, 0);
    }
    if (this.rotationAxisMode === 'right_edge' || this.hingeAxis === 'right') {
      return new THREE.Vector3(Mirror.STATIC_HALF_WIDTH * this.scale.x, 0, 0);
    }
    return new THREE.Vector3(0, 0, 0);
  }

  public getHingeLocalOffset(): THREE.Vector3 {
    if (this.rotationAxisMode === 'left_edge' || this.hingeAxis === 'left') {
      return new THREE.Vector3(-Mirror.STATIC_HALF_WIDTH, 0, 0);
    }
    if (this.rotationAxisMode === 'right_edge' || this.hingeAxis === 'right') {
      return new THREE.Vector3(Mirror.STATIC_HALF_WIDTH, 0, 0);
    }
    return new THREE.Vector3(0, 0, 0);
  }

  public getHingeWorldPosition(): THREE.Vector3 {
    const edgeOffset = this.getStaticEdgeOffset();
    const quat = new THREE.Quaternion().setFromEuler(this.rotation);
    return this.position.clone().add(edgeOffset.applyQuaternion(quat));
  }

  public getRotationAxis(): ActiveRotationAxis {
    const quat = new THREE.Quaternion().setFromEuler(this.rotation);

    if (this.rotationAxisMode === 'left_edge' || this.rotationAxisMode === 'right_edge') {
      const anchor = this.getHingeWorldPosition();
      this.customAxisAnchor.copy(anchor);
      const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(quat).normalize();
      return { anchor, direction: dir, isCustom: true, mode: this.rotationAxisMode };
    }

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

  public getMatrix(): THREE.Matrix4 {
    const mat = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(this.rotation);
    mat.compose(this.position, quaternion, this.scale);
    return mat;
  }

  public getWorldVertices(): THREE.Vector3[] {
    const matrix = this.getMatrix();
    return this.localVertices.map((vertex) => vertex.clone().applyMatrix4(matrix));
  }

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

  public getPlane(): THREE.Plane {
    const normal = this.getWorldNormal();
    const worldVerts = this.getWorldVertices();
    const coplanarPoint = worldVerts[0] ?? this.position;
    return new THREE.Plane().setFromNormalAndCoplanarPoint(normal, coplanarPoint);
  }

  public reflectPoint(point: THREE.Vector3): THREE.Vector3 {
    const plane = this.getPlane();
    const distance = plane.distanceToPoint(point);
    const normal = plane.normal;
    return point.clone().sub(normal.clone().multiplyScalar(2 * distance));
  }

  public getVertexWorldPosition(index: number): THREE.Vector3 {
    if (index < 0 || index >= this.localVertices.length) {
      return this.position.clone();
    }
    const matrix = this.getMatrix();
    return this.localVertices[index].clone().applyMatrix4(matrix);
  }

  public isPointInFront(point: THREE.Vector3): boolean {
    const plane = this.getPlane();
    return plane.distanceToPoint(point) > 0.001;
  }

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
    this.verticesVersion++;
    this.notifyChanged();
  }

  public setLocalVertices(newVertices: THREE.Vector3[]): void {
    this.localVertices = newVertices.map((v) => v.clone());
    this.verticesVersion++;
    this.notifyChanged();
  }

  public updateVertex(index: number, newPosition: THREE.Vector3): void {
    if (index >= 0 && index < this.localVertices.length) {
      this.localVertices[index].copy(newPosition);
      this.verticesVersion++;
      this.notifyChanged();
    }
  }

  public convertToTriangle(): void {
    if (this.localVertices.length === 3) return;
    this.setLocalVertices(buildMirrorShapeVertices('triangle'));
  }

  public removeLastVertex(): void {
    if (this.localVertices.length <= 3) return;
    this.localVertices.pop();
    this.verticesVersion++;
    this.notifyChanged();
  }

  public setShapePreset(shape: MirrorShapePreset): void {
    this.setLocalVertices(buildMirrorShapeVertices(shape));
  }

  public resetToSquare(size = 2): void {
    const half = size / 2;
    this.localVertices = [
      new THREE.Vector3(-half, -half, 0),
      new THREE.Vector3(half, -half, 0),
      new THREE.Vector3(half, half, 0),
      new THREE.Vector3(-half, half, 0)
    ];
    this.verticesVersion++;
    this.notifyChanged();
  }

  public setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void {
    this.position.copy(position);
    this.rotation.copy(rotation);
    this.scale.copy(scale);
    if (this.rotationAxisMode === 'left_edge' || this.rotationAxisMode === 'right_edge') {
      this.customAxisAnchor.copy(this.getHingeWorldPosition());
    }
    this.notifyChanged();
  }
}
