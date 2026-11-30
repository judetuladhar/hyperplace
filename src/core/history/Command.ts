import * as THREE from 'three';
import { WorkspaceState } from '../state/WorkspaceState';
import { WorkspaceEntity, RotationAxisMode } from '../models/Entity';
import { Mirror, HingeAxis } from '../models/Mirror';
import { MirrorGroup, MirrorGroupTemplateType, ChildLocalTransform } from '../models/MirrorGroup';
import { ReferenceObject, ReferenceShape } from '../models/ReferenceObject';

export interface EntitySnapshot {
  id: string;
  kind: 'mirror' | 'reference' | 'group';
  name: string;
  parentId?: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  localVertices?: { x: number; y: number; z: number }[];
  zeroThickness?: boolean;
  hingeAxis?: HingeAxis;
  rotationAxisMode?: RotationAxisMode;
  customAxisAnchor?: { x: number; y: number; z: number };
  customAxisDirection?: { x: number; y: number; z: number };
  shape?: ReferenceShape;
  color?: number;
  templateType?: MirrorGroupTemplateType;
  dihedralAngleDeg?: number;
  childIds?: string[];
  childLocalTransforms?: Array<{
    id: string;
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number };
    scale: { x: number; y: number; z: number };
  }>;
}

export interface TransformSnapshot {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
  localVertices?: { x: number; y: number; z: number }[];
  dihedralAngleDeg?: number;
}

export interface ICommand {
  readonly description: string;
  execute(): void;
  undo(): void;
}

export function captureEntitySnapshot(entity: WorkspaceEntity): EntitySnapshot {
  const base: EntitySnapshot = {
    id: entity.id,
    kind: entity.kind,
    name: entity.name,
    parentId: entity.parentId,
    position: { x: entity.position.x, y: entity.position.y, z: entity.position.z },
    rotation: { x: entity.rotation.x, y: entity.rotation.y, z: entity.rotation.z },
    scale: { x: entity.scale.x, y: entity.scale.y, z: entity.scale.z },
    rotationAxisMode: entity.rotationAxisMode,
    customAxisAnchor: { x: entity.customAxisAnchor.x, y: entity.customAxisAnchor.y, z: entity.customAxisAnchor.z },
    customAxisDirection: { x: entity.customAxisDirection.x, y: entity.customAxisDirection.y, z: entity.customAxisDirection.z }
  };

  if (entity instanceof Mirror) {
    base.localVertices = entity.localVertices.map((v) => ({ x: v.x, y: v.y, z: v.z }));
    base.zeroThickness = entity.zeroThickness;
    base.hingeAxis = entity.hingeAxis;
  } else if (entity instanceof ReferenceObject) {
    base.shape = entity.shape;
    base.color = entity.color;
  } else if (entity instanceof MirrorGroup) {
    base.templateType = entity.templateType;
    base.dihedralAngleDeg = entity.dihedralAngleDeg;
    base.childIds = [...entity.childIds];
    base.childLocalTransforms = Array.from(entity.childLocalTransforms.entries()).map(([id, tr]) => ({
      id,
      position: { x: tr.position.x, y: tr.position.y, z: tr.position.z },
      rotation: { x: tr.rotation.x, y: tr.rotation.y, z: tr.rotation.z },
      scale: { x: tr.scale.x, y: tr.scale.y, z: tr.scale.z }
    }));
  }

  return base;
}

export function captureTransformSnapshot(entity: WorkspaceEntity): TransformSnapshot {
  const snapshot: TransformSnapshot = {
    position: { x: entity.position.x, y: entity.position.y, z: entity.position.z },
    rotation: { x: entity.rotation.x, y: entity.rotation.y, z: entity.rotation.z },
    scale: { x: entity.scale.x, y: entity.scale.y, z: entity.scale.z }
  };

  if (entity instanceof Mirror) {
    snapshot.localVertices = entity.localVertices.map((v) => ({ x: v.x, y: v.y, z: v.z }));
  } else if (entity instanceof MirrorGroup) {
    snapshot.dihedralAngleDeg = entity.dihedralAngleDeg;
  }

  return snapshot;
}

export function applyTransformSnapshot(entity: WorkspaceEntity, snapshot: TransformSnapshot): void {
  entity.position.set(snapshot.position.x, snapshot.position.y, snapshot.position.z);
  entity.rotation.set(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z);
  entity.scale.set(snapshot.scale.x, snapshot.scale.y, snapshot.scale.z);

  if (entity instanceof Mirror && snapshot.localVertices) {
    const verts = snapshot.localVertices.map((v) => new THREE.Vector3(v.x, v.y, v.z));
    entity.setLocalVertices(verts);
  } else if (entity instanceof MirrorGroup && snapshot.dihedralAngleDeg !== undefined) {
    entity.dihedralAngleDeg = entity.clampAngle(snapshot.dihedralAngleDeg);
    entity.notifyChanged();
  } else {
    entity.notifyChanged();
  }
}

