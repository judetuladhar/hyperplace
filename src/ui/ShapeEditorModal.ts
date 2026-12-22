import * as THREE from 'three';
import { MirrorShapePreset, buildMirrorShapeVertices } from '../core/models/Mirror';
import { customShapeStore, SavedMirrorShape } from '../core/state/CustomShapeStore';

interface Point2D {
  x: number;
  y: number;
}

const SVG_SIZE = 340;
const WORLD_HALF_EXTENT = 2.0;
const CLAMP_EXTENT = 1.95;
const SNAP_STEP = 0.25;

function segmentsIntersect(a: Point2D, b: Point2D, c: Point2D, d: Point2D): boolean {
  const ccw = (p1: Point2D, p2: Point2D, p3: Point2D) =>
    (p3.y - p1.y) * (p2.x - p1.x) > (p2.y - p1.y) * (p3.x - p1.x);
  return ccw(a, c, d) !== ccw(b, c, d) && ccw(a, b, c) !== ccw(a, b, d);
}

function hasSelfIntersection(pts: Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}

export class ShapeEditorModal {
  private readonly container: HTMLElement;
  private svgEl!: SVGSVGElement;
  private vertexLabelEl!: HTMLElement;
  private vxInput!: HTMLInputElement;
  private vyInput!: HTMLInputElement;
  private deleteBtn!: HTMLButtonElement;
  private centerBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private snapCheckbox!: HTMLInputElement;
  private overlapWarnEl!: HTMLElement;
  private saveNameInput!: HTMLInputElement;
  private saveBtn!: HTMLButtonElement;
  private savedSectionEl!: HTMLElement;
  private savedListEl!: HTMLElement;

