import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
export class InteractionManager {
    scene;
    camera;
    renderer;
    orbitControls;
    workspaceState;
    getViewByMirrorId;
    getAllViews;
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();
    transformControls;
    pointerDownCoord = { x: 0, y: 0 };
    activeTransformMode = 'translate';
    isGizmoDragging = false;
    modeChangeListeners = new Set();
    constructor(options) {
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
    setupEventListeners() {
        const dom = this.renderer.domElement;
        dom.addEventListener('pointerdown', this.handlePointerDown);
        dom.addEventListener('pointerup', this.handlePointerUp);
        // Synchronize TransformControls dragging with OrbitControls
        this.transformControls.addEventListener('dragging-changed', (event) => {
            const isDragging = Boolean(event.value);
            this.isGizmoDragging = isDragging;
            this.orbitControls.enabled = !isDragging;
        });
        // Sync object transformation back to logical Mirror model
        this.transformControls.addEventListener('objectChange', () => {
            const selectedMirror = this.workspaceState.getSelectedMirror();
            if (!selectedMirror)
                return;
            const view = this.getViewByMirrorId(selectedMirror.id);
            if (view) {
                view.syncToModel();
            }
        });
        // Keyboard shortcuts
        window.addEventListener('keydown', this.handleKeyDown);
    }
    bindStateEvents() {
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
    handlePointerDown = (event) => {
        this.pointerDownCoord = { x: event.clientX, y: event.clientY };
    };
    handlePointerUp = (event) => {
        // Avoid selection trigger when interacting with gizmo or dragging camera
        if (this.isGizmoDragging)
            return;
        const dx = event.clientX - this.pointerDownCoord.x;
        const dy = event.clientY - this.pointerDownCoord.y;
        const distanceMoved = Math.hypot(dx, dy);
        // If pointer moved more than 5px, user was panning/rotating camera
        if (distanceMoved > 5)
            return;
        // Check if clicked element was a UI panel or button
        const target = event.target;
        if (target !== this.renderer.domElement)
            return;
        // Convert click position to normalized device coordinates (-1 to +1)
        const rect = this.renderer.domElement.getBoundingClientRect();
        this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        this.raycaster.setFromCamera(this.pointer, this.camera);
        // Collect all mirror meshes for hit testing
        const meshes = [];
        for (const view of this.getAllViews()) {
            meshes.push(view.mesh);
        }
        const intersects = this.raycaster.intersectObjects(meshes, false);
        if (intersects.length > 0) {
            const hitMesh = intersects[0].object;
            const mirrorId = hitMesh.userData?.mirrorId;
            if (mirrorId) {
                this.workspaceState.selectMirror(mirrorId);
                return;
            }
        }
        // Clicked empty space: deselect current mirror
        this.workspaceState.selectMirror(null);
    };
    handleKeyDown = (event) => {
        // Ignore key shortcuts if user is typing inside an input
        if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
            return;
        }
        const key = event.key.toLowerCase();
        if (key === 't' || key === 'w') {
            this.setTransformMode('translate');
        }
        else if (key === 'r' || key === 'e') {
            this.setTransformMode('rotate');
        }
        else if (key === 'escape') {
            this.workspaceState.selectMirror(null);
        }
        else if (key === 'delete' || key === 'backspace') {
            const selected = this.workspaceState.getSelectedMirror();
            if (selected) {
                this.workspaceState.removeMirror(selected.id);
            }
        }
    };
    setTransformMode(mode) {
        this.activeTransformMode = mode;
        this.transformControls.setMode(mode);
        for (const listener of this.modeChangeListeners) {
            listener(mode);
        }
    }
    getTransformMode() {
        return this.activeTransformMode;
    }
    onModeChange(listener) {
        this.modeChangeListeners.add(listener);
        return () => this.modeChangeListeners.delete(listener);
    }
    dispose() {
        const dom = this.renderer.domElement;
        dom.removeEventListener('pointerdown', this.handlePointerDown);
        dom.removeEventListener('pointerup', this.handlePointerUp);
        window.removeEventListener('keydown', this.handleKeyDown);
        this.transformControls.dispose();
    }
}
