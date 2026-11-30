import * as THREE from 'three';
import { WorkspaceEntity } from '../models/Entity';
import { Mirror, MirrorConfig } from '../models/Mirror';
import {
  MirrorGroup,
  MirrorGroupTemplateType,
  computeWedgeMirrorSpecs,
  computeCornerMirrorSpecs
} from '../models/MirrorGroup';
import { ReferenceObject, ReferenceObjectConfig, ReferenceShape } from '../models/ReferenceObject';
import { HistoryManager } from '../history/HistoryManager';
import { AddEntityCommand, RemoveEntityCommand, BatchCommand } from '../history/Command';
import { RadialBundleGenerator, RadialBundleOptions } from '../geometry/RadialBundle';

export type WorkspaceListener<T> = (data: T) => void;

export class WorkspaceState {
  public readonly history: HistoryManager = new HistoryManager();

  private readonly entities: Map<string, WorkspaceEntity> = new Map();
  private readonly entityUnsubscribers: Map<string, () => void> = new Map();
  private readonly lastGroupAngles: Map<string, number> = new Map();
  private selectedEntityId: string | null = null;
  private mirrorCounter = 1;
  private groupCounter = 1;
  private refCounter = 1;
  private isSyncingGroup = false;

  private readonly entityAddedListeners: Set<WorkspaceListener<WorkspaceEntity>> = new Set();
  private readonly entityRemovedListeners: Set<WorkspaceListener<string>> = new Set();
  private readonly selectionListeners: Set<WorkspaceListener<WorkspaceEntity | null>> = new Set();
  private readonly entityUpdatedListeners: Set<WorkspaceListener<WorkspaceEntity>> = new Set();

  public getAllEntities(): WorkspaceEntity[] {
    return Array.from(this.entities.values());
  }

  public getEntity(id: string): WorkspaceEntity | undefined {
    return this.entities.get(id);
  }

  public getSelectedEntity(): WorkspaceEntity | null {
    if (!this.selectedEntityId) return null;
    return this.entities.get(this.selectedEntityId) ?? null;
  }

  public getSelectedEntityId(): string | null {
    return this.selectedEntityId;
  }

  public createSquareMirror(config?: Partial<MirrorConfig>): Mirror {
    const name = config?.name ?? `Mirror ${this.mirrorCounter++}`;
    const mirror = new Mirror({
      name,
      position: config?.position ?? new THREE.Vector3(0, 1, 0),
      rotation: config?.rotation ?? new THREE.Euler(0, 0, 0),
      scale: config?.scale ?? new THREE.Vector3(1, 1, 1),
      localVertices: config?.localVertices,
      zeroThickness: config?.zeroThickness ?? true,
      hingeAxis: config?.hingeAxis ?? 'center'
    });

    this.addEntity(mirror, true);
    return mirror;
  }

  public createAdjacentMirror(sourceMirror: Mirror): Mirror {
    let maxX = 1;
    if (sourceMirror.localVertices.length > 0) {
      maxX = -Infinity;
      for (const v of sourceMirror.localVertices) {
        if (v.x > maxX) maxX = v.x;
      }
    }

    const newWidth = 2.0;
    const localOffset = new THREE.Vector3(
      maxX + newWidth / (2 * (sourceMirror.scale.x || 1)),
      0,
      0
    );
    const worldPos = localOffset.applyMatrix4(sourceMirror.getMatrix());

    const snapCoord = (val: number): number => {
      const halfSnap = Math.round(val * 2) / 2;
      return Math.abs(val - halfSnap) < 0.05 ? halfSnap : Math.round(val * 100) / 100;
    };
    worldPos.set(snapCoord(worldPos.x), snapCoord(worldPos.y), snapCoord(worldPos.z));

    const name = `Mirror ${this.mirrorCounter++}`;
    const mirror = new Mirror({
      name,
      position: worldPos,
      rotation: sourceMirror.rotation.clone(),
      scale: new THREE.Vector3(1, sourceMirror.scale.y, 1),
      zeroThickness: sourceMirror.zeroThickness,
      hingeAxis: sourceMirror.hingeAxis
    });

    this.addEntity(mirror, true);
    return mirror;
  }