  private initialVertsCopy: Point2D[] = [];
  private workingVerts: Point2D[] = [];
  private selectedIndex = 0;
  private draggingIndex: number | null = null;
  private snapEnabled = true;
  private isModalOpen = false;
  private onApplyCallback: ((verts: THREE.Vector3[]) => void) | null = null;
  private unbindStore: (() => void) | null = null;

  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'manual-modal-backdrop shape-editor-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'Edit Mirror Shape in 2D');
    parent.appendChild(this.container);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.isModalOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.workingVerts.length > 3) {
        const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
        if (activeTag === 'INPUT') return;
        e.preventDefault();
        e.stopPropagation();
        this.deleteSelectedVertex();
      }
    };

    this.render();
    this.bindEvents();
  }

  private render(): void {
    const presets: Array<{ id: MirrorShapePreset; label: string }> = [
      { id: 'square', label: 'Square' },
      { id: 'triangle', label: 'Triangle' },
      { id: 'equilateral', label: 'Equilateral' },
      { id: 'pentagon', label: 'Pentagon' },
      { id: 'hexagon', label: 'Hexagon' },
      { id: 'octagon', label: 'Octagon' },
      { id: 'circle', label: 'Circle' }
    ];

    this.container.innerHTML = `
      <div class="manual-modal-card shape-editor-card">
        <div class="manual-modal-header">
          <div class="manual-modal-title">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="12 2 22 8.5 18 21 6 21 2 8.5 12 2"></polygon>
            </svg>
            <span>2D Mirror Shape Editor</span>
          </div>
          <button id="btn-close-shape-editor" class="modal-close-btn" type="button" title="Close" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="manual-modal-body shape-editor-body">
          <div class="shape-editor-presets">
            ${presets
              .map(
                (p) =>
                  `<button type="button" class="template-preset-btn" data-editor-preset="${p.id}">${p.label}</button>`
              )
              .join('')}
          </div>

          <div class="shape-editor-canvas-wrap">
            <svg id="shape-editor-svg" class="shape-editor-svg" viewBox="0 0 ${SVG_SIZE} ${SVG_SIZE}"></svg>
          </div>

          <div id="shape-overlap-warn" class="shape-overlap-warn hidden">
            Edges overlap: untangle vertices for clean reflections.
          </div>

          <div class="shape-coord-row">
            <span id="shape-vertex-label" class="shape-vertex-label">V1 (4 pts)</span>
            <label class="shape-coord-field">
              <span>X</span>
              <input id="inp-shape-vx" class="shape-coord-input" type="number" step="0.05" min="${-CLAMP_EXTENT}" max="${CLAMP_EXTENT}" value="0" />
            </label>
            <label class="shape-coord-field">
              <span>Y</span>
              <input id="inp-shape-vy" class="shape-coord-input" type="number" step="0.05" min="${-CLAMP_EXTENT}" max="${CLAMP_EXTENT}" value="0" />
            </label>
            <button id="btn-shape-delete-vertex" class="axis-inline-btn" type="button">Delete</button>
          </div>

          <div class="shape-tools-row">
            <label class="grid-plane-toggle">
              <input id="chk-shape-snap" type="checkbox" checked />
              <span>Snap (0.25)</span>
            </label>
            <div class="shape-editor-actions">
              <button id="btn-shape-center" class="axis-inline-btn" type="button" title="Center polygon around (0, 0)">Center</button>
              <button id="btn-shape-reset" class="axis-inline-btn" type="button" title="Restore initial shape">Reset</button>
            </div>
          </div>

          <div class="shape-save-row">
            <input id="inp-shape-save-name" class="save-template-input" type="text" placeholder="Save shape to collection..." />
            <button id="btn-shape-save" class="axis-inline-btn" type="button">Save Shape</button>
          </div>

          <div id="shape-editor-saved-section" class="shape-saved-section hidden">
            <span class="property-label">Saved Shapes</span>
            <div id="shape-editor-saved-list" class="saved-shapes-list"></div>
          </div>
        </div>

        <div class="manual-modal-footer has-reset">
          <button id="btn-shape-cancel" class="walkthrough-nav-btn secondary" type="button">Cancel</button>
          <button id="btn-shape-apply" class="walkthrough-nav-btn primary" type="button">Apply Shape</button>
        </div>
      </div>
    `;

    this.svgEl = this.container.querySelector('#shape-editor-svg') as SVGSVGElement;
    this.vertexLabelEl = this.container.querySelector('#shape-vertex-label') as HTMLElement;
    this.vxInput = this.container.querySelector('#inp-shape-vx') as HTMLInputElement;
    this.vyInput = this.container.querySelector('#inp-shape-vy') as HTMLInputElement;
    this.deleteBtn = this.container.querySelector('#btn-shape-delete-vertex') as HTMLButtonElement;
    this.centerBtn = this.container.querySelector('#btn-shape-center') as HTMLButtonElement;
    this.resetBtn = this.container.querySelector('#btn-shape-reset') as HTMLButtonElement;
    this.snapCheckbox = this.container.querySelector('#chk-shape-snap') as HTMLInputElement;
    this.overlapWarnEl = this.container.querySelector('#shape-overlap-warn') as HTMLElement;
    this.saveNameInput = this.container.querySelector('#inp-shape-save-name') as HTMLInputElement;
    this.saveBtn = this.container.querySelector('#btn-shape-save') as HTMLButtonElement;
    this.savedSectionEl = this.container.querySelector('#shape-editor-saved-section') as HTMLElement;
    this.savedListEl = this.container.querySelector('#shape-editor-saved-list') as HTMLElement;
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-close-shape-editor')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-shape-cancel')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-shape-apply')?.addEventListener('click', () => this.apply());

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-editor-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-editor-preset') as MirrorShapePreset | null;
        if (!preset) return;
        const verts = buildMirrorShapeVertices(preset);
        this.workingVerts = verts.map((v) => ({ x: Number(v.x.toFixed(3)), y: Number(v.y.toFixed(3)) }));
        this.selectedIndex = 0;
        this.redrawSvg();
      });
    });

    const onCoordInput = () => {
      const sel = this.workingVerts[this.selectedIndex];
      if (!sel) return;
      const vx = parseFloat(this.vxInput.value);
      const vy = parseFloat(this.vyInput.value);
      if (Number.isFinite(vx)) {
        sel.x = Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, vx)).toFixed(3));
      }
      if (Number.isFinite(vy)) {
        sel.y = Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, vy)).toFixed(3));
      }
      this.redrawSvg(false);
    };

    this.vxInput.addEventListener('input', onCoordInput);
    this.vyInput.addEventListener('input', onCoordInput);

    this.snapCheckbox.addEventListener('change', () => {
      this.snapEnabled = this.snapCheckbox.checked;
    });

    this.deleteBtn.addEventListener('click', () => {
      this.deleteSelectedVertex();
    });

    this.centerBtn.addEventListener('click', () => {
      if (this.workingVerts.length === 0) return;
      let cx = 0;
      let cy = 0;
      for (const p of this.workingVerts) {
        cx += p.x;
        cy += p.y;
      }
      cx /= this.workingVerts.length;
      cy /= this.workingVerts.length;
      this.workingVerts = this.workingVerts.map((p) => ({
        x: Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, p.x - cx)).toFixed(3)),
        y: Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, p.y - cy)).toFixed(3))
      }));
      this.redrawSvg();
    });

    this.resetBtn.addEventListener('click', () => {
      this.workingVerts = this.initialVertsCopy.map((p) => ({ ...p }));
      this.selectedIndex = 0;
      this.redrawSvg();
    });

    this.saveBtn.addEventListener('click', () => {
      if (this.workingVerts.length < 3) return;
      const rawName = this.saveNameInput.value.trim();
      const existingCount = customShapeStore.loadAll().length;
      const name = rawName.length > 0 ? rawName : `Custom Shape ${existingCount + 1}`;
      const normalized = this.getNormalizedCCWPoints();
      const saved: SavedMirrorShape = {
        id: `shape_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        vertices: normalized
      };
      customShapeStore.save(saved);
      this.saveNameInput.value = '';
      this.saveBtn.textContent = 'Saved';
      window.setTimeout(() => {
        if (this.saveBtn.isConnected) {
          this.saveBtn.textContent = 'Save Shape';
        }
      }, 1200);
    });

    this.unbindStore = customShapeStore.subscribe(() => {
      if (this.isModalOpen) {
        this.renderSavedShapes();
      }
    });

    this.svgEl.addEventListener('pointerdown', (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target) return;

      const addEl = target.closest('[data-insert-idx]');
      if (addEl) {
        e.preventDefault();
        const idx = parseInt(addEl.getAttribute('data-insert-idx') ?? '-1', 10);
        if (idx >= 0 && idx < this.workingVerts.length) {
          const a = this.workingVerts[idx];
          const b = this.workingVerts[(idx + 1) % this.workingVerts.length];
          const mid = { x: Number(((a.x + b.x) * 0.5).toFixed(3)), y: Number(((a.y + b.y) * 0.5).toFixed(3)) };
          this.workingVerts.splice(idx + 1, 0, mid);
          this.selectedIndex = idx + 1;
          this.redrawSvg();
        }
        return;
      }

      const vertEl = target.closest('[data-vert-idx]');
      if (vertEl) {
        const idx = parseInt(vertEl.getAttribute('data-vert-idx') ?? '-1', 10);
        if (idx >= 0 && idx < this.workingVerts.length) {
          if (e.button === 2) {
            e.preventDefault();
            this.selectedIndex = idx;
            this.deleteSelectedVertex();
            return;
          }
          e.preventDefault();
          this.selectedIndex = idx;
          this.draggingIndex = idx;
          this.svgEl.setPointerCapture(e.pointerId);
          this.redrawSvg();
        }
      }
    });

    this.svgEl.addEventListener('pointermove', (e: PointerEvent) => {
      if (this.draggingIndex === null) return;
      const pt = this.clientToWorld(e.clientX, e.clientY);
      this.workingVerts[this.draggingIndex] = pt;
      this.redrawSvg();
    });

    const endDrag = (e: PointerEvent) => {
      if (this.draggingIndex !== null) {
        this.draggingIndex = null;
        if (this.svgEl.hasPointerCapture(e.pointerId)) {
          this.svgEl.releasePointerCapture(e.pointerId);
        }
      }
    };

    this.svgEl.addEventListener('pointerup', endDrag);
    this.svgEl.addEventListener('pointercancel', endDrag);
    this.svgEl.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', this.onKeyDown, true);
  }

  private renderSavedShapes(): void {
    const saved = customShapeStore.loadAll();
    if (saved.length === 0) {
      this.savedSectionEl.classList.add('hidden');
      this.savedListEl.innerHTML = '';
      return;
    }

    this.savedSectionEl.classList.remove('hidden');
    this.savedListEl.innerHTML = saved
      .map(
        (s) => `
        <div class="saved-shape-chip">
          <button type="button" class="saved-shape-load-btn" data-load-shape-id="${s.id}" title="Load ${this.escapeHtml(s.name)} (${s.vertices.length} pts)">
            ${this.escapeHtml(s.name)}
          </button>
          <button type="button" class="saved-shape-del" data-del-shape-id="${s.id}" title="Remove from collection" aria-label="Delete ${this.escapeHtml(s.name)}">&times;</button>
        </div>
      `
      )
      .join('');

    this.savedListEl.querySelectorAll<HTMLButtonElement>('[data-load-shape-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-load-shape-id');
        const found = customShapeStore.loadAll().find((item) => item.id === id);
        if (!found) return;
        this.workingVerts = found.vertices.map((v) => ({ x: v.x, y: v.y }));
        this.selectedIndex = 0;
        this.redrawSvg();
      });
    });

    this.savedListEl.querySelectorAll<HTMLButtonElement>('[data-del-shape-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-del-shape-id');
        if (id) {
          customShapeStore.delete(id);
        }
      });
    });
  }

  private escapeHtml(str: string): string {
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  private worldToSvg(p: Point2D): Point2D {
    const sx = ((p.x + WORLD_HALF_EXTENT) / (WORLD_HALF_EXTENT * 2)) * SVG_SIZE;
    const sy = ((WORLD_HALF_EXTENT - p.y) / (WORLD_HALF_EXTENT * 2)) * SVG_SIZE;
    return { x: sx, y: sy };
  }

  private clientToWorld(clientX: number, clientY: number): Point2D {
    const rect = this.svgEl.getBoundingClientRect();
    const nx = (clientX - rect.left) / Math.max(1, rect.width);
    const ny = (clientY - rect.top) / Math.max(1, rect.height);
    let wx = nx * (WORLD_HALF_EXTENT * 2) - WORLD_HALF_EXTENT;
    let wy = WORLD_HALF_EXTENT - ny * (WORLD_HALF_EXTENT * 2);

    wx = Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, wx));
    wy = Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, wy));

    if (this.snapEnabled) {
      wx = Math.round(wx / SNAP_STEP) * SNAP_STEP;
      wy = Math.round(wy / SNAP_STEP) * SNAP_STEP;
    }

    return {
      x: Number(wx.toFixed(3)),
      y: Number(wy.toFixed(3))
    };
  }

  private deleteSelectedVertex(): void {
    if (this.workingVerts.length <= 3) return;
    this.workingVerts.splice(this.selectedIndex, 1);
    if (this.selectedIndex >= this.workingVerts.length) {
      this.selectedIndex = this.workingVerts.length - 1;
    }
    this.redrawSvg();
  }

  private redrawSvg(syncCoordInputs = true): void {
    const gridLines: string[] = [];
    for (let v = -1.5; v <= 1.5; v += 0.5) {
      const p = this.worldToSvg({ x: v, y: v });
      const isAxis = Math.abs(v) < 1e-4;
      const stroke = isAxis ? '#334155' : '#1e293b';
      const width = isAxis ? 1.5 : 1;
      gridLines.push(`<line x1="${p.x}" y1="0" x2="${p.x}" y2="${SVG_SIZE}" stroke="${stroke}" stroke-width="${width}" />`);
      gridLines.push(`<line x1="0" y1="${p.y}" x2="${SVG_SIZE}" y2="${p.y}" stroke="${stroke}" stroke-width="${width}" />`);
    }

    const svgPts = this.workingVerts.map((v) => this.worldToSvg(v));
    const polyPoints = svgPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const edgeAdds: string[] = [];
    for (let i = 0; i < svgPts.length; i++) {
      const a = svgPts[i];
      const b = svgPts[(i + 1) % svgPts.length];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      edgeAdds.push(`
        <g class="shape-edge-add" data-insert-idx="${i}">
          <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="7" />
          <line x1="${(mx - 3.5).toFixed(1)}" y1="${my.toFixed(1)}" x2="${(mx + 3.5).toFixed(1)}" y2="${my.toFixed(1)}" />
          <line x1="${mx.toFixed(1)}" y1="${(my - 3.5).toFixed(1)}" x2="${mx.toFixed(1)}" y2="${(my + 3.5).toFixed(1)}" />
        </g>
      `);
    }

    const vertHandles = svgPts
      .map((p, idx) => {
        const activeClass = idx === this.selectedIndex ? 'active' : '';
        return `<circle class="shape-vertex-handle ${activeClass}" data-vert-idx="${idx}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="6.5" />`;
      })
      .join('');

    const overlapping = hasSelfIntersection(this.workingVerts);
    this.overlapWarnEl.classList.toggle('hidden', !overlapping);

    this.svgEl.innerHTML = `
      ${gridLines.join('')}
      <polygon points="${polyPoints}" fill="${overlapping ? 'rgba(245, 158, 11, 0.14)' : 'rgba(56, 189, 248, 0.14)'}" stroke="${overlapping ? '#f59e0b' : '#38bdf8'}" stroke-width="2" stroke-linejoin="round" />
      ${edgeAdds.join('')}
      ${vertHandles}
    `;

    const sel = this.workingVerts[this.selectedIndex];
    if (sel) {
      this.vertexLabelEl.textContent = `V${this.selectedIndex + 1} (${this.workingVerts.length} pts)`;
      if (syncCoordInputs) {
        this.vxInput.value = sel.x.toFixed(2);
        this.vyInput.value = sel.y.toFixed(2);
      }
    }
    this.deleteBtn.disabled = this.workingVerts.length <= 3;
  }

  private getNormalizedCCWPoints(): Point2D[] {
    const contour = this.workingVerts.map((v) => new THREE.Vector2(v.x, v.y));
    return THREE.ShapeUtils.isClockWise(contour) ? [...this.workingVerts].reverse() : [...this.workingVerts];
  }

  private apply(): void {
    if (this.workingVerts.length < 3 || !this.onApplyCallback) {
      this.close();
      return;
    }

    const ordered = this.getNormalizedCCWPoints();
    const result = ordered.map((v) => new THREE.Vector3(v.x, v.y, 0));

    const cb = this.onApplyCallback;
    this.close();
    cb(result);
  }

  public open(initialVertices: THREE.Vector3[], onApply: (vertices: THREE.Vector3[]) => void): void {
    this.initialVertsCopy = initialVertices.map((v) => ({
      x: Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, v.x)).toFixed(3)),
      y: Number(Math.max(-CLAMP_EXTENT, Math.min(CLAMP_EXTENT, v.y)).toFixed(3))
    }));
    this.workingVerts = this.initialVertsCopy.map((p) => ({ ...p }));
    this.selectedIndex = 0;
    this.draggingIndex = null;
    this.onApplyCallback = onApply;
    this.isModalOpen = true;
    this.container.classList.remove('hidden');
    this.redrawSvg();
    this.renderSavedShapes();
  }

  public close(): void {
    this.isModalOpen = false;
    this.draggingIndex = null;
    this.onApplyCallback = null;
    this.container.classList.add('hidden');
  }

  public isOpen(): boolean {
    return this.isModalOpen;
  }

  public dispose(): void {
    this.unbindStore?.();
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.container.remove();
  }
}
