import * as THREE from 'three';
import { WorkspaceEntity, RotationAxisMode, ActiveRotationAxis, rotateEntityAroundAxis } from './Entity';

export type MirrorGroupTemplateType = 'wedge' | 'cone' | 'custom';
export type TemplateAdjustMode = 'symmetric' | 'anchored';

export const WEDGE_MIN_ANGLE = 15;
export const WEDGE_MAX_ANGLE = 175;
export const CONE_MIN_ANGLE = 62;
export const CONE_MAX_ANGLE = 170;

const Y_AXIS = new THREE.Vector3(0, 1, 0);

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
  adjustMode?: TemplateAdjustMode;
  wedgeCenterAngleRad?: number;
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
 * with inward-facing reflective normals enclosing `angleDeg`, rotated around Y
 * by `centerAngleRad`.
 */
export function computeWedgeMirrorSpecs(
  angleDeg: number,
  width = 2.0,
  centerAngleRad = 0
): ChildLocalSpec[] {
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

  const leftPos = new THREE.Vector3(-halfW * sinA, 0, halfW * cosA).applyAxisAngle(Y_AXIS, centerAngleRad);
  const leftSpec: ChildLocalSpec = {
    name: 'Mirror A',
    position: leftPos,
    rotation: new THREE.Euler(0, Math.PI * 0.5 - alpha + centerAngleRad, 0),
    scale: new THREE.Vector3(1, 1, 1),
    localVertices: squareVerts()
  };

  const rightPos = new THREE.Vector3(halfW * sinA, 0, halfW * cosA).applyAxisAngle(Y_AXIS, centerAngleRad);
  const rightSpec: ChildLocalSpec = {
    name: 'Mirror B',
    position: rightPos,
    rotation: new THREE.Euler(0, alpha - Math.PI * 0.5 + centerAngleRad, 0),
    scale: new THREE.Vector3(1, 1, 1),
    localVertices: squareVerts()
  };

  return [leftSpec, rightSpec];
}

/**
 * Computes local transforms and 3-vertex congruent isosceles triangular faces
 * for three mirror planes meeting at the apex (0,0,0) with equal pairwise dihedral
 * angle `angleDeg` (60 < angleDeg < 180) and an open equilateral-triangle front aperture.
 */
export function computeConeMirrorSpecs(
  angleDeg: number,
  adjustMode: TemplateAdjustMode = 'symmetric',
  edgeLength = 2.0
): ChildLocalSpec[] {
  const clamped = Math.max(CONE_MIN_ANGLE, Math.min(CONE_MAX_ANGLE, angleDeg));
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

  if (adjustMode === 'anchored') {
    // Rotate the triad so Face 1 sits flat on y = 0 with normal (0, 1, 0)
    // and the Face 1-2 intersection edge aligns with +X (1, 0, 0).
    const n0 = normals[0];
    const r01Init = makeIntersectionRay(normals[0], normals[1], normals[2]);
    const bSrcX = r01Init.clone().normalize();
    const bSrcY = n0.clone().normalize();
    const bSrcZ = bSrcX.clone().cross(bSrcY).normalize();
    const srcMat = new THREE.Matrix4().makeBasis(bSrcX, bSrcY, bSrcZ);
    const invSrcMat = srcMat.clone().invert();
    for (const n of normals) {
      n.applyMatrix4(invSrcMat).normalize();
    }
  }

  return buildTrihedralSpecsFromNormals(normals, edgeLength);
}

function makeIntersectionRay(na: THREE.Vector3, nb: THREE.Vector3, oppositeN: THREE.Vector3): THREE.Vector3 {
  const ray = na.clone().cross(nb);
  if (ray.lengthSq() < 1e-10) {
    return new THREE.Vector3(1, 0, 0);
  }
  ray.normalize();
  if (ray.dot(oppositeN) < 0) {
    ray.negate();
  }
  return ray;
}

function buildTrihedralSpecsFromNormals(normals: THREE.Vector3[], edgeLength: number): ChildLocalSpec[] {
  const r12 = makeIntersectionRay(normals[0], normals[1], normals[2]);
  const r23 = makeIntersectionRay(normals[1], normals[2], normals[0]);
  const r31 = makeIntersectionRay(normals[2], normals[0], normals[1]);

  const rayPairs: Array<[THREE.Vector3, THREE.Vector3]> = [
    [r31, r12],
    [r12, r23],
    [r23, r31]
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
    const v2 = v.clone().multiplyScalar(edgeLength);

    const center = u.clone().add(v).multiplyScalar(edgeLength / 3);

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
      projectLocal(v2)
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

export function computeCoxeterTrihedralSpecs(
  anglesDeg: [number, number, number],
  edgeLength = 2.4
): { specs: ChildLocalSpec[]; inwardAxis: THREE.Vector3 } {
  const g12 = -Math.cos(THREE.MathUtils.degToRad(anglesDeg[0]));
  const g13 = -Math.cos(THREE.MathUtils.degToRad(anglesDeg[1]));
  const g23 = -Math.cos(THREE.MathUtils.degToRad(anglesDeg[2]));

  const n1 = new THREE.Vector3(1, 0, 0);
  const n2y = Math.sqrt(Math.max(0, 1 - g12 * g12));
  const n2 = new THREE.Vector3(g12, n2y, 0);
  const n3y = n2y > 1e-8 ? (g23 - g12 * g13) / n2y : 0;
  const n3z = Math.sqrt(Math.max(0, 1 - g13 * g13 - n3y * n3y));
  const n3 = new THREE.Vector3(g13, n3y, n3z);

  const rawAxis = n1.clone().add(n2).add(n3).normalize();
  const targetAxis = new THREE.Vector3(1, 1, 1).normalize();
  const alignQuat = new THREE.Quaternion().setFromUnitVectors(rawAxis, targetAxis);

  const normals = [n1, n2, n3].map((n) => n.applyQuaternion(alignQuat).normalize());
  const inwardAxis = normals[0].clone().add(normals[1]).add(normals[2]).normalize();

  return {
    specs: buildTrihedralSpecsFromNormals(normals, edgeLength),
    inwardAxis
  };
}

export class MirrorGroup implements WorkspaceEntity {
  public readonly kind = 'group' as const;
  public readonly id: string;
  public name: string;
  public readonly templateType: MirrorGroupTemplateType;
  public dihedralAngleDeg: number;
  public adjustMode: TemplateAdjustMode;
  public wedgeCenterAngleRad: number;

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
      (config.templateType === 'wedge'
        ? '2-Mirror Wedge'
        : config.templateType === 'cone'
          ? '3-Mirror Cone'
          : 'Custom Group');

    const defaultAngle = config.templateType === 'wedge' ? 60 : 90;
    this.dihedralAngleDeg = this.clampAngle(config.dihedralAngleDeg ?? defaultAngle);
    this.adjustMode = config.adjustMode ?? 'symmetric';
    this.wedgeCenterAngleRad = config.wedgeCenterAngleRad ?? 0;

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
    if (this.templateType === 'cone') {
      return Math.max(CONE_MIN_ANGLE, Math.min(CONE_MAX_ANGLE, angleDeg));
    }
    return angleDeg;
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
