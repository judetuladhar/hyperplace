import * as THREE from 'three';
import { WorkspaceEntity } from '../models/Entity';
import { Mirror, MirrorConfig } from '../models/Mirror';
import {
  MirrorGroup,
  MirrorGroupTemplateType,
  TemplateAdjustMode,
  ChildLocalTransform,
  computeWedgeMirrorSpecs,
  computeConeMirrorSpecs,
  computeCoxeterTrihedralSpecs
} from '../models/MirrorGroup';
import { ReferenceObject, ReferenceObjectConfig, ReferenceShape } from '../models/ReferenceObject';
import { HistoryManager } from '../history/HistoryManager';
import {
  ICommand,
  AddEntityCommand,
  RemoveEntityCommand,
  BatchCommand,
  GroupEntitiesCommand,
  UngroupEntitiesCommand,
  RenameEntityCommand,
  ExtractChildFromGroupCommand,
  EntitySnapshot,
  captureEntitySnapshot,
  restoreEntityFromSnapshot
} from '../history/Command';
import { RadialBundleGenerator, RadialBundleOptions } from '../geometry/RadialBundle';
import { SavedTemplate, SavedTemplateChild } from './CustomTemplateStore';

export type WorkspaceListener<T> = (data: T) => void;
export type ScenePresetId = 'wedge' | 'octahedral' | 'icosahedral';

export class WorkspaceState {
  public readonly history: HistoryManager = new HistoryManager();

