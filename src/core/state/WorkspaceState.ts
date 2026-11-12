import * as THREE from 'three';
import { WorkspaceEntity } from '../models/Entity';
import { Mirror, MirrorConfig } from '../models/Mirror';
import { ReferenceObject, ReferenceObjectConfig, ReferenceShape } from '../models/ReferenceObject';

export type WorkspaceListener<T> = (data: T) => void;

/**
 * Central state store managing all 3D workspace entities (mirrors, reference objects) and selection.
 */
export class WorkspaceState {
  private readonly entities: Map<string, WorkspaceEntity> = new Map();
  private selectedEntityId: string | null = null;
  private mirrorCounter = 1;
  private refCounter = 1;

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
      zeroThickness: config?.zeroThickness ?? true
    });

    this.registerEntity(mirror);
    this.selectEntity(mirror.id);
    return mirror;
  }

  public createReferenceObject(shape: ReferenceShape, config?: Partial<ReferenceObjectConfig>): ReferenceObject {
    const shapeLabel = shape === 'cube' ? 'Cube' : 'Sphere';
    const name = config?.name ?? `${shapeLabel} ${this.refCounter++}`;
    const refObj = new ReferenceObject({
      name,
      shape,
      position: config?.position ?? new THREE.Vector3(1.5, shape === 'cube' ? 0.5 : 0.5, 0),
      rotation: config?.rotation ?? new THREE.Euler(0, 0, 0),
      scale: config?.scale ?? new THREE.Vector3(1, 1, 1),
      color: config?.color
    });

    this.registerEntity(refObj);
    this.selectEntity(refObj.id);
    return refObj;
  }

  private registerEntity(entity: WorkspaceEntity): void {
    this.entities.set(entity.id, entity);

    entity.subscribe(() => {
      for (const listener of this.entityUpdatedListeners) {
        listener(entity);
      }
    });

    for (const listener of this.entityAddedListeners) {
      listener(entity);
    }
  }

  public removeEntity(id: string): void {
    if (!this.entities.has(id)) return;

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