export function restoreEntityFromSnapshot(snapshot: EntitySnapshot): WorkspaceEntity {
  const customAnchor = snapshot.customAxisAnchor
    ? new THREE.Vector3(snapshot.customAxisAnchor.x, snapshot.customAxisAnchor.y, snapshot.customAxisAnchor.z)
    : undefined;
  const customDir = snapshot.customAxisDirection
    ? new THREE.Vector3(snapshot.customAxisDirection.x, snapshot.customAxisDirection.y, snapshot.customAxisDirection.z)
    : undefined;

  if (snapshot.kind === 'group') {
    const childLocalTransforms = new Map<string, ChildLocalTransform>();
    if (snapshot.childLocalTransforms) {
      for (const item of snapshot.childLocalTransforms) {
        childLocalTransforms.set(item.id, {
          position: new THREE.Vector3(item.position.x, item.position.y, item.position.z),
          rotation: new THREE.Euler(item.rotation.x, item.rotation.y, item.rotation.z),
          scale: new THREE.Vector3(item.scale.x, item.scale.y, item.scale.z)
        });
      }
    }

    return new MirrorGroup({
      id: snapshot.id,
      name: snapshot.name,
      templateType: snapshot.templateType ?? 'wedge',
      dihedralAngleDeg: snapshot.dihedralAngleDeg,
      position: new THREE.Vector3(snapshot.position.x, snapshot.position.y, snapshot.position.z),
      rotation: new THREE.Euler(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z),
      scale: new THREE.Vector3(snapshot.scale.x, snapshot.scale.y, snapshot.scale.z),
      childIds: snapshot.childIds ?? [],
      childLocalTransforms,
      rotationAxisMode: snapshot.rotationAxisMode ?? 'center',
      customAxisAnchor: customAnchor,
      customAxisDirection: customDir
    });
  }

  if (snapshot.kind === 'mirror') {
    const localVerts = snapshot.localVertices
      ? snapshot.localVertices.map((v) => new THREE.Vector3(v.x, v.y, v.z))
      : undefined;

    return new Mirror({
      id: snapshot.id,
      name: snapshot.name,
      parentId: snapshot.parentId,
      position: new THREE.Vector3(snapshot.position.x, snapshot.position.y, snapshot.position.z),
      rotation: new THREE.Euler(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z),
      scale: new THREE.Vector3(snapshot.scale.x, snapshot.scale.y, snapshot.scale.z),
      localVertices: localVerts,
      zeroThickness: snapshot.zeroThickness ?? true,
      hingeAxis: snapshot.hingeAxis ?? 'center',
      rotationAxisMode: snapshot.rotationAxisMode ?? 'center',
      customAxisAnchor: customAnchor,
      customAxisDirection: customDir
    });
  }

  return new ReferenceObject({
    id: snapshot.id,
    name: snapshot.name,
    shape: snapshot.shape ?? 'cube',
    position: new THREE.Vector3(snapshot.position.x, snapshot.position.y, snapshot.position.z),
    rotation: new THREE.Euler(snapshot.rotation.x, snapshot.rotation.y, snapshot.rotation.z),
    scale: new THREE.Vector3(snapshot.scale.x, snapshot.scale.y, snapshot.scale.z),
    color: snapshot.color,
    rotationAxisMode: snapshot.rotationAxisMode ?? 'center',
    customAxisAnchor: customAnchor,
    customAxisDirection: customDir
  });
}

export class TransformCommand implements ICommand {
  public readonly description: string;
  private readonly workspaceState: WorkspaceState;
  private readonly entityId: string;
  private readonly before: TransformSnapshot;
  private readonly after: TransformSnapshot;

  constructor(
    workspaceState: WorkspaceState,
    entityId: string,
    before: TransformSnapshot,
    after: TransformSnapshot,
    description = 'Transform entity'
  ) {
    this.workspaceState = workspaceState;
    this.entityId = entityId;
    this.before = before;
    this.after = after;
    this.description = description;
  }

  public execute(): void {
    const entity = this.workspaceState.getEntity(this.entityId);
    if (!entity) return;
    applyTransformSnapshot(entity, this.after);
  }

  public undo(): void {
    const entity = this.workspaceState.getEntity(this.entityId);
    if (!entity) return;
    applyTransformSnapshot(entity, this.before);
  }
}

export class AddEntityCommand implements ICommand {
  public readonly description: string;
  private readonly workspaceState: WorkspaceState;
  private readonly snapshot: EntitySnapshot;

  constructor(workspaceState: WorkspaceState, entity: WorkspaceEntity, description = 'Add entity') {
    this.workspaceState = workspaceState;
    this.snapshot = captureEntitySnapshot(entity);
    this.description = description;
  }

  public execute(): void {
    const existing = this.workspaceState.getEntity(this.snapshot.id);
    if (!existing) {
      const restored = restoreEntityFromSnapshot(this.snapshot);
      this.workspaceState.addEntity(restored, true);
    }
  }

  public undo(): void {
    this.workspaceState.removeEntity(this.snapshot.id);
  }
}

export class RemoveEntityCommand implements ICommand {
  public readonly description: string;
  private readonly workspaceState: WorkspaceState;
  private readonly snapshot: EntitySnapshot;

  constructor(workspaceState: WorkspaceState, entity: WorkspaceEntity, description = 'Remove entity') {
    this.workspaceState = workspaceState;
    this.snapshot = captureEntitySnapshot(entity);
    this.description = description;
  }

  public execute(): void {
    this.workspaceState.removeEntity(this.snapshot.id);
  }

  public undo(): void {
    const existing = this.workspaceState.getEntity(this.snapshot.id);
    if (!existing) {
      const restored = restoreEntityFromSnapshot(this.snapshot);
      this.workspaceState.addEntity(restored, true);
    }
  }
}

export class BatchCommand implements ICommand {
  public readonly description: string;
  private readonly commands: ICommand[];

  constructor(commands: ICommand[], description = 'Batch operations') {
    this.commands = commands;
    this.description = description;
  }

  public execute(): void {
    for (let i = 0; i < this.commands.length; i++) {
      this.commands[i].execute();
    }
  }

  public undo(): void {
    for (let i = this.commands.length - 1; i >= 0; i--) {
      this.commands[i].undo();
    }
  }
}

