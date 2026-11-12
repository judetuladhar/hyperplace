import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { Mirror } from '../core/models/Mirror';
import { ReferenceObject } from '../core/models/ReferenceObject';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface IEntityView {
  group: THREE.Group;
  mesh: THREE.Mesh;
  setSelected(selected: boolean): void;
  syncToModel(): void;
  rebuildFromVertices?: () => void;
  setVertexEditMode?: (enabled: boolean) => void;
  setSelectedVertexIndex?: (index: number | null) => void;
  getSelectedVertexIndex?: () => number | null;
  vertexHandles?: THREE.Mesh[];
}

export interface InteractionManagerOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  orbitControls: OrbitControls;
  workspaceState: WorkspaceState;
  getViewByEntityId: (id: string) => IEntityView | undefined;
  getAllViews: () => IEntityView[];
}

interface ScaleAnchorState {
  entityId: string;
  startScale: THREE.Vector3;
  startPosition: THREE.Vector3;
  startRotation: THREE.Euler;
  startVertices: THREE.Vector3[] | null;
  bounds: { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } | null;
}

export class InteractionManager {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly orbitControls: OrbitControls;
  private readonly workspaceState: WorkspaceState;
  private readonly getViewByEntityId: (id: string) => IEntityView | undefined;
  private readonly getAllViews: () => IEntityView[];

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly transformControls: TransformControls;

  private pointerDownCoord = { x: 0, y: 0 };
  private activeTransformMode: TransformMode = 'translate';
  private isGizmoDragging = false;
  private isVertexEditMode = false;
  private snapEnabled = false;
  private translationSnapStep = 0.5;
  private rotationSnapStep = (15 * Math.PI) / 180;

  private scaleAnchorState: ScaleAnchorState | null = null;
  private activeVertexHandle: THREE.Mesh | null = null;

  private readonly modeChangeListeners = new Set<(mode: TransformMode) => void>();
  private readonly vertexModeListeners = new Set<(enabled: boolean) => void>();
  private readonly snapChangeListeners = new Set<(enabled: boolean) => void>();

  constructor(options: InteractionManagerOptions) {
    this.scene = options.scene;
    this.camera = options.camera;
    this.renderer = options.renderer;
    this.orbitControls = options.orbitControls;
    this.workspaceState = options.workspaceState;
    this.getViewByEntityId = options.getViewByEntityId;
    this.getAllViews = options.getAllViews;

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.size = 0.85;
    this.transformControls.setMode(this.activeTransformMode);

    const transformHelper = this.transformControls.getHelper();
    this.scene.add(transformHelper);

    this.setupEventListeners();
    this.bindStateEvents();
  }

  private setupEventListeners(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);

    this.transformControls.addEventListener('dragging-changed', (event: unknown) => {
      const isDragging = Boolean((event as { value: boolean }).value);
      this.isGizmoDragging = isDragging;
      this.orbitControls.enabled = !isDragging;

      if (isDragging && this.activeTransformMode === 'scale' && !this.activeVertexHandle) {
        this.initScaleAnchor();
      } else if (!isDragging && this.scaleAnchorState) {
        this.finalizeScaleAnchor();
      }
    });

    this.transformControls.addEventListener('objectChange', () => {
      this.handleObjectChange();
    });

