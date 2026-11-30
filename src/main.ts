import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { WorkspaceState } from './core/state/WorkspaceState';
import { Mirror } from './core/models/Mirror';
import { MirrorGroup } from './core/models/MirrorGroup';
import { ReferenceObject } from './core/models/ReferenceObject';
import { MirrorView, MirrorDisplayMode } from './rendering/MirrorView';
import { MirrorGroupView } from './rendering/MirrorGroupView';
import { ReferenceView } from './rendering/ReferenceView';
import { InteractionManager, IEntityView } from './rendering/InteractionManager';
import { CameraNavigator } from './rendering/CameraNavigator';
import { ChamberManager } from './rendering/ChamberManager';
import { UIManager } from './ui/UIManager';
import { EnvironmentTheme } from './ui/TopToolbar';

class SceneApp {
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly canvas: HTMLCanvasElement;
  private readonly clock: THREE.Clock;

  private ambientLight!: THREE.AmbientLight;
  private hemisphereLight!: THREE.HemisphereLight;
  private directionalLight!: THREE.DirectionalLight;
  private gridHelper!: THREE.GridHelper;
  private shadowPlaneMat!: THREE.ShadowMaterial;

  private readonly workspaceState: WorkspaceState;
  private readonly views: Map<string, IEntityView> = new Map();
  private readonly interactionManager: InteractionManager;
  private readonly cameraNavigator: CameraNavigator;
  private readonly chamberManager: ChamberManager;
  private mirrorDisplayMode: MirrorDisplayMode = 'optical';

