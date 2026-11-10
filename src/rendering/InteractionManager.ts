import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { MirrorView } from './MirrorView';

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface InteractionManagerOptions {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  orbitControls: OrbitControls;
  workspaceState: WorkspaceState;
  getViewByMirrorId: (id: string) => MirrorView | undefined;
  getAllViews: () => MirrorView[];
}

export class InteractionManager {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly orbitControls: OrbitControls;
  private readonly workspaceState: WorkspaceState;
  private readonly getViewByMirrorId: (id: string) => MirrorView | undefined;
  private readonly getAllViews: () => MirrorView[];

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly transformControls: TransformControls;

  private pointerDownCoord = { x: 0, y: 0 };
  private activeTransformMode: TransformMode = 'translate';
  private isGizmoDragging = false;

  private readonly modeChangeListeners: Set<(mode: TransformMode) => void> = new Set();

  constructor(options: InteractionManagerOptions) {
    this.scene = options.scene;
    this.camera = options.camera;
    this.renderer = options.renderer;
    this.orbitControls = options.orbitControls;
    this.workspaceState = options.workspaceState;
    this.getViewByMirrorId = options.getViewByMirrorId;
    this.getAllViews = options.getAllViews;

    // Initialize TransformControls
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.size = 0.85;
    this.transformControls.setMode(this.activeTransformMode);

    // TransformControls helper must be added to scene in Three.js
    const transformHelper = this.transformControls.getHelper();
    this.scene.add(transformHelper);

    this.setupEventListeners();
    this.bindStateEvents();
  }

  private setupEventListeners(): void {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);

    // Synchronize TransformControls dragging with OrbitControls
    this.transformControls.addEventListener('dragging-changed', (event: unknown) => {
      const isDragging = Boolean((event as { value: boolean }).value);
      this.isGizmoDragging = isDragging;
      this.orbitControls.enabled = !isDragging;
    });

    // Sync object transformation back to logical Mirror model
    this.transformControls.addEventListener('objectChange', () => {
      const selectedMirror = this.workspaceState.getSelectedMirror();
      if (!selectedMirror) return;

      const view = this.getViewByMirrorId(selectedMirror.id);
      if (view) {
        view.syncToModel();
      }
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', this.handleKeyDown);
  }

  private bindStateEvents(): void {
    this.workspaceState.onSelectionChanged((selectedMirror) => {
      // Clear previous view selection state
      for (const view of this.getAllViews()) {
        view.setSelected(false);
      }

      if (selectedMirror) {
        const view = this.getViewByMirrorId(selectedMirror.id);
        if (view) {
          view.setSelected(true);
          this.transformControls.attach(view.group);
          return;
        }
      }

      this.transformControls.detach();
    });

    this.workspaceState.onMirrorRemoved((removedId) => {
      if (this.workspaceState.getSelectedMirrorId() === removedId) {
        this.transformControls.detach();
      }
    });
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerDownCoord = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    // Avoid selection trigger when interacting with gizmo or dragging camera
    if (this.isGizmoDragging) return;

    const dx = event.clientX - this.pointerDownCoord.x;
    const dy = event.clientY - this.pointerDownCoord.y;
    const distanceMoved = Math.hypot(dx, dy);

    // If pointer moved more than 5px, user was panning/rotating camera
    if (distanceMoved > 5) return;

    // Check if clicked element was a UI panel or button
    const target = event.target as HTMLElement;
    if (target !== this.renderer.domElement) return;

    // Convert click position to normalized device coordinates (-1 to +1)
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Collect all mirror meshes for hit testing
    const meshes: THREE.Mesh[] = [];
    for (const view of this.getAllViews()) {
      meshes.push(view.mesh);
    }

    const intersects = this.raycaster.intersectObjects(meshes, false);

    if (intersects.length > 0) {
      const hitMesh = intersects[0].object as THREE.Mesh;
      const mirrorId = hitMesh.userData?.mirrorId as string | undefined;
      if (mirrorId) {
        this.workspaceState.selectMirror(mirrorId);
        return;
      }
    }

    // Clicked empty space: deselect current mirror
    this.workspaceState.selectMirror(null);
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    // Ignore key shortcuts if user is typing inside an input
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
      return;
    }

    const key = event.key.toLowerCase();

    if (key === 't' || key === 'w') {
      this.setTransformMode('translate');
    } else if (key === 'r' || key === 'e') {
      this.setTransformMode('rotate');
    } else if (key === 'escape') {
      this.workspaceState.selectMirror(null);
    } else if (key === 'delete' || key === 'backspace') {
      const selected = this.workspaceState.getSelectedMirror();
      if (selected) {
        this.workspaceState.removeMirror(selected.id);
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

  public dispose(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.transformControls.dispose();
  }
}

