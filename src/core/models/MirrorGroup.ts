import * as THREE from 'three';
import { WorkspaceEntity, RotationAxisMode, ActiveRotationAxis, rotateEntityAroundAxis } from './Entity';

export type MirrorGroupTemplateType = 'wedge' | 'corner';

export const WEDGE_MIN_ANGLE = 15;
export const WEDGE_MAX_ANGLE = 175;
export const CORNER_MIN_ANGLE = 65;
export const CORNER_MAX_ANGLE = 170;

export interface ChildLocalTransform {
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
}

export interface ChildLocalSpec extends ChildLocalTransform {
  localVertices?: THREE.Vector3[];
  name: string;
}

export interface MirrorGroupConfig {
  id?: string;
  name?: string;
  templateType: MirrorGroupTemplateType;
  dihedralAngleDeg?: number;
  position?: THREE.Vector3;
  rotation?: THREE.Euler;
  scale?: THREE.Vector3;
  childIds?: string[];
  childLocalTransforms?: Map<string, ChildLocalTransform>;
  rotationAxisMode?: RotationAxisMode;
  customAxisAnchor?: THREE.Vector3;
  customAxisDirection?: THREE.Vector3;
}

/**
 * Computes local transforms for two mirror planes meeting along the group Y-axis
 * with inward-facing reflective normals enclosing `angleDeg`.
 */
export function computeWedgeMirrorSpecs(angleDeg: number, width = 2.0): ChildLocalSpec[] {
  const clamped = Math.max(WEDGE_MIN_ANGLE, Math.min(WEDGE_MAX_ANGLE, angleDeg));
  const alpha = ((clamped * Math.PI) / 180) * 0.5;
  const halfW = width * 0.5;

  const sinA = Math.sin(alpha);
  const cosA = Math.cos(alpha);

  const squareVerts = () => [
    new THREE.Vector3(-halfW, -1, 0),
    new THREE.Vector3(halfW, -1, 0),
    new THREE.Vector3(halfW, 1, 0),
    new THREE.Vector3(-halfW, 1, 0)
  ];

  // Left wing: extends along (-sin(alpha), 0, cos(alpha)), normal (+cos(alpha), 0, sin(alpha))
  const leftSpec: ChildLocalSpec = {
    name: 'Mirror A',
    position: new THREE.Vector3(-halfW * sinA, 0, halfW * cosA),
    rotation: new THREE.Euler(0, Math.PI * 0.5 - alpha, 0),
    scale: new THREE.Vector3(1, 1, 1),
    localVertices: squareVerts()
  };

  // Right wing: extends along (+sin(alpha), 0, cos(alpha)), normal (-cos(alpha), 0, sin(alpha))
  const rightSpec: ChildLocalSpec = {
    name: 'Mirror B',
    position: new THREE.Vector3(halfW * sinA, 0, halfW * cosA),
    rotation: new THREE.Euler(0, alpha - Math.PI * 0.5, 0),
    scale: new THREE.Vector3(1, 1, 1),
    localVertices: squareVerts()
  };

  return [leftSpec, rightSpec];
}

/**
 * Computes local transforms and rhombus vertices for three mirror planes intersecting
 * at the group origin (apex) with equal pairwise dihedral angles `angleDeg` and
 * inward-facing reflective normals.
 */
export function computeCornerMirrorSpecs(angleDeg: number, edgeLength = 2.0): ChildLocalSpec[] {
  const clamped = Math.max(CORNER_MIN_ANGLE, Math.min(CORNER_MAX_ANGLE, angleDeg));
  const theta = (clamped * Math.PI) / 180;

  const axis = new THREE.Vector3(1, 1, 1).normalize();
  const e1 = new THREE.Vector3(-1, 2, -1).normalize();
  const e2 = new THREE.Vector3(-1, 0, 1).normalize();

  const c = Math.sqrt(Math.max(1e-6, (1 - 2 * Math.cos(theta)) / 3));
  const s = Math.sqrt(Math.max(0, 1 - c * c));

  const normals: THREE.Vector3[] = [];
  for (let k = 0; k < 3; k++) {
    const psi = (2 * Math.PI * k) / 3;
    const n = axis
      .clone()
      .multiplyScalar(c)
      .addScaledVector(e1, s * Math.cos(psi))
      .addScaledVector(e2, s * Math.sin(psi))
      .normalize();
    normals.push(n);
  }

  const makeRay = (na: THREE.Vector3, nb: THREE.Vector3, oppositeN: THREE.Vector3): THREE.Vector3 => {
    const ray = na.clone().cross(nb).normalize();
    if (ray.dot(oppositeN) < 0) {
      ray.negate();
    }
    return ray;
  };

  const r12 = makeRay(normals[1], normals[2], normals[0]);
  const r20 = makeRay(normals[2], normals[0], normals[1]);
  const r01 = makeRay(normals[0], normals[1], normals[2]);

  const rayPairs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [r20, r01],
    [r01, r12],
    [r12, r20]
  ];

  const specs: ChildLocalSpec[] = [];

  for (let i = 0; i < 3; i++) {
    const ni = normals[i];
    let u = rayPairs[i][0].clone();
    let v = rayPairs[i][1].clone();

    if (u.clone().cross(v).dot(ni) < 0) {
      const tmp = u;
      u = v;
      v = tmp;
    }

    const v0 = new THREE.Vector3(0, 0, 0);
    const v1 = u.clone().multiplyScalar(edgeLength);
    const v2 = u.clone().add(v).multiplyScalar(edgeLength);
    const v3 = v.clone().multiplyScalar(edgeLength);

    const center = u.clone().add(v).multiplyScalar(edgeLength * 0.5);

    const bz = ni.clone().normalize();
    const bx = u.clone().normalize();
    const by = bz.clone().cross(bx).normalize();

    const basisMat = new THREE.Matrix4().makeBasis(bx, by, bz);
    const euler = new THREE.Euler().setFromRotationMatrix(basisMat, 'XYZ');

    const projectLocal = (worldPt: THREE.Vector3): THREE.Vector3 => {
      const rel = worldPt.clone().sub(center);
      return new THREE.Vector3(rel.dot(bx), rel.dot(by), 0);
    };

    const localVertices = [
      projectLocal(v0),
      projectLocal(v1),
      projectLocal(v2),
      projectLocal(v3)
    ];

    specs.push({
      name: `Face ${i + 1}`,
      position: center,
      rotation: euler,
      scale: new THREE.Vector3(1, 1, 1),
      localVertices
    });
  }

  return specs;
}

