import * as THREE from 'three';

export type RotationAxisMode = 'center' | 'left_edge' | 'right_edge' | 'custom';

export interface ActiveRotationAxis {
  anchor: THREE.Vector3;
  direction: THREE.Vector3;
  isCustom: boolean;
  mode: RotationAxisMode;
}

export interface WorkspaceEntity {
  readonly id: string;
  name: string;
  readonly kind: 'mirror' | 'reference' | 'group';
  parentId?: string;
  readonly position: THREE.Vector3;
  readonly rotation: THREE.Euler;
  readonly scale: THREE.Vector3;

  rotationAxisMode: RotationAxisMode;
  customAxisAnchor: THREE.Vector3;
  customAxisDirection: THREE.Vector3;

  getRotationAxis(): ActiveRotationAxis;
  setRotationAxisMode(mode: RotationAxisMode): void;
  setCustomRotationAxis(anchor: THREE.Vector3, direction: THREE.Vector3): void;
  rotateAroundAxis(axisPoint: THREE.Vector3, axisDir: THREE.Vector3, angleRadians: number): void;

  subscribe(listener: () => void): () => void;
  notifyChanged(): void;
  setTransform(position: THREE.Vector3, rotation: THREE.Euler, scale: THREE.Vector3): void;
}

/**
 * Rotates an entity around an arbitrary world-space axis line defined by (axisPoint, axisDir)
 * using Rodrigues' rotation formula / matrix conjugation:
 * M' = T(axisPoint) * R(axisDir, angle) * T(-axisPoint) * M
 */
export function rotateEntityAroundAxis(
  entity: WorkspaceEntity,
  axisPoint: THREE.Vector3,
  axisDir: THREE.Vector3,
  angleRadians: number
): void {
  const normAxis = axisDir.clone().normalize();
  if (normAxis.lengthSq() < 1e-6) {
    normAxis.set(0, 1, 0);
  }

  const deltaQuat = new THREE.Quaternion().setFromAxisAngle(normAxis, angleRadians);

  const v = entity.position.clone().sub(axisPoint);
  v.applyQuaternion(deltaQuat);
  const newPosition = axisPoint.clone().add(v);

  const currentQuat = new THREE.Quaternion().setFromEuler(entity.rotation);
  const newQuat = deltaQuat.clone().multiply(currentQuat);
  const newEuler = new THREE.Euler().setFromQuaternion(newQuat, entity.rotation.order);

  entity.position.copy(newPosition);
  entity.rotation.copy(newEuler);
  entity.notifyChanged();
}


