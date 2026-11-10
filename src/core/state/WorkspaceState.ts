import * as THREE from 'three';
import { Mirror, MirrorConfig } from '../models/Mirror';

export type WorkspaceListener<T> = (data: T) => void;

/**
 * Central state store managing mirror entities and selection state.
 */
export class WorkspaceState {
  private readonly mirrors: Map<string, Mirror> = new Map();
  private selectedMirrorId: string | null = null;
  private mirrorCounter = 1;

  private readonly mirrorAddedListeners: Set<WorkspaceListener<Mirror>> = new Set();
  private readonly mirrorRemovedListeners: Set<WorkspaceListener<string>> = new Set();
  private readonly selectionListeners: Set<WorkspaceListener<Mirror | null>> = new Set();
  private readonly mirrorUpdatedListeners: Set<WorkspaceListener<Mirror>> = new Set();

  public getAllMirrors(): Mirror[] {
    return Array.from(this.mirrors.values());
  }

  public getMirror(id: string): Mirror | undefined {
    return this.mirrors.get(id);
  }

  public getSelectedMirror(): Mirror | null {
    if (!this.selectedMirrorId) return null;
    return this.mirrors.get(this.selectedMirrorId) ?? null;
  }

  public getSelectedMirrorId(): string | null {
    return this.selectedMirrorId;
  }

  public createSquareMirror(config?: Partial<MirrorConfig>): Mirror {
    const name = config?.name ?? `Mirror ${this.mirrorCounter++}`;
    const mirror = new Mirror({
      name,
      position: config?.position ?? new THREE.Vector3(0, 1, 0),
      rotation: config?.rotation ?? new THREE.Euler(0, 0, 0),
      scale: config?.scale ?? new THREE.Vector3(1, 1, 1),
      localVertices: config?.localVertices
    });

    this.mirrors.set(mirror.id, mirror);

    mirror.subscribe(() => {
      for (const listener of this.mirrorUpdatedListeners) {
        listener(mirror);
      }
    });

    for (const listener of this.mirrorAddedListeners) {
      listener(mirror);
    }

    this.selectMirror(mirror.id);
    return mirror;
  }

  public removeMirror(id: string): void {
    if (!this.mirrors.has(id)) return;

    this.mirrors.delete(id);

    if (this.selectedMirrorId === id) {
      this.selectMirror(null);
    }

    for (const listener of this.mirrorRemovedListeners) {
      listener(id);
    }
  }

  public selectMirror(id: string | null): void {
    if (this.selectedMirrorId === id) return;

    this.selectedMirrorId = id && this.mirrors.has(id) ? id : null;
    const selected = this.getSelectedMirror();

    for (const listener of this.selectionListeners) {
      listener(selected);
    }
  }

  public onMirrorAdded(listener: WorkspaceListener<Mirror>): () => void {
    this.mirrorAddedListeners.add(listener);
    return () => this.mirrorAddedListeners.delete(listener);
  }

  public onMirrorRemoved(listener: WorkspaceListener<string>): () => void {
    this.mirrorRemovedListeners.add(listener);
    return () => this.mirrorRemovedListeners.delete(listener);
  }

  public onSelectionChanged(listener: WorkspaceListener<Mirror | null>): () => void {
    this.selectionListeners.add(listener);
    return () => this.selectionListeners.delete(listener);
  }

  public onMirrorUpdated(listener: WorkspaceListener<Mirror>): () => void {
    this.mirrorUpdatedListeners.add(listener);
    return () => this.mirrorUpdatedListeners.delete(listener);
  }
}

