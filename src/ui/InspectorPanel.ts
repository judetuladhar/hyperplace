import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { WorkspaceEntity } from '../core/models/Entity';
import { Mirror } from '../core/models/Mirror';
import { ReferenceObject } from '../core/models/ReferenceObject';

export class InspectorPanel {
  private readonly container: HTMLElement;
  private readonly workspaceState: WorkspaceState;
  private isEditingInputField = false;

  constructor(parent: HTMLElement, workspaceState: WorkspaceState) {
    this.workspaceState = workspaceState;

    this.container = document.createElement('aside');
    this.container.className = 'inspector-panel hidden';
    this.container.setAttribute('aria-label', 'Object properties inspector');
    parent.appendChild(this.container);

    this.bindState();
    this.update(this.workspaceState.getSelectedEntity());
  }

  private bindState(): void {
    this.workspaceState.onSelectionChanged((selected) => {
      this.update(selected);
    });

    this.workspaceState.onEntityUpdated((entity) => {
      const selected = this.workspaceState.getSelectedEntity();
      if (selected && selected.id === entity.id) {
        this.syncInputs(entity);
      }
    });
  }

  public update(selected: WorkspaceEntity | null): void {
    if (!selected) {
      this.container.classList.add('hidden');
      this.container.innerHTML = '';
      return;
    }

    this.container.classList.remove('hidden');

    const isMirror = selected instanceof Mirror;
    const isReference = selected instanceof ReferenceObject;
    const pos = selected.position;
    const rot = selected.rotation;
    const scale = selected.scale;

    const radToDeg = (r: number) => Number(((r * 180) / Math.PI).toFixed(1));

    let specificHtml = '';
    if (isMirror) {
      const mirror = selected as Mirror;
      const normal = mirror.getWorldNormal();
      const plane = mirror.getPlane();

      specificHtml = `
        <div class="property-group">
          <span class="property-label">World Normal</span>
          <div class="vec-readout">
            <span class="coord">nx: <code id="disp-nx">${normal.x.toFixed(3)}</code></span>
            <span class="coord">ny: <code id="disp-ny">${normal.y.toFixed(3)}</code></span>
            <span class="coord">nz: <code id="disp-nz">${normal.z.toFixed(3)}</code></span>
          </div>
        </div>

        <div class="property-group">
          <span class="property-label">Plane Equation</span>
          <div class="plane-formula">
            <code id="disp-plane">${normal.x.toFixed(2)}x + ${normal.y.toFixed(2)}y + ${normal.z.toFixed(2)}z + ${plane.constant.toFixed(2)} = 0</code>
          </div>
        </div>
      `;
    } else if (isReference) {
      const ref = selected as ReferenceObject;
      specificHtml = `
        <div class="property-group">
          <span class="property-label">Reference Primitive</span>
          <div class="state-toggle-row">
            <span class="toggle-description">Geometry</span>
            <span class="badge">${ref.shape.toUpperCase()}</span>
          </div>
        </div>
      `;
    }

    this.container.innerHTML = `
      <div class="panel-header">
        <div class="panel-header-title">
          <span class="panel-title-text">${selected.name}</span>
        </div>
        <button id="btn-delete-selected" class="danger-btn" title="Delete selected object">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>Delete</span>
        </button>
      </div>

      <div class="inspector-body">
        <div class="property-group">
          <span class="property-label">Position</span>
          <div class="input-vec-row">
            <label class="input-num-wrapper">
              <span class="axis-tag">X</span>
              <input type="number" step="0.1" class="transform-input" id="inp-pos-x" value="${pos.x.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Y</span>
              <input type="number" step="0.1" class="transform-input" id="inp-pos-y" value="${pos.y.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Z</span>
              <input type="number" step="0.1" class="transform-input" id="inp-pos-z" value="${pos.z.toFixed(2)}" />
            </label>
          </div>
        </div>

        <div class="property-group">
          <span class="property-label">Rotation (&deg;)</span>
          <div class="input-vec-row">
            <label class="input-num-wrapper">
              <span class="axis-tag">X</span>
              <input type="number" step="5" class="transform-input" id="inp-rot-x" value="${radToDeg(rot.x)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Y</span>
              <input type="number" step="5" class="transform-input" id="inp-rot-y" value="${radToDeg(rot.y)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Z</span>
              <input type="number" step="5" class="transform-input" id="inp-rot-z" value="${radToDeg(rot.z)}" />
            </label>
          </div>
        </div>

        <div class="property-group">
          <span class="property-label">Scale</span>
          <div class="input-vec-row">
            <label class="input-num-wrapper">
              <span class="axis-tag">X</span>
              <input type="number" step="0.1" min="0.05" class="transform-input" id="inp-scale-x" value="${scale.x.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Y</span>
              <input type="number" step="0.1" min="0.05" class="transform-input" id="inp-scale-y" value="${scale.y.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Z</span>
              <input type="number" step="0.1" min="0.05" class="transform-input" id="inp-scale-z" value="${scale.z.toFixed(2)}" />
            </label>
          </div>
        </div>

        ${specificHtml}
      </div>
    `;

    this.bindInputEvents(selected);
  }