    window.addEventListener('keydown', this.handleKeyDown);
  }

  private bindStateEvents(): void {
    this.workspaceState.onSelectionChanged((selectedEntity) => {
      this.activeVertexHandle = null;

      for (const view of this.getAllViews()) {
        view.setSelected(false);
        if (view.setVertexEditMode) {
          view.setVertexEditMode(false);
        }
      }

      if (selectedEntity) {
        const view = this.getViewByEntityId(selectedEntity.id);
        if (view) {
          view.setSelected(true);
          if (this.isVertexEditMode && selectedEntity instanceof Mirror && view.setVertexEditMode) {
            view.setVertexEditMode(true);
            if (view.vertexHandles && view.vertexHandles.length > 0) {
              this.selectVertexHandle(view, 0);
              return;
            }
          }
          this.transformControls.attach(view.group);
          return;
        }
      }

      this.transformControls.detach();
    });

    this.workspaceState.onEntityRemoved((removedId) => {
      if (this.workspaceState.getSelectedEntityId() === removedId) {
        this.activeVertexHandle = null;
        this.transformControls.detach();
      }
    });
  }

  public setVertexEditMode(enabled: boolean): void {
    if (this.isVertexEditMode === enabled) return;
    this.isVertexEditMode = enabled;

    const selected = this.workspaceState.getSelectedEntity();
    if (selected && selected instanceof Mirror) {
      const view = this.getViewByEntityId(selected.id);
      if (view && view.setVertexEditMode) {
        view.setVertexEditMode(enabled);
        if (enabled) {
          this.setTransformMode('translate');
          if (view.vertexHandles && view.vertexHandles.length > 0) {
            this.selectVertexHandle(view, 0);
          }
        } else {
          this.activeVertexHandle = null;
          if (view.setSelectedVertexIndex) {
            view.setSelectedVertexIndex(null);
          }
          this.transformControls.attach(view.group);
        }
      }
    } else if (enabled) {
      this.isVertexEditMode = false;
    }

    for (const listener of this.vertexModeListeners) {
      listener(this.isVertexEditMode);
    }
  }

  public isVertexEditModeActive(): boolean {
    return this.isVertexEditMode;
  }

  public setSnapping(enabled: boolean, transStep = 0.5, rotStep = (15 * Math.PI) / 180): void {
    this.snapEnabled = enabled;
    this.translationSnapStep = transStep;
    this.rotationSnapStep = rotStep;

    if (enabled) {
      this.transformControls.setTranslationSnap(this.translationSnapStep);
      this.transformControls.setRotationSnap(this.rotationSnapStep);
    } else {
      this.transformControls.setTranslationSnap(null);
      this.transformControls.setRotationSnap(null);
    }

    for (const listener of this.snapChangeListeners) {
      listener(this.snapEnabled);
    }
  }

  public isSnappingEnabled(): boolean {
    return this.snapEnabled;
  }

  public selectVertexHandle(view: IEntityView, vertexIndex: number): void {
    if (!view.vertexHandles || vertexIndex < 0 || vertexIndex >= view.vertexHandles.length) return;

    this.activeVertexHandle = view.vertexHandles[vertexIndex];
    if (view.setSelectedVertexIndex) {
      view.setSelectedVertexIndex(vertexIndex);
    }
    this.transformControls.setMode('translate');
    this.transformControls.attach(this.activeVertexHandle);
  }

  private handleObjectChange(): void {
    const selected = this.workspaceState.getSelectedEntity();
    if (!selected) return;

    const view = this.getViewByEntityId(selected.id);
    if (!view) return;

    // Handle vertex position drag in Vertex Edit Mode
    if (this.isVertexEditMode && this.activeVertexHandle && selected instanceof Mirror) {
      const vertexIndex = this.activeVertexHandle.userData.vertexIndex as number;

      // Apply snap if active
      if (this.snapEnabled) {
        this.activeVertexHandle.position.x = Math.round(this.activeVertexHandle.position.x / 0.25) * 0.25;
        this.activeVertexHandle.position.y = Math.round(this.activeVertexHandle.position.y / 0.25) * 0.25;
        this.activeVertexHandle.position.z = 0; // maintain coplanar sheet
      }

      // Check corner-to-corner snapping with other mirrors
      this.applyVertexCornerSnapping(selected, this.activeVertexHandle.position);

      selected.updateVertex(vertexIndex, this.activeVertexHandle.position);
      if (view.rebuildFromVertices) {
        view.rebuildFromVertices();
      }
      return;
    }

    // Unilateral scaling in Object Mode
    if (this.isGizmoDragging && this.activeTransformMode === 'scale' && this.scaleAnchorState) {
      const axis = (this.transformControls as unknown as { axis: string | null }).axis ?? 'XYZ';
      const startScale = this.scaleAnchorState.startScale;

      const sx = Math.max(0.01, view.group.scale.x / (startScale.x || 1));
      const sy = Math.max(0.01, view.group.scale.y / (startScale.y || 1));
      const sz = Math.max(0.01, view.group.scale.z / (startScale.z || 1));

      if (selected instanceof Mirror && this.scaleAnchorState.startVertices && this.scaleAnchorState.bounds) {
        const b = this.scaleAnchorState.bounds;
        const newVertices: THREE.Vector3[] = [];

        const affectsX = axis.search('X') !== -1 || axis === 'XYZ';
        const affectsY = axis.search('Y') !== -1 || axis === 'XYZ';

        for (const v0 of this.scaleAnchorState.startVertices) {
          const newX = affectsX ? b.minX + (v0.x - b.minX) * sx : v0.x;
          const newY = affectsY ? b.minY + (v0.y - b.minY) * sy : v0.y;
          const newZ = v0.z;
          newVertices.push(new THREE.Vector3(newX, newY, newZ));
        }

        selected.setLocalVertices(newVertices);
        if (view.rebuildFromVertices) {
          view.rebuildFromVertices();
        }
        return;
      }

      if (selected instanceof ReferenceObject) {
        const affectsX = axis.search('X') !== -1 || axis === 'XYZ';
        const affectsY = axis.search('Y') !== -1 || axis === 'XYZ';
        const affectsZ = axis.search('Z') !== -1 || axis === 'XYZ';

        const shiftLocal = new THREE.Vector3(
          affectsX ? ((sx - 1) * this.scaleAnchorState.startScale.x) / 2 : 0,
          affectsY ? ((sy - 1) * this.scaleAnchorState.startScale.y) / 2 : 0,
          affectsZ ? ((sz - 1) * this.scaleAnchorState.startScale.z) / 2 : 0
        );

        const quat = new THREE.Quaternion().setFromEuler(this.scaleAnchorState.startRotation);
        shiftLocal.applyQuaternion(quat);

        const newPos = this.scaleAnchorState.startPosition.clone().add(shiftLocal);
        const newScale = new THREE.Vector3(
          affectsX ? this.scaleAnchorState.startScale.x * sx : this.scaleAnchorState.startScale.x,
          affectsY ? this.scaleAnchorState.startScale.y * sy : this.scaleAnchorState.startScale.y,
          affectsZ ? this.scaleAnchorState.startScale.z * sz : this.scaleAnchorState.startScale.z
        );

        selected.position.copy(newPos);
        selected.scale.copy(newScale);
        view.group.position.copy(newPos);
        view.group.scale.copy(newScale);
        selected.notifyChanged();
        return;
      }
    }

    view.syncToModel();
  }

  private applyVertexCornerSnapping(currentMirror: Mirror, localPos: THREE.Vector3): void {
    if (!this.snapEnabled) return;

    const currentMatrix = currentMirror.getMatrix();
    const currentWorldPos = localPos.clone().applyMatrix4(currentMatrix);
    const snapThreshold = 0.2; // 20cm magnetic threshold

    for (const entity of this.workspaceState.getAllEntities()) {
      if (!(entity instanceof Mirror) || entity.id === currentMirror.id) continue;

      const otherWorldVerts = entity.getWorldVertices();
      for (const otherWorldV of otherWorldVerts) {
        if (currentWorldPos.distanceTo(otherWorldV) < snapThreshold) {
          // Snap world pos to other mirror's vertex, then convert back to local pos
          const invMatrix = currentMatrix.clone().invert();
          const snappedLocal = otherWorldV.clone().applyMatrix4(invMatrix);
          localPos.x = snappedLocal.x;
          localPos.y = snappedLocal.y;
          localPos.z = 0;
          return;
        }
      }
    }
  }

  private initScaleAnchor(): void {
    const selected = this.workspaceState.getSelectedEntity();
    if (!selected) return;

    if (selected instanceof Mirror) {
      const verts = selected.localVertices.map((v) => v.clone());
      let minX = Infinity, maxX = -Infinity;
      let minY = Infinity, maxY = -Infinity;
      let minZ = Infinity, maxZ = -Infinity;

      for (const v of verts) {
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.y < minY) minY = v.y;
        if (v.y > maxY) maxY = v.y;
        if (v.z < minZ) minZ = v.z;
        if (v.z > maxZ) maxZ = v.z;
      }

      this.scaleAnchorState = {
        entityId: selected.id,
        startScale: selected.scale.clone(),
        startPosition: selected.position.clone(),
        startRotation: selected.rotation.clone(),
        startVertices: verts,
        bounds: { minX, maxX, minY, maxY, minZ, maxZ }
      };
    } else if (selected instanceof ReferenceObject) {
      this.scaleAnchorState = {
        entityId: selected.id,
        startScale: selected.scale.clone(),
        startPosition: selected.position.clone(),
        startRotation: selected.rotation.clone(),
        startVertices: null,
        bounds: null
      };
    }
  }

  private finalizeScaleAnchor(): void {
    const selected = this.workspaceState.getSelectedEntity();
    if (selected && selected instanceof Mirror) {
      const view = this.getViewByEntityId(selected.id);
      if (view) {
        view.group.scale.set(1, 1, 1);
        selected.scale.set(1, 1, 1);
        selected.notifyChanged();
      }
    }
    this.scaleAnchorState = null;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownCoord = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.isGizmoDragging) return;

    const dx = event.clientX - this.pointerDownCoord.x;
    const dy = event.clientY - this.pointerDownCoord.y;
    if (Math.hypot(dx, dy) > 5) return;

    const target = event.target as HTMLElement;
    if (target !== this.renderer.domElement) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);

    const selected = this.workspaceState.getSelectedEntity();

    // In Vertex Edit Mode: prioritize clicking vertex handles
    if (this.isVertexEditMode && selected instanceof Mirror) {
      const view = this.getViewByEntityId(selected.id);
      if (view && view.vertexHandles && view.vertexHandles.length > 0) {
        const handleHits = this.raycaster.intersectObjects(view.vertexHandles, false);
        if (handleHits.length > 0) {
          const hitHandle = handleHits[0].object as THREE.Mesh;
          const vertexIndex = hitHandle.userData?.vertexIndex as number | undefined;
          if (typeof vertexIndex === 'number') {
            this.selectVertexHandle(view, vertexIndex);
            return;
          }
        }
      }
    }

    // Object mode raycasting
    const meshes: THREE.Mesh[] = [];
    for (const view of this.getAllViews()) {
      meshes.push(view.mesh);
    }

    const intersects = this.raycaster.intersectObjects(meshes, false);
    if (intersects.length > 0) {
      const hitMesh = intersects[0].object as THREE.Mesh;
      const entityId = hitMesh.userData?.entityId as string | undefined;
      if (entityId) {
        this.workspaceState.selectEntity(entityId);
        return;
      }
    }

    this.workspaceState.selectEntity(null);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === 't') {
      this.setTransformMode('translate');
    } else if (key === 'r') {
      this.setTransformMode('rotate');
    } else if (key === 'g') {
      this.setTransformMode('scale');
    } else if (key === 'v') {
      this.setVertexEditMode(!this.isVertexEditMode);
    } else if (key === 'x') {
      this.setSnapping(!this.snapEnabled);
    } else if (key === 'escape') {
      if (this.isVertexEditMode) {
        this.setVertexEditMode(false);
      } else {
        this.workspaceState.selectEntity(null);
      }
    } else if (key === 'delete' || key === 'backspace') {
      const selected = this.workspaceState.getSelectedEntity();
      if (selected) {
        this.workspaceState.removeEntity(selected.id);
      }
    }
  };

  public setTransformMode(mode: TransformMode): void {
    this.activeTransformMode = mode;
    this.transformControls.setMode(mode);

    for (const listener of this.modeChangeListeners) {
      listener(mode);
    }
  }

  public getTransformMode(): TransformMode {
    return this.activeTransformMode;
  }

  public onModeChange(listener: (mode: TransformMode) => void): () => void {
    this.modeChangeListeners.add(listener);
    return () => this.modeChangeListeners.delete(listener);
  }

  public onVertexEditModeChange(listener: (enabled: boolean) => void): () => void {
    this.vertexModeListeners.add(listener);
    return () => this.vertexModeListeners.delete(listener);
  }

  public onSnappingChange(listener: (enabled: boolean) => void): () => void {
    this.snapChangeListeners.add(listener);
    return () => this.snapChangeListeners.delete(listener);
  }

  public dispose(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.transformControls.dispose();
  }
}