  public createRadialBundle(options: RadialBundleOptions): Mirror[] {
    const specs = RadialBundleGenerator.generate(options);
    const mirrors: Mirror[] = [];

    for (const spec of specs) {
      const mirror = new Mirror({
        name: spec.config.name ?? `Mirror ${this.mirrorCounter++}`,
        position: spec.config.position ?? new THREE.Vector3(0, 1, 0),
        rotation: spec.config.rotation ?? new THREE.Euler(0, 0, 0),
        scale: spec.config.scale ?? new THREE.Vector3(1, 1, 1),
        zeroThickness: spec.config.zeroThickness ?? true
      });
      mirrors.push(mirror);
      this.registerEntity(mirror);
    }

    if (!this.history.isBusy() && mirrors.length > 0) {
      const commands = mirrors.map((m) => new AddEntityCommand(this, m));
      this.history.push(new BatchCommand(commands, `Spawn ${options.mode === 'wedge' ? 'Wedge' : 'Polygon'} Bundle`));
    }

    if (mirrors.length > 0) {
      this.selectEntity(mirrors[0].id);
    }

    return mirrors;
  }

  public createReferenceObject(shape: ReferenceShape, config?: Partial<ReferenceObjectConfig>): ReferenceObject {
    const shapeLabel = shape === 'cube' ? 'Cube' : 'Sphere';
    const name = config?.name ?? `${shapeLabel} ${this.refCounter++}`;
    const defaultPos = shape === 'cube' ? new THREE.Vector3(-2.0, 0.5, 2.0) : new THREE.Vector3(2.0, 0.5, 2.0);
    const refObj = new ReferenceObject({
      name,
      shape,
      position: config?.position ?? defaultPos,
      rotation: config?.rotation ?? new THREE.Euler(0, 0, 0),
      scale: config?.scale ?? new THREE.Vector3(1, 1, 1),
      color: config?.color
    });

    this.addEntity(refObj, true);
    return refObj;
  }

  public createMirrorWedgeGroup(angleDeg = 60, position?: THREE.Vector3): MirrorGroup {
    return this.createMirrorGroupTemplate('wedge', angleDeg, position ?? new THREE.Vector3(0, 1.0, 0));
  }

  public createMirrorCornerGroup(angleDeg = 90, position?: THREE.Vector3): MirrorGroup {
    return this.createMirrorGroupTemplate('corner', angleDeg, position ?? new THREE.Vector3(0, 0.0, 0));
  }

  private createMirrorGroupTemplate(
    templateType: MirrorGroupTemplateType,
    angleDeg: number,
    position: THREE.Vector3
  ): MirrorGroup {
    const label = templateType === 'wedge' ? '2-Mirror Wedge' : '3-Mirror Corner';
    const group = new MirrorGroup({
      name: `${label} ${this.groupCounter++}`,
      templateType,
      dihedralAngleDeg: angleDeg,
      position: position.clone()
    });

    const specs =
      templateType === 'wedge'
        ? computeWedgeMirrorSpecs(group.dihedralAngleDeg)
        : computeCornerMirrorSpecs(group.dihedralAngleDeg);

    const children: Mirror[] = [];
    for (const spec of specs) {
      const child = new Mirror({
        name: spec.name,
        parentId: group.id,
        localVertices: spec.localVertices,
        position: spec.position.clone(),
        rotation: spec.rotation.clone(),
        scale: spec.scale.clone(),
        zeroThickness: true
      });
      group.childIds.push(child.id);
      group.childLocalTransforms.set(child.id, {
        position: spec.position.clone(),
        rotation: spec.rotation.clone(),
        scale: spec.scale.clone()
      });
      children.push(child);
    }

    this.registerEntity(group);
    for (const child of children) {
      this.registerEntity(child);
    }

    this.syncGroupChildren(group, false);

    if (!this.history.isBusy()) {
      const commands = [
        new AddEntityCommand(this, group, `Create ${group.name}`),
        ...children.map((c) => new AddEntityCommand(this, c, `Create ${c.name}`))
      ];
      this.history.push(new BatchCommand(commands, `Create ${group.name}`));
    }

    this.selectEntity(group.id);
    return group;
  }

