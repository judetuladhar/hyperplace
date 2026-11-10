import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WorkspaceState } from './core/state/WorkspaceState';
import { MirrorView } from './rendering/MirrorView';
import { InteractionManager } from './rendering/InteractionManager';
import { Toolbar } from './ui/Toolbar';
class SceneApp {
    scene;
    camera;
    renderer;
    controls;
    canvas;
    workspaceState;
    views = new Map();
    interactionManager;
    constructor() {
        const canvasElement = document.querySelector('canvas.webgl');
        if (!canvasElement) {
            throw new Error('Canvas element with class "webgl" was not found in the DOM.');
        }
        this.canvas = canvasElement;
        // 1. Core State
        this.workspaceState = new WorkspaceState();
        // 2. Three.js Scene & Camera
        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x090b10);
        const aspect = window.innerWidth / window.innerHeight;
        this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
        this.camera.position.set(4, 3, 5);
        // 3. WebGL Renderer
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            powerPreference: 'high-performance'
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.0;
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        // 4. OrbitControls
        this.controls = new OrbitControls(this.camera, this.canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.target.set(0, 1, 0);
        this.controls.minDistance = 0.5;
        this.controls.maxDistance = 150;
        // 5. Lighting & Scene Environment
        this.setupLighting();
        this.setupEnvironment();
        // 6. Bind Mirror Rendering Views to Core Workspace State
        this.bindWorkspaceToViews();
        // 7. Interaction & Selection Manager
        this.interactionManager = new InteractionManager({
            scene: this.scene,
            camera: this.camera,
            renderer: this.renderer,
            orbitControls: this.controls,
            workspaceState: this.workspaceState,
            getViewByMirrorId: (id) => this.views.get(id),
            getAllViews: () => Array.from(this.views.values())
        });
        // 8. Toolbar & UI
        const appContainer = document.getElementById('app') ?? document.body;
        new Toolbar(appContainer, this.workspaceState, this.interactionManager);
        // 9. Window Resizing
        window.addEventListener('resize', this.handleResize);
        // 10. Spawn initial default mirror plane at origin
        this.workspaceState.createSquareMirror({
            name: 'Primary Mirror',
            position: new THREE.Vector3(0, 1, 0)
        });
        // 11. Start Render Loop
        this.animate();
    }
    setupLighting() {
        // Ambient light
        const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
        this.scene.add(ambientLight);
        // Primary Directional Light
        const directionalLight = new THREE.DirectionalLight(0xffffff, 1.4);
        directionalLight.position.set(6, 10, 5);
        directionalLight.castShadow = true;
        directionalLight.shadow.mapSize.width = 2048;
        directionalLight.shadow.mapSize.height = 2048;
        directionalLight.shadow.camera.near = 0.5;
        directionalLight.shadow.camera.far = 30;
        directionalLight.shadow.camera.left = -8;
        directionalLight.shadow.camera.right = 8;
        directionalLight.shadow.camera.top = 8;
        directionalLight.shadow.camera.bottom = -8;
        directionalLight.shadow.bias = -0.0005;
        this.scene.add(directionalLight);
        // Fill light
        const fillLight = new THREE.DirectionalLight(0x64748b, 0.4);
        fillLight.position.set(-6, 4, -5);
        this.scene.add(fillLight);
    }
    setupEnvironment() {
        // Grid floor reference
        const gridHelper = new THREE.GridHelper(20, 20, 0x475569, 0x1e293b);
        gridHelper.position.y = 0;
        this.scene.add(gridHelper);
        // Soft shadow receiver plane
        const shadowPlaneGeo = new THREE.PlaneGeometry(30, 30);
        const shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.3 });
        const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = -0.001;
        shadowPlane.receiveShadow = true;
        this.scene.add(shadowPlane);
    }
    bindWorkspaceToViews() {
        this.workspaceState.onMirrorAdded((mirror) => {
            const view = new MirrorView(mirror);
            this.views.set(mirror.id, view);
            this.scene.add(view.group);
        });
        this.workspaceState.onMirrorRemoved((id) => {
            const view = this.views.get(id);
            if (view) {
                this.scene.remove(view.group);
                view.dispose();
                this.views.delete(id);
            }
        });
        this.workspaceState.onMirrorUpdated((mirror) => {
            const view = this.views.get(mirror.id);
            if (view) {
                view.syncFromModel();
            }
        });
    }
    handleResize = () => {
        const width = window.innerWidth;
        const height = window.innerHeight;
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    };
    animate = () => {
        requestAnimationFrame(this.animate);
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
    };
}
// Bootstrap application on DOM ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new SceneApp());
}
else {
    new SceneApp();
}