  private readonly entities: Map<string, WorkspaceEntity> = new Map();
  private readonly entityUnsubscribers: Map<string, () => void> = new Map();
  private readonly lastGroupSignatures: Map<string, string> = new Map();
  private readonly selectedEntityIds: Set<string> = new Set();
  private primarySelectedId: string | null = null;
  private clipboard: EntitySnapshot[] = [];
  private pendingTemplatePromptGroupId: string | null = null;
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
    if (!this.primarySelectedId) return null;
    return this.entities.get(this.primarySelectedId) ?? null;
  }

  public getSelectedEntityId(): string | null {
    return this.primarySelectedId;
  }

  public getSelectedEntityIds(): string[] {
    return Array.from(this.selectedEntityIds);
  }

  public getSelectedEntities(): WorkspaceEntity[] {
    const result: WorkspaceEntity[] = [];
    for (const id of this.selectedEntityIds) {
      const entity = this.entities.get(id);
      if (entity) result.push(entity);
    }
    return result;
  }

  /**
   * Returns selected entities deduplicated so children whose parent MirrorGroup
   * is also selected are not double-transformed.
   */
  public getEffectiveTransformTargets(): WorkspaceEntity[] {
    const targets: WorkspaceEntity[] = [];
    for (const id of this.selectedEntityIds) {
      const entity = this.entities.get(id);
      if (!entity) continue;
      if (entity.parentId && this.selectedEntityIds.has(entity.parentId)) {
        continue;
      }
      targets.push(entity);
    }
    return targets;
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

  public createMirrorConeGroup(angleDeg = 90, position?: THREE.Vector3): MirrorGroup {
    return this.createMirrorGroupTemplate('cone', angleDeg, position ?? new THREE.Vector3(0, 0.0, 0));
  }

  private createMirrorGroupTemplate(
    templateType: MirrorGroupTemplateType,
    angleDeg: number,
    position: THREE.Vector3
  ): MirrorGroup {
    const label = templateType === 'wedge' ? '2-Mirror Wedge' : '3-Mirror Cone';
    const group = new MirrorGroup({
      name: `${label} ${this.groupCounter++}`,
      templateType,
      dihedralAngleDeg: angleDeg,
      position: position.clone()
    });

    const specs =
      templateType === 'wedge'
        ? computeWedgeMirrorSpecs(group.dihedralAngleDeg, 2.0, group.wedgeCenterAngleRad)
        : computeConeMirrorSpecs(group.dihedralAngleDeg, group.adjustMode);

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

  public loadScenePreset(preset: ScenePresetId): void {
    const existingNonGroups: WorkspaceEntity[] = [];
    const existingGroups: WorkspaceEntity[] = [];
    for (const entity of this.entities.values()) {
      if (entity instanceof MirrorGroup) {
        existingGroups.push(entity);
      } else {
        existingNonGroups.push(entity);
      }
    }
    const orderedRemoval = [...existingNonGroups, ...existingGroups];
    const commands: ICommand[] = orderedRemoval.map((e) => new RemoveEntityCommand(this, e, `Remove ${e.name}`));

    for (const e of orderedRemoval) {
      if (e instanceof MirrorGroup) {
        this.lastGroupSignatures.delete(e.id);
      }
      this.deleteEntityInternal(e.id);
    }

    let group: MirrorGroup;
    let specs: ReturnType<typeof computeWedgeMirrorSpecs>;
    let refPosition: THREE.Vector3;
    let refScale: THREE.Vector3;
    let presetLabel: string;

    if (preset === 'wedge') {
      presetLabel = '2-Mirror Wedge (60 deg)';
      group = new MirrorGroup({
        name: presetLabel,
        templateType: 'wedge',
        dihedralAngleDeg: 60,
        adjustMode: 'symmetric',
        position: new THREE.Vector3(0, 1.0, 0)
      });
      specs = computeWedgeMirrorSpecs(60, 2.0, group.wedgeCenterAngleRad);
      refPosition = new THREE.Vector3(0, 0.75, 1.15);
      refScale = new THREE.Vector3(0.45, 0.45, 0.45);
    } else if (preset === 'octahedral') {
      presetLabel = '(2,3,4) Octahedral Cone';
      const trihedral = computeCoxeterTrihedralSpecs([90, 60, 45]);
      group = new MirrorGroup({
        name: presetLabel,
        templateType: 'custom',
        position: new THREE.Vector3(0, 0, 0)
      });
      specs = trihedral.specs;
      refPosition = trihedral.inwardAxis.clone().multiplyScalar(1.05);
      refScale = new THREE.Vector3(0.32, 0.32, 0.32);
    } else {
      presetLabel = '(2,3,5) Icosahedral Cone';
      const trihedral = computeCoxeterTrihedralSpecs([90, 60, 36]);
      group = new MirrorGroup({
        name: presetLabel,
        templateType: 'custom',
        position: new THREE.Vector3(0, 0, 0)
      });
      specs = trihedral.specs;
      refPosition = trihedral.inwardAxis.clone().multiplyScalar(1.05);
      refScale = new THREE.Vector3(0.28, 0.28, 0.28);
    }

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

    const refObj = new ReferenceObject({
      name: `Cube ${this.refCounter++}`,
      shape: 'cube',
      position: refPosition,
      rotation: new THREE.Euler(0.2, 0.4, 0),
      scale: refScale
    });

    this.registerEntity(group);
    for (const child of children) {
      this.registerEntity(child);
    }
    this.syncGroupChildren(group, false);
    this.registerEntity(refObj);

    if (!this.history.isBusy()) {
      commands.push(
        new AddEntityCommand(this, group, `Create ${group.name}`),
        ...children.map((c) => new AddEntityCommand(this, c, `Create ${c.name}`)),
        new AddEntityCommand(this, refObj, `Create ${refObj.name}`)
      );
      this.history.push(new BatchCommand(commands, `Load Preset: ${presetLabel}`));
    }

    this.selectEntity(group.id);
  }

  private getGroupSignature(group: MirrorGroup): string {
    return `${group.dihedralAngleDeg.toFixed(4)}|${group.adjustMode}|${group.wedgeCenterAngleRad.toFixed(5)}`;
  }

  public updateGroupAngle(group: MirrorGroup, angleDeg: number): void {
    if (group.templateType === 'custom') return;
    const clamped = group.clampAngle(angleDeg);
    if (Math.abs(group.dihedralAngleDeg - clamped) < 1e-4) return;
    if (group.templateType === 'wedge' && group.adjustMode === 'anchored') {
      const deltaRad = ((clamped - group.dihedralAngleDeg) * Math.PI) / 180;
      group.wedgeCenterAngleRad += deltaRad * 0.5;
    }
    group.dihedralAngleDeg = clamped;
    this.syncGroupChildren(group, true);
    group.notifyChanged();
  }

  public setGroupAdjustMode(group: MirrorGroup, mode: TemplateAdjustMode): void {
    if (group.adjustMode === mode) return;
    group.adjustMode = mode;
    if (group.templateType === 'cone') {
      this.syncGroupChildren(group, true);
    } else {
      this.lastGroupSignatures.set(group.id, this.getGroupSignature(group));
    }
    group.notifyChanged();
  }

  public syncGroupChildren(group: MirrorGroup, recomputeTemplate = false): void {
    if (this.isSyncingGroup) return;
    this.isSyncingGroup = true;
    try {
      this.lastGroupSignatures.set(group.id, this.getGroupSignature(group));

      if (recomputeTemplate && group.templateType !== 'custom') {
        const specs =
          group.templateType === 'wedge'
            ? computeWedgeMirrorSpecs(group.dihedralAngleDeg, 2.0, group.wedgeCenterAngleRad)
            : computeConeMirrorSpecs(group.dihedralAngleDeg, group.adjustMode);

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

  public groupSelectedEntities(mode: 'custom' | 'wedge' | 'cone' = 'custom'): MirrorGroup | null {
    const targets = this.getEffectiveTransformTargets().filter((e) => !(e instanceof MirrorGroup) && !e.parentId);
    if (targets.length < 2) return null;

    if (mode === 'wedge' && targets.length === 2 && targets.every((t): t is Mirror => t instanceof Mirror)) {
      const m1 = targets[0];
      const m2 = targets[1];
      const n1 = m1.getWorldNormal();
      const n2 = m2.getWorldNormal();
      const angleDeg = (Math.acos(THREE.MathUtils.clamp(-n1.dot(n2), -1, 1)) * 180) / Math.PI;
      const midpoint = m1.position.clone().add(m2.position).multiplyScalar(0.5);

      const group = new MirrorGroup({
        name: `2-Mirror Wedge ${this.groupCounter++}`,
        templateType: 'wedge',
        dihedralAngleDeg: angleDeg,
        position: midpoint
      });
      const specs = computeWedgeMirrorSpecs(group.dihedralAngleDeg, 2.0, group.wedgeCenterAngleRad);
      const children = specs.map((spec) => {
        const c = new Mirror({
          name: spec.name,
          parentId: group.id,
          localVertices: spec.localVertices,
          position: spec.position.clone(),
          rotation: spec.rotation.clone(),
          scale: spec.scale.clone(),
          zeroThickness: true
        });
        group.childIds.push(c.id);
        group.childLocalTransforms.set(c.id, {
          position: spec.position.clone(),
          rotation: spec.rotation.clone(),
          scale: spec.scale.clone()
        });
        return c;
      });

      const commands = [
        new RemoveEntityCommand(this, m1, `Remove ${m1.name}`),
        new RemoveEntityCommand(this, m2, `Remove ${m2.name}`),
        new AddEntityCommand(this, group, `Create ${group.name}`),
        ...children.map((c) => new AddEntityCommand(this, c, `Create ${c.name}`))
      ];
      this.deleteEntityInternal(m1.id);
      this.deleteEntityInternal(m2.id);
      this.registerEntity(group);
      for (const c of children) this.registerEntity(c);
      this.syncGroupChildren(group, false);

      if (!this.history.isBusy()) {
        this.history.push(new BatchCommand(commands, `Convert to ${group.name}`));
      }
      this.selectEntity(group.id);
      return group;
    }

    if (mode === 'cone' && targets.length === 3 && targets.every((t): t is Mirror => t instanceof Mirror)) {
      const [m1, m2, m3] = targets;
      const n1 = m1.getWorldNormal();
      const n2 = m2.getWorldNormal();
      const n3 = m3.getWorldNormal();
      const a12 = (Math.acos(THREE.MathUtils.clamp(-n1.dot(n2), -1, 1)) * 180) / Math.PI;
      const a23 = (Math.acos(THREE.MathUtils.clamp(-n2.dot(n3), -1, 1)) * 180) / Math.PI;
      const a13 = (Math.acos(THREE.MathUtils.clamp(-n1.dot(n3), -1, 1)) * 180) / Math.PI;
      const avgDeg = (a12 + a23 + a13) / 3;
      const centroid = m1.position.clone().add(m2.position).add(m3.position).divideScalar(3);

      const group = new MirrorGroup({
        name: `3-Mirror Cone ${this.groupCounter++}`,
        templateType: 'cone',
        dihedralAngleDeg: avgDeg,
        position: centroid
      });
      const specs = computeConeMirrorSpecs(group.dihedralAngleDeg, group.adjustMode);
      const children = specs.map((spec) => {
        const c = new Mirror({
          name: spec.name,
          parentId: group.id,
          localVertices: spec.localVertices,
          position: spec.position.clone(),
          rotation: spec.rotation.clone(),
          scale: spec.scale.clone(),
          zeroThickness: true
        });
        group.childIds.push(c.id);
        group.childLocalTransforms.set(c.id, {
          position: spec.position.clone(),
          rotation: spec.rotation.clone(),
          scale: spec.scale.clone()
        });
        return c;
      });

      const commands = [
        new RemoveEntityCommand(this, m1, `Remove ${m1.name}`),
        new RemoveEntityCommand(this, m2, `Remove ${m2.name}`),
        new RemoveEntityCommand(this, m3, `Remove ${m3.name}`),
        new AddEntityCommand(this, group, `Create ${group.name}`),
        ...children.map((c) => new AddEntityCommand(this, c, `Create ${c.name}`))
      ];
      this.deleteEntityInternal(m1.id);
      this.deleteEntityInternal(m2.id);
      this.deleteEntityInternal(m3.id);
      this.registerEntity(group);
      for (const c of children) this.registerEntity(c);
      this.syncGroupChildren(group, false);

      if (!this.history.isBusy()) {
        this.history.push(new BatchCommand(commands, `Convert to ${group.name}`));
      }
      this.selectEntity(group.id);
      return group;
    }

    const centroid = new THREE.Vector3();
    for (const t of targets) centroid.add(t.position);
    centroid.divideScalar(targets.length);

    const group = new MirrorGroup({
      name: `Custom Group ${this.groupCounter++}`,
      templateType: 'custom',
      position: centroid
    });

    const childIds = targets.map((t) => t.id);
    this.pendingTemplatePromptGroupId = group.id;
    this.attachExistingChildrenToGroup(group, childIds);

    if (!this.history.isBusy()) {
      this.history.push(new GroupEntitiesCommand(this, group, childIds, `Group ${childIds.length} entities`));
    }
    return group;
  }

  public getPendingTemplatePromptGroupId(): string | null {
    return this.pendingTemplatePromptGroupId;
  }

  public clearPendingTemplatePrompt(): void {
    this.pendingTemplatePromptGroupId = null;
  }

  public renameEntity(id: string, newName: string): void {
    const entity = this.entities.get(id);
    if (!entity) return;
    const trimmed = newName.trim();
    if (!trimmed || trimmed === entity.name) return;

    const beforeName = entity.name;
    entity.name = trimmed;
    if (!this.history.isBusy()) {
      this.history.push(new RenameEntityCommand(this, id, beforeName, trimmed));
    }
    entity.notifyChanged();
  }

  public ungroupEntity(groupId: string): boolean {
    const group = this.entities.get(groupId);
    if (!(group instanceof MirrorGroup)) return false;

    const cmd = new UngroupEntitiesCommand(this, group, group.childIds, `Ungroup ${group.name}`);
    this.detachGroupKeepChildren(groupId);
    if (!this.history.isBusy()) {
      this.history.push(cmd);
    }
    return true;
  }

  public extractChildFromGroup(childId: string): boolean {
    const child = this.entities.get(childId);
    if (!child || !child.parentId) return false;

    const group = this.entities.get(child.parentId);
    if (!(group instanceof MirrorGroup)) return false;

    if (group.childIds.length <= 1) {
      return this.ungroupEntity(group.id);
    }

    const originalIndex = group.childIds.indexOf(childId);
    const localTransform = group.childLocalTransforms.get(childId) ?? {
      position: new THREE.Vector3(),
      rotation: new THREE.Euler(),
      scale: new THREE.Vector3(1, 1, 1)
    };

    const cmd = new ExtractChildFromGroupCommand(
      this,
      group.id,
      childId,
      originalIndex,
      localTransform,
      `Extract ${child.name} from ${group.name}`
    );

    this.detachSingleChildFromGroup(group.id, childId);
    if (!this.history.isBusy()) {
      this.history.push(cmd);
    }
    return true;
  }

  public detachSingleChildFromGroup(groupId: string, childId: string): void {
    const group = this.entities.get(groupId);
    const child = this.entities.get(childId);
    if (!child) return;

    child.parentId = undefined;
    if (group instanceof MirrorGroup) {
      group.childIds = group.childIds.filter((cid) => cid !== childId);
      group.childLocalTransforms.delete(childId);
      group.notifyChanged();
    }
    child.notifyChanged();
    this.selectEntity(child.id);
  }

  public reattachSingleChildToGroup(
    groupId: string,
    childId: string,
    index: number,
    localTransform: ChildLocalTransform
  ): void {
    const group = this.entities.get(groupId);
    const child = this.entities.get(childId);
    if (!(group instanceof MirrorGroup) || !child) return;

    child.parentId = group.id;
    const clampedIdx = Math.max(0, Math.min(group.childIds.length, index));
    if (!group.childIds.includes(childId)) {
      group.childIds.splice(clampedIdx, 0, childId);
    }
    group.childLocalTransforms.set(childId, {
      position: localTransform.position.clone(),
      rotation: localTransform.rotation.clone(),
      scale: localTransform.scale.clone()
    });
    this.syncGroupChildren(group, false);
    group.notifyChanged();
    this.selectEntity(child.id);
  }

  public copySelectedEntities(): number {
    const targets = this.getEffectiveTransformTargets();
    if (targets.length === 0) return 0;

    const snapshots: EntitySnapshot[] = [];
    for (const target of targets) {
      snapshots.push(captureEntitySnapshot(target));
      if (target instanceof MirrorGroup) {
        for (const cid of target.childIds) {
          const child = this.entities.get(cid);
          if (child) {
            snapshots.push(captureEntitySnapshot(child));
          }
        }
      }
    }
    this.clipboard = snapshots;
    return targets.length;
  }

  public pasteClipboard(): WorkspaceEntity[] {
    if (this.clipboard.length === 0) return [];

    const idMap = new Map<string, string>();
    for (const snap of this.clipboard) {
      const freshId =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ent_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      idMap.set(snap.id, freshId);
    }

    const offset = { x: 1.0, y: 0, z: 0.5 };
    const restoredEntities: WorkspaceEntity[] = [];
    const topLevelIds: string[] = [];

    for (const orig of this.clipboard) {
      const newId = idMap.get(orig.id)!;
      const mappedParentId = orig.parentId ? idMap.get(orig.parentId) : undefined;
      const isTopLevel = !mappedParentId;

      const cloned: EntitySnapshot = {
        ...orig,
        id: newId,
        name: isTopLevel ? `${orig.name} Copy` : orig.name,
        parentId: mappedParentId,
        position: isTopLevel
          ? { x: orig.position.x + offset.x, y: orig.position.y + offset.y, z: orig.position.z + offset.z }
          : { ...orig.position },
        rotation: { ...orig.rotation },
        scale: { ...orig.scale },
        localVertices: orig.localVertices?.map((v) => ({ ...v })),
        customAxisAnchor: orig.customAxisAnchor ? { ...orig.customAxisAnchor } : undefined,
        customAxisDirection: orig.customAxisDirection ? { ...orig.customAxisDirection } : undefined,
        childIds: orig.childIds?.map((cid) => idMap.get(cid) ?? cid),
        childLocalTransforms: orig.childLocalTransforms?.map((tr) => ({
          id: idMap.get(tr.id) ?? tr.id,
          position: { ...tr.position },
          rotation: { ...tr.rotation },
          scale: { ...tr.scale }
        }))
      };

      const entity = restoreEntityFromSnapshot(cloned);
      restoredEntities.push(entity);
      if (isTopLevel) {
        topLevelIds.push(entity.id);
      }
    }

    for (const entity of restoredEntities) {
      this.registerEntity(entity);
    }
    for (const entity of restoredEntities) {
      if (entity instanceof MirrorGroup) {
        this.syncGroupChildren(entity, false);
      }
    }

    if (!this.history.isBusy() && restoredEntities.length > 0) {
      const commands = restoredEntities.map((e) => new AddEntityCommand(this, e, `Paste ${e.name}`));
      this.history.push(new BatchCommand(commands, `Paste ${topLevelIds.length} ${topLevelIds.length === 1 ? 'entity' : 'entities'}`));
    }

    if (topLevelIds.length > 0) {
      this.selectedEntityIds.clear();
      for (const id of topLevelIds) {
        this.selectedEntityIds.add(id);
        this.primarySelectedId = id;
      }
      this.emitSelectionChanged();
    }

    return restoredEntities;
  }

  public attachExistingChildrenToGroup(group: MirrorGroup, childIds: string[]): void {
    const groupInv = group.getMatrix().invert();
    group.childIds = [];
    group.childLocalTransforms.clear();

    for (const cid of childIds) {
      const child = this.entities.get(cid);
      if (!child) continue;
      child.parentId = group.id;

      const childQuat = new THREE.Quaternion().setFromEuler(child.rotation);
      const childMat = new THREE.Matrix4().compose(child.position, childQuat, child.scale);
      const localMat = new THREE.Matrix4().multiplyMatrices(groupInv, childMat);
      const localPos = new THREE.Vector3();
      const localQuat = new THREE.Quaternion();
      const localScale = new THREE.Vector3();
      localMat.decompose(localPos, localQuat, localScale);

      group.childIds.push(cid);
      group.childLocalTransforms.set(cid, {
        position: localPos,
        rotation: new THREE.Euler().setFromQuaternion(localQuat, child.rotation.order),
        scale: localScale
      });
    }

    this.registerEntity(group);
    this.selectEntity(group.id);
  }

  public detachGroupKeepChildren(groupId: string): void {
    const group = this.entities.get(groupId);
    if (!(group instanceof MirrorGroup)) return;

    const childIds = [...group.childIds];
    for (const cid of childIds) {
      const child = this.entities.get(cid);
      if (child) {
        child.parentId = undefined;
      }
    }

    this.lastGroupSignatures.delete(groupId);
    this.deleteEntityInternal(groupId);

    this.selectedEntityIds.clear();
    for (const cid of childIds) {
      if (this.entities.has(cid)) {
        this.selectedEntityIds.add(cid);
        this.primarySelectedId = cid;
      }
    }
    this.emitSelectionChanged();
  }

  public buildSavedTemplateFromGroup(group: MirrorGroup, name: string): SavedTemplate {
    const children: SavedTemplateChild[] = [];
    for (const cid of group.childIds) {
      const child = this.entities.get(cid);
      const local = group.childLocalTransforms.get(cid);
      if (!child || !local) continue;

      const base: SavedTemplateChild = {
        kind: child instanceof Mirror ? 'mirror' : 'reference',
        name: child.name,
        localPosition: { x: local.position.x, y: local.position.y, z: local.position.z },
        localRotation: { x: local.rotation.x, y: local.rotation.y, z: local.rotation.z },
        localScale: { x: local.scale.x, y: local.scale.y, z: local.scale.z }
      };

      if (child instanceof Mirror) {
        base.localVertices = child.localVertices.map((v) => ({ x: v.x, y: v.y, z: v.z }));
      } else if (child instanceof ReferenceObject) {
        base.shape = child.shape;
        base.color = child.color;
      }
      children.push(base);
    }

    return {
      id: `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: name.trim() || group.name,
      templateType: group.templateType,
      dihedralAngleDeg: group.dihedralAngleDeg,
      adjustMode: group.adjustMode,
      wedgeCenterAngleRad: group.wedgeCenterAngleRad,
      children
    };
  }

  public spawnCustomTemplate(template: SavedTemplate): MirrorGroup {
    const defaultPos =
      template.templateType === 'cone'
        ? new THREE.Vector3(0, 0, 0)
        : new THREE.Vector3(0, 1.0, 0);

    const group = new MirrorGroup({
      name: `${template.name} ${this.groupCounter++}`,
      templateType: template.templateType,
      dihedralAngleDeg: template.dihedralAngleDeg,
      adjustMode: template.adjustMode,
      wedgeCenterAngleRad: template.wedgeCenterAngleRad,
      position: defaultPos
    });

    const createdChildren: WorkspaceEntity[] = [];
    for (const c of template.children) {
      const localPos = new THREE.Vector3(c.localPosition.x, c.localPosition.y, c.localPosition.z);
      const localRot = new THREE.Euler(c.localRotation.x, c.localRotation.y, c.localRotation.z);
      const localScale = new THREE.Vector3(c.localScale.x, c.localScale.y, c.localScale.z);

      let child: WorkspaceEntity;
      if (c.kind === 'mirror') {
        child = new Mirror({
          name: c.name,
          parentId: group.id,
          position: localPos,
          rotation: localRot,
          scale: localScale,
          localVertices: c.localVertices?.map((v) => new THREE.Vector3(v.x, v.y, v.z)),
          zeroThickness: true
        });
      } else {
        child = new ReferenceObject({
          name: c.name,
          parentId: group.id,
          shape: c.shape ?? 'cube',
          color: c.color,
          position: localPos,
          rotation: localRot,
          scale: localScale
        });
      }

      group.childIds.push(child.id);
      group.childLocalTransforms.set(child.id, {
        position: localPos,
        rotation: localRot,
        scale: localScale
      });
      createdChildren.push(child);
    }

    this.registerEntity(group);
    for (const child of createdChildren) {
      this.registerEntity(child);
    }
    this.syncGroupChildren(group, false);

    if (!this.history.isBusy()) {
      const commands = [
        new AddEntityCommand(this, group, `Spawn ${group.name}`),
        ...createdChildren.map((c) => new AddEntityCommand(this, c, `Spawn ${c.name}`))
      ];
      this.history.push(new BatchCommand(commands, `Spawn ${template.name}`));
    }

    this.selectEntity(group.id);
    return group;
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
      this.lastGroupSignatures.set(entity.id, this.getGroupSignature(entity));
    }

    this.entityUnsubscribers.get(entity.id)?.();

    const unsub = entity.subscribe(() => {
      if (!this.isSyncingGroup) {
        if (entity instanceof MirrorGroup) {
          const prevSig = this.lastGroupSignatures.get(entity.id);
          const currSig = this.getGroupSignature(entity);
          const templateChanged = prevSig !== undefined && prevSig !== currSig;
          this.syncGroupChildren(entity, templateChanged);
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
      this.lastGroupSignatures.delete(entity.id);
      this.deleteEntityInternal(entity.id);
      return;
    }

    if (entity.parentId) {
      const parent = this.entities.get(entity.parentId);
      if (parent instanceof MirrorGroup) {
        const remainingIds = parent.childIds.filter((cid) => cid !== id);
        if (remainingIds.length === 0) {
          if (!this.history.isBusy()) {
            const commands = [
              new RemoveEntityCommand(this, entity, `Remove ${entity.name}`),
              new RemoveEntityCommand(this, parent, `Remove ${parent.name}`)
            ];
            this.history.push(new BatchCommand(commands, `Remove ${parent.name}`));
          }
          this.deleteEntityInternal(id);
          this.lastGroupSignatures.delete(parent.id);
          this.deleteEntityInternal(parent.id);
          return;
        }
        parent.childIds = remainingIds;
        parent.childLocalTransforms.delete(id);
      }
    }

    if (!this.history.isBusy()) {
      this.history.push(new RemoveEntityCommand(this, entity));
    }

    this.deleteEntityInternal(id);
  }

  public removeEntities(ids: string[]): void {
    const uniqueIds = Array.from(new Set(ids)).filter((id) => this.entities.has(id));
    if (uniqueIds.length === 0) return;
    if (uniqueIds.length === 1) {
      this.removeEntity(uniqueIds[0]);
      return;
    }

    const toRemove = new Map<string, WorkspaceEntity>();
    for (const id of uniqueIds) {
      const entity = this.entities.get(id);
      if (!entity) continue;
      toRemove.set(id, entity);
      if (entity instanceof MirrorGroup) {
        for (const cid of entity.childIds) {
          const child = this.entities.get(cid);
          if (child) toRemove.set(cid, child);
        }
      }
    }

    // Also include any MirrorGroup whose entire child list is being removed
    for (const entity of this.entities.values()) {
      if (entity instanceof MirrorGroup && !toRemove.has(entity.id)) {
        const allChildrenRemoved = entity.childIds.length > 0 && entity.childIds.every((cid) => toRemove.has(cid));
        if (allChildrenRemoved) {
          toRemove.set(entity.id, entity);
        }
      }
    }

    const orderedRemoval: WorkspaceEntity[] = [];
    for (const e of toRemove.values()) {
      if (!(e instanceof MirrorGroup)) orderedRemoval.push(e);
    }
    for (const e of toRemove.values()) {
      if (e instanceof MirrorGroup) orderedRemoval.push(e);
    }

    if (!this.history.isBusy()) {
      const commands = orderedRemoval.map((e) => new RemoveEntityCommand(this, e, `Remove ${e.name}`));
      this.history.push(new BatchCommand(commands, `Remove ${orderedRemoval.length} entities`));
    }

    for (const e of orderedRemoval) {
      if (e instanceof MirrorGroup) {
        this.lastGroupSignatures.delete(e.id);
      } else if (e.parentId) {
        const parent = this.entities.get(e.parentId);
        if (parent instanceof MirrorGroup && !toRemove.has(parent.id)) {
          parent.childIds = parent.childIds.filter((cid) => cid !== e.id);
          parent.childLocalTransforms.delete(e.id);
        }
      }
      this.deleteEntityInternal(e.id);
    }
  }

  private deleteEntityInternal(id: string): void {
    const unsub = this.entityUnsubscribers.get(id);
    if (unsub) {
      unsub();
      this.entityUnsubscribers.delete(id);
    }

    this.entities.delete(id);

    const wasSelected = this.selectedEntityIds.delete(id);
    if (this.primarySelectedId === id) {
      const remaining = Array.from(this.selectedEntityIds);
      this.primarySelectedId = remaining.length > 0 ? remaining[remaining.length - 1] : null;
    }

    if (wasSelected) {
      this.emitSelectionChanged();
    }

    for (const listener of this.entityRemovedListeners) {
      listener(id);
    }
  }

  public selectEntity(id: string | null): void {
    const validId = id && this.entities.has(id) ? id : null;
    if (
      validId === null &&
      this.selectedEntityIds.size === 0 &&
      this.primarySelectedId === null
    ) {
      return;
    }
    if (
      validId !== null &&
      this.selectedEntityIds.size === 1 &&
      this.selectedEntityIds.has(validId) &&
      this.primarySelectedId === validId
    ) {
      return;
    }

    this.selectedEntityIds.clear();
    if (validId) {
      this.selectedEntityIds.add(validId);
    }
    this.primarySelectedId = validId;
    this.emitSelectionChanged();
  }

  public toggleEntitySelection(id: string): void {
    if (!this.entities.has(id)) return;
    if (this.selectedEntityIds.has(id)) {
      this.selectedEntityIds.delete(id);
      if (this.primarySelectedId === id) {
        const remaining = Array.from(this.selectedEntityIds);
        this.primarySelectedId = remaining.length > 0 ? remaining[remaining.length - 1] : null;
      }
    } else {
      this.selectedEntityIds.add(id);
      this.primarySelectedId = id;
    }
    this.emitSelectionChanged();
  }

  public selectEntityRange(targetId: string, orderedIds: string[]): void {
    if (!this.entities.has(targetId)) return;
    const anchorId = this.primarySelectedId;
    if (!anchorId || !orderedIds.includes(anchorId) || !orderedIds.includes(targetId)) {
      this.selectEntity(targetId);
      return;
    }

    const startIdx = orderedIds.indexOf(anchorId);
    const endIdx = orderedIds.indexOf(targetId);
    const low = Math.min(startIdx, endIdx);
    const high = Math.max(startIdx, endIdx);

    this.selectedEntityIds.clear();
    for (let i = low; i <= high; i++) {
      const id = orderedIds[i];
      if (this.entities.has(id)) {
        this.selectedEntityIds.add(id);
      }
    }
    this.primarySelectedId = targetId;
    this.emitSelectionChanged();
  }

  public clearSelection(): void {
    this.selectEntity(null);
  }

  private emitSelectionChanged(): void {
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