  public updateGroupAngle(group: MirrorGroup, angleDeg: number): void {
    const clamped = group.clampAngle(angleDeg);
    if (Math.abs(group.dihedralAngleDeg - clamped) < 1e-4) return;
    group.dihedralAngleDeg = clamped;
    this.syncGroupChildren(group, true);
    group.notifyChanged();
  }

  public syncGroupChildren(group: MirrorGroup, recomputeTemplate = false): void {
    if (this.isSyncingGroup) return;
    this.isSyncingGroup = true;
    try {
      this.lastGroupAngles.set(group.id, group.dihedralAngleDeg);

      if (recomputeTemplate) {
        const specs =
          group.templateType === 'wedge'
            ? computeWedgeMirrorSpecs(group.dihedralAngleDeg)
            : computeCornerMirrorSpecs(group.dihedralAngleDeg);

        for (let i = 0; i < group.childIds.length && i < specs.length; i++) {
          const childId = group.childIds[i];
          const spec = specs[i];
          group.childLocalTransforms.set(childId, {
            position: spec.position.clone(),
            rotation: spec.rotation.clone(),
            scale: spec.scale.clone()
          });
          const child = this.entities.get(childId);
          if (child instanceof Mirror && spec.localVertices) {
            child.setLocalVertices(spec.localVertices);
          }
        }
      }

      const groupMat = group.getMatrix();
      const childMat = new THREE.Matrix4();
      const worldMat = new THREE.Matrix4();
      const worldPos = new THREE.Vector3();
      const worldQuat = new THREE.Quaternion();
      const worldScale = new THREE.Vector3();
      const worldEuler = new THREE.Euler();

      for (const childId of group.childIds) {
        const child = this.entities.get(childId);
        const local = group.childLocalTransforms.get(childId);
        if (!child || !local) continue;

        const localQuat = new THREE.Quaternion().setFromEuler(local.rotation);
        childMat.compose(local.position, localQuat, local.scale);
        worldMat.multiplyMatrices(groupMat, childMat);
        worldMat.decompose(worldPos, worldQuat, worldScale);
        worldEuler.setFromQuaternion(worldQuat, child.rotation.order);

        child.setTransform(worldPos, worldEuler, worldScale);
      }
    } finally {
      this.isSyncingGroup = false;
    }
  }

  public addEntity(entity: WorkspaceEntity, select = true): void {
    this.registerEntity(entity);
    if (!this.history.isBusy()) {
      this.history.push(new AddEntityCommand(this, entity));
    }
    if (select) {
      this.selectEntity(entity.id);
    }
  }