  private bindInputEvents(selected: WorkspaceEntity): void {
    const deleteBtn = this.container.querySelector('#btn-delete-selected');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', () => {
        this.workspaceState.removeEntity(selected.id);
      });
    }

    const inputs = this.container.querySelectorAll<HTMLInputElement>('.transform-input');
    inputs.forEach((input) => {
      input.addEventListener('focus', () => {
        this.isEditingInputField = true;
      });

      input.addEventListener('blur', () => {
        this.isEditingInputField = false;
        this.applyInputs(selected);
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          input.blur();
        }
      });
    });
  }

  private applyInputs(selected: WorkspaceEntity): void {
    const posX = parseFloat((this.container.querySelector('#inp-pos-x') as HTMLInputElement)?.value ?? '0');
    const posY = parseFloat((this.container.querySelector('#inp-pos-y') as HTMLInputElement)?.value ?? '0');
    const posZ = parseFloat((this.container.querySelector('#inp-pos-z') as HTMLInputElement)?.value ?? '0');

    const rotX = parseFloat((this.container.querySelector('#inp-rot-x') as HTMLInputElement)?.value ?? '0');
    const rotY = parseFloat((this.container.querySelector('#inp-rot-y') as HTMLInputElement)?.value ?? '0');
    const rotZ = parseFloat((this.container.querySelector('#inp-rot-z') as HTMLInputElement)?.value ?? '0');

    const scaleX = Math.max(0.01, parseFloat((this.container.querySelector('#inp-scale-x') as HTMLInputElement)?.value ?? '1'));
    const scaleY = Math.max(0.01, parseFloat((this.container.querySelector('#inp-scale-y') as HTMLInputElement)?.value ?? '1'));
    const scaleZ = Math.max(0.01, parseFloat((this.container.querySelector('#inp-scale-z') as HTMLInputElement)?.value ?? '1'));

    const degToRad = (d: number) => (d * Math.PI) / 180;

    const newPos = new THREE.Vector3(
      Number.isFinite(posX) ? posX : selected.position.x,
      Number.isFinite(posY) ? posY : selected.position.y,
      Number.isFinite(posZ) ? posZ : selected.position.z
    );

    const newRot = new THREE.Euler(
      Number.isFinite(rotX) ? degToRad(rotX) : selected.rotation.x,
      Number.isFinite(rotY) ? degToRad(rotY) : selected.rotation.y,
      Number.isFinite(rotZ) ? degToRad(rotZ) : selected.rotation.z
    );

    const newScale = new THREE.Vector3(
      Number.isFinite(scaleX) ? scaleX : selected.scale.x,
      Number.isFinite(scaleY) ? scaleY : selected.scale.y,
      Number.isFinite(scaleZ) ? scaleZ : selected.scale.z
    );

    selected.setTransform(newPos, newRot, newScale);
  }

  private syncInputs(entity: WorkspaceEntity): void {
    if (this.isEditingInputField) return;

    const updateVal = (id: string, val: string) => {
      const el = this.container.querySelector<HTMLInputElement>(`#${id}`);
      if (el && document.activeElement !== el) {
        el.value = val;
      }
    };

    const radToDeg = (r: number) => ((r * 180) / Math.PI).toFixed(1);

    updateVal('inp-pos-x', entity.position.x.toFixed(2));
    updateVal('inp-pos-y', entity.position.y.toFixed(2));
    updateVal('inp-pos-z', entity.position.z.toFixed(2));

    updateVal('inp-rot-x', radToDeg(entity.rotation.x));
    updateVal('inp-rot-y', radToDeg(entity.rotation.y));
    updateVal('inp-rot-z', radToDeg(entity.rotation.z));

    updateVal('inp-scale-x', entity.scale.x.toFixed(2));
    updateVal('inp-scale-y', entity.scale.y.toFixed(2));
    updateVal('inp-scale-z', entity.scale.z.toFixed(2));

    if (entity instanceof Mirror) {
      const normal = entity.getWorldNormal();
      const plane = entity.getPlane();

      const elNx = this.container.querySelector('#disp-nx');
      const elNy = this.container.querySelector('#disp-ny');
      const elNz = this.container.querySelector('#disp-nz');
      const elPlane = this.container.querySelector('#disp-plane');

      if (elNx) elNx.textContent = normal.x.toFixed(3);
      if (elNy) elNy.textContent = normal.y.toFixed(3);
      if (elNz) elNz.textContent = normal.z.toFixed(3);
      if (elPlane) {
        elPlane.textContent = `${normal.x.toFixed(2)}x + ${normal.y.toFixed(2)}y + ${normal.z.toFixed(2)}z + ${plane.constant.toFixed(2)} = 0`;
      }
    }
  }
}
