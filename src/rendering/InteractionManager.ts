import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { WorkspaceEntity, RotationAxisMode } from '../core/models/Entity';
import { Mirror } from '../core/models/Mirror';
import { MirrorGroup } from '../core/models/MirrorGroup';
import { ReferenceObject } from '../core/models/ReferenceObject';
import { TransformCommand, BatchCommand, captureTransformSnapshot, TransformSnapshot } from '../core/history/Command';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface IEntityView {
  group: THREE.Group;
  mesh?: THREE.Mesh;
  getHitMeshes?: () => THREE.Mesh[];
  setSelected(selected: boolean): void;
  syncToModel(): void;
  syncFromModel(): void;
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
  onTogglePresentationMode?: () => void;
  isPresentationModeActive?: () => boolean;
  onPresentationUnassignedKey?: () => void;
  onToggleManual?: () => void;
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
  private readonly onTogglePresentationMode?: () => void;
  private readonly isPresentationModeActive?: () => boolean;
  private readonly onPresentationUnassignedKey?: () => void;
  private readonly onToggleManual?: () => void;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly transformControls: TransformControls;
  private readonly axisProxy: THREE.Object3D;
  private readonly multiSelectProxy: THREE.Object3D;
  private readonly fixedAnchorPoint = new THREE.Vector3();
  private readonly dragStartEntityPosition = new THREE.Vector3();
  private readonly dragStartEntityRotation = new THREE.Euler();
  private readonly dragStartEntityQuaternion = new THREE.Quaternion();
  private readonly dragStartProxyQuaternion = new THREE.Quaternion();

  private readonly multiStartProxyPos = new THREE.Vector3();
  private readonly multiStartProxyQuat = new THREE.Quaternion();
  private readonly multiStartProxyScale = new THREE.Vector3(1, 1, 1);
  private multiDragTargets: Array<{
    entity: WorkspaceEntity;
    startSnapshot: TransformSnapshot;
    startPos: THREE.Vector3;
    startQuat: THREE.Quaternion;
    startScale: THREE.Vector3;
  }> = [];

  private readonly axisVisualizerGroup: THREE.Group;
  private readonly axisLine: THREE.Line;
  private readonly axisAnchorDot: THREE.Mesh;

  private pointerDownCoord = { x: 0, y: 0 };
  private activeTransformMode: TransformMode = 'translate';
  private isGizmoDragging = false;
  private isVertexEditMode = false;
  private isUsingAxisProxy = false;
  private isUsingMultiSelectProxy = false;
  private snapEnabled = false;
  private translationSnapStep = 0.5;
  private rotationSnapStep = (15 * Math.PI) / 180;

  private scaleAnchorState: ScaleAnchorState | null = null;
  private activeVertexHandle: THREE.Mesh | null = null;
  private dragStartTransform: TransformSnapshot | null = null;

  private isPickingEdge = false;
  private edgePickCallback: ((anchor: THREE.Vector3, direction: THREE.Vector3) => void) | null = null;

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
    this.onTogglePresentationMode = options.onTogglePresentationMode;
    this.isPresentationModeActive = options.isPresentationModeActive;
    this.onPresentationUnassignedKey = options.onPresentationUnassignedKey;
    this.onToggleManual = options.onToggleManual;

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.size = 0.85;
    this.transformControls.setMode(this.activeTransformMode);

    const transformHelper = this.transformControls.getHelper();
    this.scene.add(transformHelper);

    this.axisProxy = new THREE.Object3D();
    this.axisProxy.name = 'RotationAxisProxyObject';
    this.scene.add(this.axisProxy);

    this.multiSelectProxy = new THREE.Object3D();
    this.multiSelectProxy.name = 'MultiSelectProxyObject';
    this.scene.add(this.multiSelectProxy);

    // 3D Axis Visualizer
    this.axisVisualizerGroup = new THREE.Group();
    this.axisVisualizerGroup.name = 'RotationAxisVisualizer';
    this.scene.add(this.axisVisualizerGroup);

    const lineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -15, 0),
      new THREE.Vector3(0, 15, 0)
    ]);
    const lineMat = new THREE.LineDashedMaterial({
      color: 0x38bdf8,
      dashSize: 0.35,
      gapSize: 0.18,
      transparent: true,
      opacity: 0.85,
      depthTest: false
    });
    this.axisLine = new THREE.Line(lineGeo, lineMat);
    this.axisLine.computeLineDistances();
    this.axisVisualizerGroup.add(this.axisLine);

    const dotGeo = new THREE.SphereGeometry(0.065, 12, 12);
    const dotMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      depthTest: false
    });
    this.axisAnchorDot = new THREE.Mesh(dotGeo, dotMat);
    this.axisVisualizerGroup.add(this.axisAnchorDot);
    this.axisVisualizerGroup.visible = false;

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

      if (this.isUsingMultiSelectProxy) {
        if (isDragging) {
          this.multiStartProxyPos.copy(this.multiSelectProxy.position);
          this.multiStartProxyQuat.copy(this.multiSelectProxy.quaternion);
          this.multiStartProxyScale.copy(this.multiSelectProxy.scale);
          this.multiDragTargets = this.workspaceState.getEffectiveTransformTargets().map((entity) => ({
            entity,
            startSnapshot: captureTransformSnapshot(entity),
            startPos: entity.position.clone(),
            startQuat: new THREE.Quaternion().setFromEuler(entity.rotation),
            startScale: entity.scale.clone()
          }));
        } else if (this.multiDragTargets.length > 0) {
          const commands: TransformCommand[] = [];
          for (const item of this.multiDragTargets) {
            const currentTransform = captureTransformSnapshot(item.entity);
            const posChanged = !this.isVectorEqual(item.entity.position, item.startSnapshot.position);
            const rotChanged = !this.isEulerEqual(item.entity.rotation, item.startSnapshot.rotation);
            const scaleChanged = !this.isVectorEqual(item.entity.scale, item.startSnapshot.scale);
            if (posChanged || rotChanged || scaleChanged) {
              commands.push(
                new TransformCommand(
                  this.workspaceState,
                  item.entity.id,
                  item.startSnapshot,
                  currentTransform,
                  `Transform ${item.entity.name}`
                )
              );
            }
          }
          if (commands.length > 0) {
            this.workspaceState.history.push(
              new BatchCommand(commands, `Transform ${commands.length} entities`)
            );
          }
          this.multiDragTargets = [];
          this.syncMultiSelectProxy();
        }
        return;
      }

      const selected = this.workspaceState.getSelectedEntity();

      if (isDragging) {
        if (selected) {
          this.dragStartTransform = captureTransformSnapshot(selected);
          this.dragStartEntityPosition.copy(selected.position);
          this.dragStartEntityRotation.copy(selected.rotation);
          this.dragStartEntityQuaternion.setFromEuler(selected.rotation);
          this.dragStartProxyQuaternion.copy(this.axisProxy.quaternion);

          const axisInfo = selected.getRotationAxis();
          this.fixedAnchorPoint.copy(axisInfo.anchor);
        }
        if (this.activeTransformMode === 'scale' && !this.activeVertexHandle) {
          this.initScaleAnchor();
        }
      } else {
        if (this.scaleAnchorState) {
          this.finalizeScaleAnchor();
        }

        if (selected && this.dragStartTransform) {
          const currentTransform = captureTransformSnapshot(selected);
          const posChanged = !this.isVectorEqual(selected.position, this.dragStartTransform.position);
          const rotChanged = !this.isEulerEqual(selected.rotation, this.dragStartTransform.rotation);
          const scaleChanged = !this.isVectorEqual(selected.scale, this.dragStartTransform.scale);
          const vertsChanged = selected instanceof Mirror && this.dragStartTransform.localVertices
            ? !this.areVerticesEqual(selected.localVertices, this.dragStartTransform.localVertices)
            : false;

          if (posChanged || rotChanged || scaleChanged || vertsChanged) {
            if (this.activeTransformMode === 'translate' && selected instanceof Mirror) {
              if (selected.rotationAxisMode === 'left_edge' || selected.rotationAxisMode === 'right_edge') {
                selected.customAxisAnchor.copy(selected.getHingeWorldPosition());
              }
            }

            this.workspaceState.history.push(
              new TransformCommand(
                this.workspaceState,
                selected.id,
                this.dragStartTransform,
                currentTransform,
                `Transform ${selected.name}`
              )
            );
          }
          this.dragStartTransform = null;
        }

        if (selected) {
          const axisInfo = selected.getRotationAxis();
          if (axisInfo.isCustom) {
            this.syncAxisProxy(selected);
          }
        }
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

      const selectedIds = this.workspaceState.getSelectedEntityIds();
      for (const id of selectedIds) {
        const view = this.getViewByEntityId(id);
        if (view) {
          view.setSelected(true);
        }
      }

      const effectiveTargets = this.workspaceState.getEffectiveTransformTargets();
      if (effectiveTargets.length > 1) {
        this.isUsingMultiSelectProxy = true;
        this.isUsingAxisProxy = false;
        this.axisVisualizerGroup.visible = false;
        this.syncMultiSelectProxy();
        this.transformControls.attach(this.multiSelectProxy);
        return;
      }

      this.isUsingMultiSelectProxy = false;

      if (selectedEntity) {
        const view = this.getViewByEntityId(selectedEntity.id);
        if (view) {
          if (this.isVertexEditMode && selectedEntity instanceof Mirror && view.setVertexEditMode) {
            view.setVertexEditMode(true);
            if (view.vertexHandles && view.vertexHandles.length > 0) {
              this.selectVertexHandle(view, 0);
              return;
            }
          }
          this.updateGizmoAttachment(selectedEntity);
          return;
        }
      }

      this.transformControls.detach();
      this.axisVisualizerGroup.visible = false;
    });

    this.workspaceState.onEntityUpdated((entity) => {
      if (this.isUsingMultiSelectProxy) {
        if (!this.isGizmoDragging) {
          this.syncMultiSelectProxy();
        }
        return;
      }

      const selected = this.workspaceState.getSelectedEntity();
      if (selected && selected.id === entity.id) {
        const view = this.getViewByEntityId(entity.id);
        if (view) {
          if (!this.isGizmoDragging) {
            view.syncFromModel();
          }
          const axisInfo = entity.getRotationAxis();
          if (axisInfo.isCustom) {
            if (this.isGizmoDragging) {
              this.updateAxisVisualizer(entity);
            } else {
              this.syncAxisProxy(entity);
            }
          } else {
            this.axisVisualizerGroup.visible = false;
          }
        }
      }
    });

    this.workspaceState.onEntityRemoved((removedId) => {
      const activeObj = this.transformControls.object;
      const isTargetRemoved =
        activeObj?.userData?.entityId === removedId ||
        this.activeVertexHandle?.userData?.entityId === removedId ||
        this.workspaceState.getSelectedEntityId() === removedId;

      if (isTargetRemoved) {
        this.activeVertexHandle = null;
        this.transformControls.detach();
        this.axisVisualizerGroup.visible = false;
      }
    });
  }

  public isDraggingGizmo(): boolean {
    return this.isGizmoDragging;
  }

  public syncMultiSelectProxy(): void {
    const targets = this.workspaceState.getEffectiveTransformTargets();
    if (targets.length === 0) return;

    const centroid = new THREE.Vector3();
    for (const target of targets) {
      centroid.add(target.position);
    }
    centroid.divideScalar(targets.length);

    this.multiSelectProxy.position.copy(centroid);
    this.multiSelectProxy.quaternion.identity();
    this.multiSelectProxy.scale.set(1, 1, 1);
  }

  public updateGizmoAttachment(entity: WorkspaceEntity): void {
    if (this.isUsingMultiSelectProxy) return;

    const view = this.getViewByEntityId(entity.id);
    if (!view) return;

    const axisInfo = entity.getRotationAxis();
    if (axisInfo.isCustom && this.activeTransformMode === 'rotate') {
      this.isUsingAxisProxy = true;
      this.syncAxisProxy(entity);
      this.transformControls.attach(this.axisProxy);
    } else {
      this.isUsingAxisProxy = false;
      this.transformControls.attach(view.group);
      this.updateAxisVisualizer(entity);
    }
  }

  public syncAxisProxy(entity: WorkspaceEntity): void {
    const axisInfo = entity.getRotationAxis();
    this.axisProxy.position.copy(axisInfo.anchor);

    const defaultY = new THREE.Vector3(0, 1, 0);
    const quat = new THREE.Quaternion();
    if (defaultY.dot(axisInfo.direction) < -0.9999) {
      quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    } else {
      quat.setFromUnitVectors(defaultY, axisInfo.direction);
    }
    this.axisProxy.quaternion.copy(quat);
    this.fixedAnchorPoint.copy(axisInfo.anchor);

    this.updateAxisVisualizer(entity);
  }

  private updateAxisVisualizer(entity: WorkspaceEntity): void {
    const axisInfo = entity.getRotationAxis();
    if (!axisInfo.isCustom) {
      this.axisVisualizerGroup.visible = false;
      return;
    }

    this.axisVisualizerGroup.visible = true;
    const p1 = axisInfo.anchor.clone().addScaledVector(axisInfo.direction, -15);
    const p2 = axisInfo.anchor.clone().addScaledVector(axisInfo.direction, 15);

    const positions = new Float32Array([
      p1.x, p1.y, p1.z,
      p2.x, p2.y, p2.z
    ]);
    this.axisLine.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.axisLine.geometry.computeBoundingSphere();
    this.axisLine.computeLineDistances();

    this.axisAnchorDot.position.copy(axisInfo.anchor);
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
          this.updateGizmoAttachment(selected);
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
    if (this.isUsingMultiSelectProxy && this.multiDragTargets.length > 0) {
      const deltaPos = this.multiSelectProxy.position.clone().sub(this.multiStartProxyPos);
      const deltaQuat = this.multiSelectProxy.quaternion
        .clone()
        .multiply(this.multiStartProxyQuat.clone().invert());
      const scaleRatio = new THREE.Vector3(
        this.multiSelectProxy.scale.x / (this.multiStartProxyScale.x || 1),
        this.multiSelectProxy.scale.y / (this.multiStartProxyScale.y || 1),
        this.multiSelectProxy.scale.z / (this.multiStartProxyScale.z || 1)
      );

      for (const item of this.multiDragTargets) {
        const rel = item.startPos.clone().sub(this.multiStartProxyPos);
        rel.multiply(scaleRatio);
        rel.applyQuaternion(deltaQuat);
        const newPos = this.multiStartProxyPos.clone().add(deltaPos).add(rel);
        const newQuat = deltaQuat.clone().multiply(item.startQuat);
        const newEuler = new THREE.Euler().setFromQuaternion(newQuat, item.entity.rotation.order);
        const newScale = new THREE.Vector3(
          Math.max(0.01, item.startScale.x * scaleRatio.x),
          Math.max(0.01, item.startScale.y * scaleRatio.y),
          Math.max(0.01, item.startScale.z * scaleRatio.z)
        );

        const view = this.getViewByEntityId(item.entity.id);
        if (view) {
          view.group.position.copy(newPos);
          view.group.quaternion.copy(newQuat);
          view.group.scale.copy(newScale);
        }

        item.entity.setTransform(newPos, newEuler, newScale);
      }
      return;
    }

    const selected = this.workspaceState.getSelectedEntity();
    if (!selected) return;

    const view = this.getViewByEntityId(selected.id);
    if (!view) return;

    if (this.isVertexEditMode && this.activeVertexHandle && selected instanceof Mirror) {
      const vertexIndex = this.activeVertexHandle.userData.vertexIndex as number;

      if (this.snapEnabled) {
        this.activeVertexHandle.position.x = Math.round(this.activeVertexHandle.position.x / 0.25) * 0.25;
        this.activeVertexHandle.position.y = Math.round(this.activeVertexHandle.position.y / 0.25) * 0.25;
        this.activeVertexHandle.position.z = 0;
      }

      this.applyVertexCornerSnapping(selected, this.activeVertexHandle.position);
      selected.updateVertex(vertexIndex, this.activeVertexHandle.position);
      if (view.rebuildFromVertices) {
        view.rebuildFromVertices();
      }
      return;
    }

    if (this.isUsingAxisProxy && this.activeTransformMode === 'rotate') {
      const deltaQuat = this.axisProxy.quaternion.clone().multiply(this.dragStartProxyQuaternion.clone().invert());

      // Arbitrary-axis matrix conjugation around line (fixedAnchorPoint, axisDir)
      const v = this.dragStartEntityPosition.clone().sub(this.fixedAnchorPoint);
      v.applyQuaternion(deltaQuat);
      const newPos = this.fixedAnchorPoint.clone().add(v);

      const newQuat = deltaQuat.clone().multiply(this.dragStartEntityQuaternion);
      const newEuler = new THREE.Euler().setFromQuaternion(newQuat, selected.rotation.order);

      selected.position.copy(newPos);
      selected.rotation.copy(newEuler);
      view.group.position.copy(newPos);
      view.group.quaternion.copy(newQuat);
      selected.notifyChanged();
      return;
    }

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
          newVertices.push(new THREE.Vector3(newX, newY, v0.z));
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

    if (this.isGizmoDragging && this.activeTransformMode === 'translate' && selected instanceof Mirror) {
      this.applyMirrorAdjacencySnapping(selected, view.group);
    }
  }

  private applyMirrorAdjacencySnapping(currentMirror: Mirror, group: THREE.Group): void {
    const currentVerts = currentMirror.getWorldVertices();
    if (currentVerts.length < 2) return;
    const snapThreshold = 0.35;

    const getEdgeMidpoints = (verts: THREE.Vector3[]): THREE.Vector3[] => {
      const midpoints: THREE.Vector3[] = [];
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i];
        const b = verts[(i + 1) % verts.length];
        midpoints.push(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5));
      }
      return midpoints;
    };

    const currentEdgeMidpoints = getEdgeMidpoints(currentVerts);

    let bestDelta: THREE.Vector3 | null = null;
    let bestDist = snapThreshold;

    for (const entity of this.workspaceState.getAllEntities()) {
      if (!(entity instanceof Mirror) || entity.id === currentMirror.id) continue;

      const otherVerts = entity.getWorldVertices();
      if (otherVerts.length < 2) continue;
      const otherEdgeMidpoints = getEdgeMidpoints(otherVerts);

      for (const myEdge of currentEdgeMidpoints) {
        for (const otherEdge of otherEdgeMidpoints) {
          const d = myEdge.distanceTo(otherEdge);
          if (d < bestDist) {
            bestDist = d;
            bestDelta = new THREE.Vector3().subVectors(otherEdge, myEdge);
          }
        }
      }

      for (const myVert of currentVerts) {
        for (const otherVert of otherVerts) {
          const d = myVert.distanceTo(otherVert);
          if (d < bestDist) {
            bestDist = d;
            bestDelta = new THREE.Vector3().subVectors(otherVert, myVert);
          }
        }
      }
    }

    if (bestDelta) {
      group.position.add(bestDelta);
      currentMirror.position.copy(group.position);
      currentMirror.notifyChanged();
    }
  }

  private applyVertexCornerSnapping(currentMirror: Mirror, localPos: THREE.Vector3): void {
    if (!this.snapEnabled) return;

    const currentMatrix = currentMirror.getMatrix();
    const currentWorldPos = localPos.clone().applyMatrix4(currentMatrix);
    const snapThreshold = 0.2;

    for (const entity of this.workspaceState.getAllEntities()) {
      if (!(entity instanceof Mirror) || entity.id === currentMirror.id) continue;

      const otherWorldVerts = entity.getWorldVertices();
      for (const otherWorldV of otherWorldVerts) {
        if (currentWorldPos.distanceTo(otherWorldV) < snapThreshold) {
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

    if (this.isPickingEdge && this.edgePickCallback) {
      const pickedEdge = this.findClosestEdgeToRay(this.raycaster.ray);
      if (pickedEdge) {
        const cb = this.edgePickCallback;
        this.isPickingEdge = false;
        this.edgePickCallback = null;
        cb(pickedEdge.midpoint, pickedEdge.direction);
        return;
      }
    }

    const selected = this.workspaceState.getSelectedEntity();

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

    const meshes: THREE.Mesh[] = [];
    for (const view of this.getAllViews()) {
      if (view.getHitMeshes) {
        meshes.push(...view.getHitMeshes());
      } else if (view.mesh) {
        meshes.push(view.mesh);
      }
    }

    const intersects = this.raycaster.intersectObjects(meshes, false);
    if (intersects.length > 0) {
      const hitMesh = intersects[0].object as THREE.Mesh;
      const entityId = hitMesh.userData?.entityId as string | undefined;
      if (entityId) {
        if (event.ctrlKey || event.metaKey || event.shiftKey) {
          this.workspaceState.toggleEntitySelection(entityId);
        } else {
          this.workspaceState.selectEntity(entityId);
        }
        return;
      }
    }

    if (!event.ctrlKey && !event.metaKey && !event.shiftKey) {
      this.workspaceState.selectEntity(null);
    }
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    const isCtrlOrCmd = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (this.isPresentationModeActive?.()) {
      if (key === 'escape' || (!isCtrlOrCmd && !event.altKey && key === 'z')) {
        event.preventDefault();
        this.onTogglePresentationMode?.();
        return;
      }
      const flightKeys = [
        'w', 'a', 's', 'd', 'q', 'e', ' ', 'shift',
        'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
        'control', 'meta', 'alt'
      ];
      if (flightKeys.includes(key)) {
        return;
      }
      this.onPresentationUnassignedKey?.();
      return;
    }

    if (isCtrlOrCmd && key === 'z' && !event.shiftKey) {
      event.preventDefault();
      this.workspaceState.history.undo();
      return;
    }

    if (
      (isCtrlOrCmd && event.key.toLowerCase() === 'y') ||
      (isCtrlOrCmd && event.shiftKey && (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y'))
    ) {
      event.preventDefault();
      this.workspaceState.history.redo();
      return;
    }

    if (isCtrlOrCmd && key === 'c') {
      event.preventDefault();
      this.workspaceState.copySelectedEntities();
      return;
    }

    if (isCtrlOrCmd && key === 'v') {
      event.preventDefault();
      this.workspaceState.pasteClipboard();
      return;
    }

    if (isCtrlOrCmd && event.shiftKey && key === 'g') {
      event.preventDefault();
      const selected = this.workspaceState.getSelectedEntity();
      if (selected instanceof MirrorGroup) {
        this.workspaceState.ungroupEntity(selected.id);
      }
      return;
    }

    if (isCtrlOrCmd && !event.shiftKey && key === 'g') {
      event.preventDefault();
      this.workspaceState.groupSelectedEntities('custom');
      return;
    }

    if (!isCtrlOrCmd && !event.altKey && key === 'z') {
      this.onTogglePresentationMode?.();
      return;
    }

    if (!isCtrlOrCmd && !event.altKey && key === 'm') {
      this.onToggleManual?.();
      return;
    }

    if (!isCtrlOrCmd && !event.altKey && key === 'f') {
      const targets = this.workspaceState.getEffectiveTransformTargets();
      const focusTarget = new THREE.Vector3(0, 0.8, 0);
      if (targets.length > 0) {
        focusTarget.set(0, 0, 0);
        for (const t of targets) {
          focusTarget.add(t.position);
        }
        focusTarget.divideScalar(targets.length);
      }
      const delta = focusTarget.clone().sub(this.orbitControls.target);
      this.orbitControls.target.copy(focusTarget);
      this.camera.position.add(delta);
      this.orbitControls.update();
      return;
    }

    if (key === 't') {
      this.setTransformMode('translate');
    } else if (key === 'r') {
      this.setTransformMode('rotate');
    } else if (key === 'g') {
      this.setTransformMode('scale');
    } else if (key === 'h') {
      const selected = this.workspaceState.getSelectedEntity();
      if (selected) {
        if (selected instanceof Mirror) {
          const nextMode: Record<RotationAxisMode, RotationAxisMode> = {
            center: 'left_edge',
            left_edge: 'right_edge',
            right_edge: 'custom',
            custom: 'center'
          };
          const next = nextMode[selected.rotationAxisMode] ?? 'center';
          selected.setRotationAxisMode(next);
        } else {
          selected.setRotationAxisMode(selected.rotationAxisMode === 'custom' ? 'center' : 'custom');
        }
        this.updateGizmoAttachment(selected);
      }
    } else if (key === 'v') {
      this.setVertexEditMode(!this.isVertexEditMode);
    } else if (key === 'x') {
      this.setSnapping(!this.snapEnabled);
    } else if (key === 'escape') {
      if (this.isPresentationModeActive?.()) {
        this.onTogglePresentationMode?.();
        return;
      }
      if (this.isPickingEdge) {
        this.isPickingEdge = false;
        this.edgePickCallback = null;
      } else if (this.isVertexEditMode) {
        this.setVertexEditMode(false);
      } else {
        this.workspaceState.selectEntity(null);
      }
    } else if (key === 'delete' || key === 'backspace') {
      const selectedIds = this.workspaceState.getSelectedEntityIds();
      if (selectedIds.length > 0) {
        this.workspaceState.removeEntities(selectedIds);
      }
    }
  };

  public startEdgePicker(callback: (anchor: THREE.Vector3, direction: THREE.Vector3) => void): () => void {
    this.isPickingEdge = true;
    this.edgePickCallback = callback;
    return () => {
      this.isPickingEdge = false;
      this.edgePickCallback = null;
    };
  }

  public isEdgePickerActive(): boolean {
    return this.isPickingEdge;
  }

  public findClosestEdgeToRay(ray: THREE.Ray): { midpoint: THREE.Vector3; direction: THREE.Vector3 } | null {
    let bestDistSq = Infinity;
    let bestA: THREE.Vector3 | null = null;
    let bestB: THREE.Vector3 | null = null;

    for (const entity of this.workspaceState.getAllEntities()) {
      if (entity instanceof Mirror) {
        const verts = entity.getWorldVertices();
        const n = verts.length;
        for (let i = 0; i < n; i++) {
          const a = verts[i];
          const b = verts[(i + 1) % n];
          const distSq = ray.distanceSqToSegment(a, b);
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestA = a;
            bestB = b;
          }
        }
      } else if (entity instanceof ReferenceObject) {
        const half = new THREE.Vector3(0.5, 0.5, 0.5).multiply(entity.scale);
        const localCorners = [
          new THREE.Vector3(-half.x, -half.y, -half.z),
          new THREE.Vector3(half.x, -half.y, -half.z),
          new THREE.Vector3(half.x, half.y, -half.z),
          new THREE.Vector3(-half.x, half.y, -half.z),
          new THREE.Vector3(-half.x, -half.y, half.z),
          new THREE.Vector3(half.x, -half.y, half.z),
          new THREE.Vector3(half.x, half.y, half.z),
          new THREE.Vector3(-half.x, half.y, half.z)
        ];
        const quat = new THREE.Quaternion().setFromEuler(entity.rotation);
        const worldCorners = localCorners.map((c) => c.clone().applyQuaternion(quat).add(entity.position));

        const edgePairs = [
          [0, 1], [1, 2], [2, 3], [3, 0],
          [4, 5], [5, 6], [6, 7], [7, 4],
          [0, 4], [1, 5], [2, 6], [3, 7]
        ];

        for (const [i0, i1] of edgePairs) {
          const a = worldCorners[i0];
          const b = worldCorners[i1];
          const distSq = ray.distanceSqToSegment(a, b);
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestA = a;
            bestB = b;
          }
        }
      }
    }

    if (bestA && bestB && bestDistSq < 1.0) {
      const midpoint = new THREE.Vector3().addVectors(bestA, bestB).multiplyScalar(0.5);
      const direction = new THREE.Vector3().subVectors(bestB, bestA).normalize();
      return { midpoint, direction };
    }

    return null;
  }

  public setTransformMode(mode: TransformMode): void {
    this.activeTransformMode = mode;
    this.transformControls.setMode(mode);

    const selected = this.workspaceState.getSelectedEntity();
    if (selected && !this.activeVertexHandle) {
      this.updateGizmoAttachment(selected);
    }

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

  private isVectorEqual(a: THREE.Vector3, b: { x: number; y: number; z: number }, eps = 1e-4): boolean {
    return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
  }

  private isEulerEqual(a: THREE.Euler, b: { x: number; y: number; z: number }, eps = 1e-4): boolean {
    return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
  }

  private areVerticesEqual(a: THREE.Vector3[], b: { x: number; y: number; z: number }[], eps = 1e-4): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!this.isVectorEqual(a[i], b[i], eps)) return false;
    }
    return true;
  }

  public dispose(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.transformControls.dispose();
  }
}