  private registerEntity(entity: WorkspaceEntity): void {
    this.entities.set(entity.id, entity);
    if (entity instanceof MirrorGroup) {
      this.lastGroupAngles.set(entity.id, entity.dihedralAngleDeg);
    }

    this.entityUnsubscribers.get(entity.id)?.();

    const unsub = entity.subscribe(() => {
      if (!this.isSyncingGroup) {
        if (entity instanceof MirrorGroup) {
          const prevAngle = this.lastGroupAngles.get(entity.id);
          const angleChanged = prevAngle !== undefined && Math.abs(prevAngle - entity.dihedralAngleDeg) > 1e-4;
          this.syncGroupChildren(entity, angleChanged);
        } else if (entity.parentId) {
          const parent = this.entities.get(entity.parentId);
          if (parent instanceof MirrorGroup) {
            const parentInv = parent.getMatrix().invert();
            const childQuat = new THREE.Quaternion().setFromEuler(entity.rotation);
            const childMat = new THREE.Matrix4().compose(entity.position, childQuat, entity.scale);
            const localMat = new THREE.Matrix4().multiplyMatrices(parentInv, childMat);
            const localPos = new THREE.Vector3();
            const localQuat = new THREE.Quaternion();
            const localScale = new THREE.Vector3();
            localMat.decompose(localPos, localQuat, localScale);
            parent.childLocalTransforms.set(entity.id, {
              position: localPos,
              rotation: new THREE.Euler().setFromQuaternion(localQuat, entity.rotation.order),
              scale: localScale
            });
          }
        }
      }

      for (const listener of this.entityUpdatedListeners) {
        listener(entity);
      }
    });
    this.entityUnsubscribers.set(entity.id, unsub);

    for (const listener of this.entityAddedListeners) {
      listener(entity);
    }
  }

  public removeEntity(id: string): void {
    const entity = this.entities.get(id);
    if (!entity) return;

    if (entity instanceof MirrorGroup) {
      const existingChildren: WorkspaceEntity[] = [];
      for (const cid of entity.childIds) {
        const child = this.entities.get(cid);
        if (child) existingChildren.push(child);
      }

      if (!this.history.isBusy()) {
        const commands = [
          ...existingChildren.map((c) => new RemoveEntityCommand(this, c, `Remove ${c.name}`)),
          new RemoveEntityCommand(this, entity, `Remove ${entity.name}`)
        ];
        this.history.push(new BatchCommand(commands, `Remove ${entity.name}`));
      }

      for (const child of existingChildren) {
        this.deleteEntityInternal(child.id);
      }
      this.lastGroupAngles.delete(entity.id);
      this.deleteEntityInternal(entity.id);
      return;
    }

    if (entity.parentId) {
      const parent = this.entities.get(entity.parentId);
      if (parent instanceof MirrorGroup) {
        parent.childIds = parent.childIds.filter((cid) => cid !== id);
        parent.childLocalTransforms.delete(id);
      }
    }

    if (!this.history.isBusy()) {
      this.history.push(new RemoveEntityCommand(this, entity));
    }

    this.deleteEntityInternal(id);
  }

  private deleteEntityInternal(id: string): void {
    const unsub = this.entityUnsubscribers.get(id);
    if (unsub) {
      unsub();
      this.entityUnsubscribers.delete(id);
    }

    this.entities.delete(id);

    if (this.selectedEntityId === id) {
      this.selectEntity(null);
    }

    for (const listener of this.entityRemovedListeners) {
      listener(id);
    }
  }

  public selectEntity(id: string | null): void {
    if (this.selectedEntityId === id) return;

    this.selectedEntityId = id && this.entities.has(id) ? id : null;
    const selected = this.getSelectedEntity();

    for (const listener of this.selectionListeners) {
      listener(selected);
    }
  }

  public onEntityAdded(listener: WorkspaceListener<WorkspaceEntity>): () => void {
    this.entityAddedListeners.add(listener);
    return () => this.entityAddedListeners.delete(listener);
  }

  public onEntityRemoved(listener: WorkspaceListener<string>): () => void {
    this.entityRemovedListeners.add(listener);
    return () => this.entityRemovedListeners.delete(listener);
  }

  public onSelectionChanged(listener: WorkspaceListener<WorkspaceEntity | null>): () => void {
    this.selectionListeners.add(listener);
    return () => this.selectionListeners.delete(listener);
  }

  public onEntityUpdated(listener: WorkspaceListener<WorkspaceEntity>): () => void {
    this.entityUpdatedListeners.add(listener);
    return () => this.entityUpdatedListeners.delete(listener);
  }
}
