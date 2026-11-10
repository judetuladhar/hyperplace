import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { InteractionManager, TransformMode } from '../rendering/InteractionManager';
import { Mirror } from '../core/models/Mirror';

export class Toolbar {
  private readonly container: HTMLElement;
  private readonly workspaceState: WorkspaceState;
  private readonly interactionManager: InteractionManager;

  private translateButton!: HTMLButtonElement;
  private rotateButton!: HTMLButtonElement;
  private inspectorPanel!: HTMLElement;

  constructor(
    rootElement: HTMLElement,
    workspaceState: WorkspaceState,
    interactionManager: InteractionManager
  ) {
    this.workspaceState = workspaceState;
    this.interactionManager = interactionManager;

    this.container = document.createElement('div');
    this.container.className = 'workspace-ui';
    rootElement.appendChild(this.container);

    this.render();
    this.bindEvents();
    this.updateInspector(this.workspaceState.getSelectedMirror());
  }

  private render(): void {
    this.container.innerHTML = `
      <header class="app-toolbar" role="toolbar" aria-label="Mirror workspace tools">
        <div class="toolbar-section">
          <button id="btn-spawn-mirror" class="tool-btn primary" title="Spawn a new square mirror at origin">
            <svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              <line x1="12" y1="8" x2="12" y2="16"></line>
              <line x1="8" y1="12" x2="16" y2="12"></line>
            </svg>
            <span>Spawn Mirror</span>
          </button>
        </div>

        <div class="toolbar-divider"></div>

        <div class="toolbar-section">
          <button id="btn-mode-translate" class="tool-btn active" title="Translate Gizmo (Shortcut: T)">
            <svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="5 9 2 12 5 15"></polyline>
              <polyline points="9 5 12 2 15 5"></polyline>
              <polyline points="15 19 12 22 9 19"></polyline>
              <polyline points="19 9 22 12 19 15"></polyline>
              <line x1="2" y1="12" x2="22" y2="12"></line>
              <line x1="12" y1="2" x2="12" y2="22"></line>
            </svg>
            <span>Translate (T)</span>
          </button>

          <button id="btn-mode-rotate" class="tool-btn" title="Rotate Gizmo (Shortcut: R)">
            <svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.5 2v6h-6"></path>
              <path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
            </svg>
            <span>Rotate (R)</span>
          </button>
        </div>
      </header>

      <aside id="inspector-panel" class="inspector-card" aria-label="Mirror properties inspector">
        <!-- Injected dynamically -->
      </aside>
    `;

    this.translateButton = this.container.querySelector('#btn-mode-translate') as HTMLButtonElement;
    this.rotateButton = this.container.querySelector('#btn-mode-rotate') as HTMLButtonElement;
    this.inspectorPanel = this.container.querySelector('#inspector-panel') as HTMLElement;
  }

  private bindEvents(): void {
    const spawnBtn = this.container.querySelector('#btn-spawn-mirror') as HTMLButtonElement;
    spawnBtn.addEventListener('click', () => {
      // Spawn slightly staggered or at origin so overlapping mirrors can be picked
      const existingCount = this.workspaceState.getAllMirrors().length;
      const offset = (existingCount % 5) * 0.4;
      this.workspaceState.createSquareMirror({
        position: new THREE.Vector3(offset, 1 + offset * 0.2, offset)
      });
    });

    this.translateButton.addEventListener('click', () => {
      this.interactionManager.setTransformMode('translate');
    });

    this.rotateButton.addEventListener('click', () => {
      this.interactionManager.setTransformMode('rotate');
    });

    this.interactionManager.onModeChange((mode) => {
      this.updateModeButtons(mode);
    });

    this.workspaceState.onSelectionChanged((selected) => {
      this.updateInspector(selected);
    });

    this.workspaceState.onMirrorUpdated((mirror) => {
      const selected = this.workspaceState.getSelectedMirror();
      if (selected && selected.id === mirror.id) {
        this.updateInspector(mirror);
      }
    });
  }

  private updateModeButtons(activeMode: TransformMode): void {
    if (activeMode === 'translate') {
      this.translateButton.classList.add('active');
      this.rotateButton.classList.remove('active');
    } else if (activeMode === 'rotate') {
      this.rotateButton.classList.add('active');
      this.translateButton.classList.remove('active');
    }
  }

  private updateInspector(selected: Mirror | null): void {
    if (!selected) {
      this.inspectorPanel.innerHTML = `
        <div class="inspector-header">
          <span class="inspector-title">Inspector</span>
        </div>
        <p class="inspector-empty">No mirror selected. Click any mirror or use &ldquo;Spawn Mirror&rdquo; above.</p>
      `;
      return;
    }

    const pos = selected.position;
    const rot = selected.rotation;
    const normal = selected.getWorldNormal();
    const plane = selected.getPlane();

    const radToDeg = (r: number) => ((r * 180) / Math.PI).toFixed(1);

    this.inspectorPanel.innerHTML = `
      <div class="inspector-header">
        <span class="inspector-title">${selected.name}</span>
        <button id="btn-delete-selected" class="danger-btn" title="Delete selected mirror (Shortcut: Delete)">
          <svg class="tool-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>Delete</span>
        </button>
      </div>

      <div class="property-group">
        <span class="property-label">Position</span>
        <div class="vec-readout">
          <span class="coord">X: <code>${pos.x.toFixed(2)}</code></span>
          <span class="coord">Y: <code>${pos.y.toFixed(2)}</code></span>
          <span class="coord">Z: <code>${pos.z.toFixed(2)}</code></span>
        </div>
      </div>

      <div class="property-group">
        <span class="property-label">Rotation</span>
        <div class="vec-readout">
          <span class="coord">X: <code>${radToDeg(rot.x)}&deg;</code></span>
          <span class="coord">Y: <code>${radToDeg(rot.y)}&deg;</code></span>
          <span class="coord">Z: <code>${radToDeg(rot.z)}&deg;</code></span>
        </div>
      </div>

      <div class="property-group">
        <span class="property-label">World Normal Vector</span>
        <div class="vec-readout">
          <span class="coord">nx: <code>${normal.x.toFixed(3)}</code></span>
          <span class="coord">ny: <code>${normal.y.toFixed(3)}</code></span>
          <span class="coord">nz: <code>${normal.z.toFixed(3)}</code></span>
        </div>
      </div>

      <div class="property-group">
        <span class="property-label">Plane Equation</span>
        <div class="plane-formula">
          <code>${normal.x.toFixed(2)}x + ${normal.y.toFixed(2)}y + ${normal.z.toFixed(2)}z + ${plane.constant.toFixed(2)} = 0</code>
        </div>
      </div>

      <div class="property-group">
        <span class="property-label">Topology</span>
        <div class="topology-info">
          <span>Vertices: <strong>${selected.localVertices.length}</strong></span>
          <span>Zero-thickness: <strong>Active</strong></span>
        </div>
      </div>
    `;

    const deleteBtn = this.inspectorPanel.querySelector('#btn-delete-selected');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        this.workspaceState.removeMirror(selected.id);
      });
    }
  }
}