export class MirrorGroup implements WorkspaceEntity {
  public readonly kind = 'group' as const;
  public readonly id: string;
  public name: string;
  public readonly templateType: MirrorGroupTemplateType;
  public dihedralAngleDeg: number;

  public readonly position: THREE.Vector3;
  public readonly rotation: THREE.Euler;
  public readonly scale: THREE.Vector3;

  public childIds: string[];
  public childLocalTransforms: Map<string, ChildLocalTransform>;

  public rotationAxisMode: RotationAxisMode;
  public customAxisAnchor: THREE.Vector3;
  public customAxisDirection: THREE.Vector3;

  private readonly updateListeners: Set<() => void> = new Set();

  constructor(config: MirrorGroupConfig) {
    this.id =
      config.id ??
      (typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `group_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    this.templateType = config.templateType;
    this.name =
      config.name ??
      (config.templateType === 'wedge' ? '2-Mirror Wedge' : '3-Mirror Corner');

    const defaultAngle = config.templateType === 'wedge' ? 60 : 90;
    this.dihedralAngleDeg = this.clampAngle(config.dihedralAngleDeg ?? defaultAngle);

    this.position = config.position ? config.position.clone() : new THREE.Vector3(0, 1, 0);
    this.rotation = config.rotation ? config.rotation.clone() : new THREE.Euler(0, 0, 0);
    this.scale = config.scale ? config.scale.clone() : new THREE.Vector3(1, 1, 1);

    this.childIds = config.childIds ? [...config.childIds] : [];
    this.childLocalTransforms = new Map();
    if (config.childLocalTransforms) {
      for (const [cid, tr] of config.childLocalTransforms.entries()) {
        this.childLocalTransforms.set(cid, {
          position: tr.position.clone(),
          rotation: tr.rotation.clone(),
          scale: tr.scale.clone()
        });
      }
    }

    this.rotationAxisMode = config.rotationAxisMode ?? 'center';
    this.customAxisAnchor = config.customAxisAnchor
      ? config.customAxisAnchor.clone()
      : this.position.clone();
    this.customAxisDirection = config.customAxisDirection
      ? config.customAxisDirection.clone().normalize()
      : new THREE.Vector3(0, 1, 0);
  }

  public clampAngle(angleDeg: number): number {
    if (this.templateType === 'wedge') {
      return Math.max(WEDGE_MIN_ANGLE, Math.min(WEDGE_MAX_ANGLE, angleDeg));
    }
    return Math.max(CORNER_MIN_ANGLE, Math.min(CORNER_MAX_ANGLE, angleDeg));
  }

  public setDihedralAngle(angleDeg: number): void {
    const clamped = this.clampAngle(angleDeg);
    if (Math.abs(this.dihedralAngleDeg - clamped) < 1e-4) return;
    this.dihedralAngleDeg = clamped;
    this.notifyChanged();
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

  public getMatrix(): THREE.Matrix4 {
    const mat = new THREE.Matrix4();
    const quat = new THREE.Quaternion().setFromEuler(this.rotation);
    mat.compose(this.position, quat, this.scale);
    return mat;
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

  public setRotationAxisMode(mode: RotationAxisMode): void {
    const normalized: RotationAxisMode = mode === 'custom' ? 'custom' : 'center';
    if (this.rotationAxisMode === normalized) return;
    this.rotationAxisMode = normalized;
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

  public rotateAroundAxis(axisPoint: THREE.Vector3, axisDir: THREE.Vector3, angleRadians: number): void {
    rotateEntityAroundAxis(this, axisPoint, axisDir, angleRadians);
  }
}
