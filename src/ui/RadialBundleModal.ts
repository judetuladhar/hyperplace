import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { RadialBundleMode, RadialBundleFacing } from '../core/geometry/RadialBundle';

export class RadialBundleModal {
  private readonly container: HTMLElement;
  private readonly workspaceState: WorkspaceState;
  private isOpen = false;

  private mode: RadialBundleMode = 'polygon';
  private facing: RadialBundleFacing = 'inward';
  private count = 6;
  private sideLength = 2.0;
  private angleInterval = 60;

  constructor(parent: HTMLElement, workspaceState: WorkspaceState) {
    this.workspaceState = workspaceState;

    this.container = document.createElement('div');
    this.container.className = 'bundle-modal-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'Radial Mirror Bundle Generator');
    parent.appendChild(this.container);

    this.render();
    this.bindEvents();
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="bundle-modal-card">
        <div class="bundle-modal-header">
          <div class="bundle-modal-title">
            <svg class="bundle-svg-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="2" x2="12" y2="22"></line>
              <line x1="2" y1="12" x2="22" y2="12"></line>
              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
              <line x1="4.93" y1="19.07" x2="19.07" y2="4.93"></line>
            </svg>
            <span>Radial Mirror Bundle</span>
          </div>
          <button id="btn-close-bundle-modal" class="modal-close-btn" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="bundle-modal-body">
          <div class="bundle-control-group">
            <label class="bundle-label">Symmetry Topology</label>
            <div class="bundle-toggle-group">
              <button id="btn-topo-polygon" class="bundle-toggle-btn active" type="button">Closed Polygon</button>
              <button id="btn-topo-wedge" class="bundle-toggle-btn" type="button">Wedge Fan</button>
            </div>
          </div>

          <div class="bundle-control-group">
            <div class="bundle-slider-header">
              <label class="bundle-label" for="bundle-count-range">Mirror Count (n)</label>
              <span id="bundle-count-val" class="bundle-val-badge">6</span>
            </div>
            <input id="bundle-count-range" class="bundle-slider" type="range" min="3" max="12" step="1" value="6" />
          </div>

          <div id="bundle-angle-group" class="bundle-control-group hidden">
            <div class="bundle-slider-header">
              <label class="bundle-label" for="bundle-angle-range">Wedge Angle Interval</label>
              <span id="bundle-angle-val" class="bundle-val-badge">60 deg</span>
            </div>
            <input id="bundle-angle-range" class="bundle-slider" type="range" min="15" max="120" step="5" value="60" />
          </div>

          <div class="bundle-control-group">
            <label class="bundle-label">Reflection Facing</label>
            <div class="bundle-toggle-group">
              <button id="btn-facing-inward" class="bundle-toggle-btn active" type="button">Inward (Chamber)</button>
              <button id="btn-facing-outward" class="bundle-toggle-btn" type="button">Outward</button>
            </div>
          </div>

          <div class="bundle-control-group">
            <div class="bundle-slider-header">
              <label class="bundle-label" for="bundle-width-range">Mirror Width</label>
              <span id="bundle-width-val" class="bundle-val-badge">2.0m</span>
            </div>
            <input id="bundle-width-range" class="bundle-slider" type="range" min="1.0" max="4.0" step="0.2" value="2.0" />
          </div>
        </div>

        <div class="bundle-modal-footer">
          <button id="btn-cancel-bundle" class="bundle-btn secondary" type="button">Cancel</button>
          <button id="btn-spawn-bundle-confirm" class="bundle-btn primary" type="button">Spawn Bundle</button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    const closeBtn = this.container.querySelector('#btn-close-bundle-modal') as HTMLButtonElement;
    const cancelBtn = this.container.querySelector('#btn-cancel-bundle') as HTMLButtonElement;
    const confirmBtn = this.container.querySelector('#btn-spawn-bundle-confirm') as HTMLButtonElement;

    const topoPolygonBtn = this.container.querySelector('#btn-topo-polygon') as HTMLButtonElement;
    const topoWedgeBtn = this.container.querySelector('#btn-topo-wedge') as HTMLButtonElement;
    const facingInwardBtn = this.container.querySelector('#btn-facing-inward') as HTMLButtonElement;
    const facingOutwardBtn = this.container.querySelector('#btn-facing-outward') as HTMLButtonElement;

    const countRange = this.container.querySelector('#bundle-count-range') as HTMLInputElement;
    const countVal = this.container.querySelector('#bundle-count-val') as HTMLElement;

    const angleGroup = this.container.querySelector('#bundle-angle-group') as HTMLElement;
    const angleRange = this.container.querySelector('#bundle-angle-range') as HTMLInputElement;
    const angleVal = this.container.querySelector('#bundle-angle-val') as HTMLElement;

    const widthRange = this.container.querySelector('#bundle-width-range') as HTMLInputElement;
    const widthVal = this.container.querySelector('#bundle-width-val') as HTMLElement;

    closeBtn.addEventListener('click', () => this.close());
    cancelBtn.addEventListener('click', () => this.close());

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });

    topoPolygonBtn.addEventListener('click', () => {
      this.mode = 'polygon';
      topoPolygonBtn.classList.add('active');
      topoWedgeBtn.classList.remove('active');
      angleGroup.classList.add('hidden');
      countRange.min = '3';
      if (this.count < 3) {
        this.count = 3;
        countRange.value = '3';
        countVal.textContent = '3';
      }
    });

    topoWedgeBtn.addEventListener('click', () => {
      this.mode = 'wedge';
      topoWedgeBtn.classList.add('active');
      topoPolygonBtn.classList.remove('active');
      angleGroup.classList.remove('hidden');
      countRange.min = '2';
    });

    facingInwardBtn.addEventListener('click', () => {
      this.facing = 'inward';
      facingInwardBtn.classList.add('active');
      facingOutwardBtn.classList.remove('active');
    });

    facingOutwardBtn.addEventListener('click', () => {
      this.facing = 'outward';
      facingOutwardBtn.classList.add('active');
      facingInwardBtn.classList.remove('active');
    });

    countRange.addEventListener('input', () => {
      this.count = parseInt(countRange.value, 10);
      countVal.textContent = String(this.count);
    });

    angleRange.addEventListener('input', () => {
      this.angleInterval = parseInt(angleRange.value, 10);
      angleVal.textContent = `${this.angleInterval} deg`;
    });

    widthRange.addEventListener('input', () => {
      this.sideLength = parseFloat(widthRange.value);
      widthVal.textContent = `${this.sideLength.toFixed(1)}m`;
    });

    confirmBtn.addEventListener('click', () => {
      this.spawnBundle();
      this.close();
    });
  }

  private spawnBundle(): void {
    const existing = this.workspaceState.getAllEntities();
    const center = new THREE.Vector3(0, 1.0, 0);

    // If there is an existing mirror selected, use its position as center reference
    const selected = this.workspaceState.getSelectedEntity();
    if (selected) {
      center.x = selected.position.x;
      center.z = selected.position.z;
    } else if (existing.length > 0) {
      center.x = ((existing.length % 3) - 1) * 3;
    }

    this.workspaceState.createRadialBundle({
      count: this.count,
      mode: this.mode,
      facing: this.facing,
      sideLength: this.sideLength,
      angleIntervalDegrees: this.mode === 'wedge' ? this.angleInterval : undefined,
      center,
      namePrefix: this.mode === 'polygon' ? `Polygon ${this.count}-gon` : `Kaleido Wedge`
    });
  }

  public open(): void {
    this.isOpen = true;
    this.container.classList.remove('hidden');
  }

  public close(): void {
    this.isOpen = false;
    this.container.classList.add('hidden');
  }

  public toggle(): void {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }
}