  constructor() {
    const canvasElement = document.querySelector<HTMLCanvasElement>('canvas.webgl');
    if (!canvasElement) {
      throw new Error('Canvas element with class "webgl" was not found in the DOM.');
    }
    this.canvas = canvasElement;
    this.clock = new THREE.Clock();

    this.workspaceState = new WorkspaceState();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b10);

    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 1000);
    this.camera.position.set(4.5, 3.2, 5.5);

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      stencil: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;

    this.controls = new OrbitControls(this.camera, this.canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.05;
    this.controls.target.set(0, 0.8, 0);
    this.controls.minDistance = 0.5;
    this.controls.maxDistance = 150;
    this.controls.enablePan = true;
    this.controls.panSpeed = 1.0;
    this.controls.screenSpacePanning = true;

    this.cameraNavigator = new CameraNavigator({
      camera: this.camera,
      controls: this.controls,
      moveSpeed: 6.0,
      fastMultiplier: 2.2
    });

    this.setupLighting();
    this.setupEnvironment();
    this.bindWorkspaceToViews();

    this.interactionManager = new InteractionManager({
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      orbitControls: this.controls,
      workspaceState: this.workspaceState,
      getViewByEntityId: (id) => this.views.get(id),
      getAllViews: () => Array.from(this.views.values())
    });

    this.chamberManager = new ChamberManager(this.scene, this.workspaceState);
    this.chamberManager.setMode(this.mirrorDisplayMode);

    const appContainer = document.getElementById('app') ?? document.body;
    new UIManager(appContainer, this.workspaceState, this.interactionManager, {
      onEnvironmentChange: (theme) => this.applyTheme(theme),
      onMirrorModeChange: (mode) => this.handleMirrorModeChange(mode),
      onDepthChange: (depth) => this.chamberManager.setMaxDepth(depth),
      initialDepth: this.chamberManager.getMaxDepth()
    });

    window.addEventListener('resize', this.handleResize);

    this.seedWorkspace();
    this.animate();
  }

  private handleMirrorModeChange(mode: MirrorDisplayMode): void {
    this.mirrorDisplayMode = mode;
    this.chamberManager.setMode(mode);

    for (const view of this.views.values()) {
      if (view instanceof MirrorView) {
        view.setDisplayMode(mode);
      }
    }
  }

  private setupLighting(): void {
    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
    this.scene.add(this.ambientLight);

    this.hemisphereLight = new THREE.HemisphereLight(0xffffff, 0x1e293b, 0.65);
    this.scene.add(this.hemisphereLight);

    this.directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    this.directionalLight.position.set(7, 11, 6);
    this.directionalLight.castShadow = true;
    this.directionalLight.shadow.mapSize.width = 2048;
    this.directionalLight.shadow.mapSize.height = 2048;
    this.directionalLight.shadow.camera.near = 0.5;
    this.directionalLight.shadow.camera.far = 30;
    this.directionalLight.shadow.camera.left = -8;
    this.directionalLight.shadow.camera.right = 8;
    this.directionalLight.shadow.camera.top = 8;
    this.directionalLight.shadow.camera.bottom = -8;
    this.directionalLight.shadow.bias = -0.0005;
    this.scene.add(this.directionalLight);

    const fillLight = new THREE.DirectionalLight(0x94a3b8, 0.4);
    fillLight.position.set(-7, 5, -6);
    this.scene.add(fillLight);
  }

  private setupEnvironment(): void {
    this.gridHelper = new THREE.GridHelper(24, 24, 0x475569, 0x1e293b);
    this.gridHelper.position.y = 0;
    this.scene.add(this.gridHelper);

    const shadowPlaneGeo = new THREE.PlaneGeometry(32, 32);
    this.shadowPlaneMat = new THREE.ShadowMaterial({ opacity: 0.28 });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, this.shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.001;
    shadowPlane.receiveShadow = true;
    this.scene.add(shadowPlane);
  }

  private applyTheme(theme: EnvironmentTheme): void {
    document.body.classList.remove('theme-slate', 'theme-bright');

    if (theme === 'bright') {
      document.body.classList.add('theme-bright');
      this.scene.background = new THREE.Color(0xe2e8f0);
      this.hemisphereLight.groundColor.setHex(0x94a3b8);
      this.shadowPlaneMat.opacity = 0.18;
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = new THREE.GridHelper(24, 24, 0x64748b, 0xcbd5e1);
      this.scene.add(this.gridHelper);
    } else if (theme === 'slate') {
      document.body.classList.add('theme-slate');
      this.scene.background = new THREE.Color(0x18202f);
      this.hemisphereLight.groundColor.setHex(0x0f172a);
      this.shadowPlaneMat.opacity = 0.28;
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = new THREE.GridHelper(24, 24, 0x64748b, 0x334155);
      this.scene.add(this.gridHelper);
    } else {
      this.scene.background = new THREE.Color(0x090b10);
      this.hemisphereLight.groundColor.setHex(0x1e293b);
      this.shadowPlaneMat.opacity = 0.28;
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
      this.gridHelper = new THREE.GridHelper(24, 24, 0x475569, 0x1e293b);
      this.scene.add(this.gridHelper);
    }
  }

  private bindWorkspaceToViews(): void {
    this.workspaceState.onEntityAdded((entity) => {
      let view: IEntityView;
      if (entity instanceof Mirror) {
        view = new MirrorView(entity);
        (view as MirrorView).setDisplayMode(this.mirrorDisplayMode);
      } else if (entity instanceof MirrorGroup) {
        view = new MirrorGroupView(entity);
      } else if (entity instanceof ReferenceObject) {
        view = new ReferenceView(entity);
      } else {
        return;
      }

      this.views.set(entity.id, view);
      this.scene.add(view.group);
    });

    this.workspaceState.onEntityRemoved((id) => {
      const view = this.views.get(id);
      if (view) {
        this.scene.remove(view.group);
        if ('dispose' in view && typeof view.dispose === 'function') {
          view.dispose();
        }
        this.views.delete(id);
      }
    });

    this.workspaceState.onEntityUpdated((entity) => {
      const view = this.views.get(entity.id);
      if (view) {
        if (view instanceof MirrorView || view instanceof ReferenceView || view instanceof MirrorGroupView) {
          view.syncFromModel();
        }
      }
    });
  }

  private seedWorkspace(): void {
    this.workspaceState.createSquareMirror({
      name: 'Primary Mirror',
      position: new THREE.Vector3(0, 1.0, 0)
    });

    this.workspaceState.createReferenceObject('cube', {
      name: 'Reference Cube',
      position: new THREE.Vector3(-2.0, 0.5, 2.0)
    });

    this.workspaceState.createReferenceObject('sphere', {
      name: 'Reference Sphere',
      position: new THREE.Vector3(2.0, 0.5, 2.0)
    });

    const entities = this.workspaceState.getAllEntities();
    if (entities.length > 0) {
      this.workspaceState.selectEntity(entities[0].id);
    }
  }

  private handleResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  };

  public getChamberManager(): ChamberManager {
    return this.chamberManager;
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const delta = this.clock.getDelta();
    this.cameraNavigator.update(delta);
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => new SceneApp());
} else {
  new SceneApp();
}
