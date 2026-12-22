import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { WorkspaceEntity, RotationAxisMode, rotateEntityAroundAxis } from '../core/models/Entity';
import { Mirror, MirrorShapePreset } from '../core/models/Mirror';
import {
  MirrorGroup,
  TemplateAdjustMode,
  WEDGE_MIN_ANGLE,
  WEDGE_MAX_ANGLE,
  CONE_MIN_ANGLE,
  CONE_MAX_ANGLE
} from '../core/models/MirrorGroup';
import { classifyWedge, classifyCone, CoxeterClassification } from '../core/geometry/CoxeterClassifier';
import { customTemplateStore } from '../core/state/CustomTemplateStore';
import { customShapeStore } from '../core/state/CustomShapeStore';
import { captureTransformSnapshot, TransformSnapshot, TransformCommand, BatchCommand } from '../core/history/Command';
import { InteractionManager } from '../rendering/InteractionManager';
import { DihedralInfoModal } from './ControlsManualModal';
import { ShapeEditorModal } from './ShapeEditorModal';

export class InspectorPanel {
  private readonly container: HTMLElement;
  private readonly workspaceState: WorkspaceState;
  private readonly interactionManager?: InteractionManager;
  private readonly dihedralInfoModal: DihedralInfoModal;
  private readonly shapeEditorModal: ShapeEditorModal;
  private isEditingInputField = false;
  private inputFocusTransform: TransformSnapshot | null = null;
  private inputFocusAnchor: THREE.Vector3 | null = null;
  private activeEditingInputId: string | null = null;
  private cancelEdgePicker: (() => void) | null = null;

  constructor(parent: HTMLElement, workspaceState: WorkspaceState, interactionManager?: InteractionManager) {
    this.workspaceState = workspaceState;
    this.interactionManager = interactionManager;
    this.dihedralInfoModal = new DihedralInfoModal(document.body);
    this.shapeEditorModal = new ShapeEditorModal(document.body);

    this.container = document.createElement('aside');
    this.container.className = 'inspector-panel hidden';
    this.container.setAttribute('aria-label', 'Object properties inspector');
    parent.appendChild(this.container);

    this.bindState();
    this.update(this.workspaceState.getSelectedEntity());
  }

  private bindState(): void {
    this.workspaceState.onSelectionChanged((selected) => {
      if (this.cancelEdgePicker) {
        this.cancelEdgePicker();
        this.cancelEdgePicker = null;
      }
      this.update(selected);
    });

    this.workspaceState.onEntityUpdated((entity) => {
      if (this.workspaceState.getSelectedEntities().length > 1) return;
      const selected = this.workspaceState.getSelectedEntity();
      if (selected && selected.id === entity.id) {
        this.syncInputs(entity);
      }
    });

    customShapeStore.subscribe(() => {
      const selected = this.workspaceState.getSelectedEntity();
      if (selected instanceof Mirror) {
        this.update(selected);
      }
    });
  }

  private renderCoxeterBadgeHtml(cls: CoxeterClassification): string {
    const statusClass = cls.isFinite ? 'finite' : 'infinite';
    const statusLabel = cls.isFinite ? 'Finite Group' : 'Infinite Chambers';
    const countHtml =
      cls.isFinite && cls.chamberCount !== null
        ? `<span class="coxeter-count">${cls.chamberCount} chambers</span>`
        : '';

    return `
      <div id="coxeter-status-badge" class="coxeter-badge ${statusClass}">
        <div class="coxeter-badge-top">
          <span class="coxeter-status-label">${statusLabel}</span>
          <span class="coxeter-symbol">${cls.symbol}</span>
        </div>
        <div class="coxeter-badge-meta">
          <span class="coxeter-name">${cls.name}</span>
          ${countHtml}
        </div>
        <div class="coxeter-reason">${cls.reason}</div>
      </div>
    `;
  }

  private renderMultiSelection(selectedEntities: WorkspaceEntity[]): void {
    const targets = this.workspaceState.getEffectiveTransformTargets();
    const nonGroupTargets = targets.filter((e) => !(e instanceof MirrorGroup) && !e.parentId);
    const allMirrors = nonGroupTargets.length >= 2 && nonGroupTargets.every((e) => e instanceof Mirror);
    const canConvertWedge = allMirrors && nonGroupTargets.length === 2;
    const canConvertCone = allMirrors && nonGroupTargets.length === 3;

    const centroid = new THREE.Vector3();
    for (const t of targets) {
      centroid.add(t.position);
    }
    if (targets.length > 0) {
      centroid.divideScalar(targets.length);
    }

    this.container.classList.remove('hidden');
    this.container.innerHTML = `
      <div class="panel-header">
        <div class="panel-header-title">
          <span class="panel-title-text">${selectedEntities.length} Selected</span>
        </div>
        <button id="btn-delete-selected" class="danger-btn" title="Delete all selected entities">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"></polyline>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
          </svg>
          <span>Delete All</span>
        </button>
      </div>

      <div class="inspector-body">
        <div class="multi-select-summary">
          Transforming ${targets.length} top-level ${targets.length === 1 ? 'target' : 'targets'} around shared centroid.
        </div>

        ${
          nonGroupTargets.length >= 2
            ? `
          <div class="property-group">
            <span class="property-label">Group / Merge</span>
            <div class="group-action-stack">
              <button id="btn-group-custom" class="axis-inline-btn full-width-btn" type="button" title="Group selected entities into a single transformable unit (Ctrl+G)">Group Selected (Ctrl+G)</button>
              ${
                canConvertWedge
                  ? `<button id="btn-group-wedge" class="axis-inline-btn full-width-btn" type="button" title="Convert 2 selected mirrors into a parametric 2-Mirror Wedge">Convert to 2-Mirror Wedge</button>`
                  : ''
              }
              ${
                canConvertCone
                  ? `<button id="btn-group-cone" class="axis-inline-btn full-width-btn" type="button" title="Convert 3 selected mirrors into a parametric 3-Mirror Cone">Convert to 3-Mirror Cone</button>`
                  : ''
              }
            </div>
          </div>
        `
            : ''
        }

        <div class="property-group">
          <span class="property-label">Centroid Position</span>
          <div class="input-vec-row">
            <label class="input-num-wrapper">
              <span class="axis-tag">X</span>
              <input type="number" step="0.1" class="transform-input" id="inp-multi-pos-x" value="${centroid.x.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Y</span>
              <input type="number" step="0.1" class="transform-input" id="inp-multi-pos-y" value="${centroid.y.toFixed(2)}" />
            </label>
            <label class="input-num-wrapper">
              <span class="axis-tag">Z</span>
              <input type="number" step="0.1" class="transform-input" id="inp-multi-pos-z" value="${centroid.z.toFixed(2)}" />
            </label>
          </div>
        </div>

        <div class="property-group">
          <span class="property-label">Rotate Around Centroid (Y)</span>
          <div class="axis-step-grid">
            <button id="btn-multi-rot-neg-45" class="axis-step-btn" type="button">-45&deg;</button>
            <button id="btn-multi-rot-neg-15" class="axis-step-btn" type="button">-15&deg;</button>
            <button id="btn-multi-rot-pos-15" class="axis-step-btn" type="button">+15&deg;</button>
            <button id="btn-multi-rot-pos-45" class="axis-step-btn" type="button">+45&deg;</button>
          </div>
        </div>
      </div>
    `;

    this.container.querySelector('#btn-delete-selected')?.addEventListener('click', () => {
      this.workspaceState.removeEntities(this.workspaceState.getSelectedEntityIds());
    });

    this.container.querySelector('#btn-group-custom')?.addEventListener('click', () => {
      this.workspaceState.groupSelectedEntities('custom');
    });
    this.container.querySelector('#btn-group-wedge')?.addEventListener('click', () => {
      this.workspaceState.groupSelectedEntities('wedge');
    });
    this.container.querySelector('#btn-group-cone')?.addEventListener('click', () => {
      this.workspaceState.groupSelectedEntities('cone');
    });

    const applyMultiTranslation = () => {
      const x = parseFloat((this.container.querySelector('#inp-multi-pos-x') as HTMLInputElement)?.value ?? '0');
      const y = parseFloat((this.container.querySelector('#inp-multi-pos-y') as HTMLInputElement)?.value ?? '0');
      const z = parseFloat((this.container.querySelector('#inp-multi-pos-z') as HTMLInputElement)?.value ?? '0');
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;

      const currentTargets = this.workspaceState.getEffectiveTransformTargets();
      if (currentTargets.length === 0) return;

      const curCentroid = new THREE.Vector3();
      for (const t of currentTargets) curCentroid.add(t.position);
      curCentroid.divideScalar(currentTargets.length);

      const delta = new THREE.Vector3(x, y, z).sub(curCentroid);
      if (delta.lengthSq() < 1e-8) return;

      const commands: TransformCommand[] = [];
      for (const t of currentTargets) {
        const before = captureTransformSnapshot(t);
        t.setTransform(t.position.clone().add(delta), t.rotation.clone(), t.scale.clone());
        const after = captureTransformSnapshot(t);
        commands.push(new TransformCommand(this.workspaceState, t.id, before, after, `Translate ${t.name}`));
      }
      this.workspaceState.history.push(new BatchCommand(commands, `Translate ${commands.length} entities`));
      this.interactionManager?.syncMultiSelectProxy();
    };

    const posInputs = this.container.querySelectorAll<HTMLInputElement>('#inp-multi-pos-x, #inp-multi-pos-y, #inp-multi-pos-z');
    posInputs.forEach((inp) => {
      inp.addEventListener('blur', applyMultiTranslation);
      inp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') inp.blur();
      });
    });

    const rotateMulti = (deg: number) => {
      const currentTargets = this.workspaceState.getEffectiveTransformTargets();
      if (currentTargets.length === 0) return;

      const curCentroid = new THREE.Vector3();
      for (const t of currentTargets) curCentroid.add(t.position);
      curCentroid.divideScalar(currentTargets.length);

      const rad = (deg * Math.PI) / 180;
      const yAxis = new THREE.Vector3(0, 1, 0);
      const commands: TransformCommand[] = [];
      for (const t of currentTargets) {
        const before = captureTransformSnapshot(t);
        rotateEntityAroundAxis(t, curCentroid, yAxis, rad);
        const after = captureTransformSnapshot(t);
        commands.push(new TransformCommand(this.workspaceState, t.id, before, after, `Rotate ${t.name}`));
      }
      this.workspaceState.history.push(new BatchCommand(commands, `Rotate ${commands.length} entities by ${deg} deg`));
      this.interactionManager?.syncMultiSelectProxy();
    };

    this.container.querySelector('#btn-multi-rot-neg-45')?.addEventListener('click', () => rotateMulti(-45));
    this.container.querySelector('#btn-multi-rot-neg-15')?.addEventListener('click', () => rotateMulti(-15));
    this.container.querySelector('#btn-multi-rot-pos-15')?.addEventListener('click', () => rotateMulti(15));
    this.container.querySelector('#btn-multi-rot-pos-45')?.addEventListener('click', () => rotateMulti(45));
  }

  public update(selected: WorkspaceEntity | null): void {
    const selectedIds = this.workspaceState.getSelectedEntityIds();
    const selectedEntities = this.workspaceState.getSelectedEntities();
    if (selectedEntities.length > 1) {
      this.renderMultiSelection(selectedEntities);
      return;
    }

    if (selectedIds.length === 0 || !selected) {
      this.container.classList.add('hidden');
      this.container.innerHTML = '';
      return;
    }

    this.container.classList.remove('hidden');

    const isMirror = selected instanceof Mirror;
    const pos = selected.position;
    const rot = selected.rotation;
    const scale = selected.scale;
    const mode = selected.rotationAxisMode;

    const radToDeg = (r: number) => Number(((r * 180) / Math.PI).toFixed(1));

    let mirrorTelemetryHtml = '';
    if (isMirror) {
      const mirror = selected as Mirror;
      const normal = mirror.getWorldNormal();
      const plane = mirror.getPlane();
      const vertCount = mirror.localVertices.length;
      const activeShape: MirrorShapePreset | null =
        vertCount === 4
          ? 'square'
          : vertCount === 3
            ? Math.abs(mirror.localVertices[2].x + 1) < 0.05
              ? 'triangle'
              : 'equilateral'
            : vertCount === 5
              ? 'pentagon'
              : vertCount === 6
                ? 'hexagon'
                : vertCount === 8
                  ? 'octagon'
                  : vertCount >= 16
                    ? 'circle'
                    : null;

      const shapePresets: Array<{ id: MirrorShapePreset; label: string }> = [
        { id: 'square', label: 'Square' },
        { id: 'triangle', label: 'Triangle' },
        { id: 'equilateral', label: 'Equilateral' },
        { id: 'pentagon', label: 'Pentagon' },
        { id: 'hexagon', label: 'Hexagon' },
        { id: 'octagon', label: 'Octagon' },
        { id: 'circle', label: 'Circle' }
      ];

      const savedShapes = customShapeStore.loadAll();
      const savedShapesHtml =
        savedShapes.length > 0
          ? `
            <div class="saved-shapes-inspector">
              <span class="property-label">Saved Shapes</span>
              <div class="saved-shapes-list">
                ${savedShapes
                  .map(
                    (s) => `
                  <div class="saved-shape-chip">
                    <button type="button" class="saved-shape-load-btn" data-apply-saved-shape="${s.id}" title="Apply ${this.escapeHtml(s.name)} (${s.vertices.length} pts)">
                      ${this.escapeHtml(s.name)}
                    </button>
                    <button type="button" class="saved-shape-del" data-delete-saved-shape="${s.id}" title="Delete ${this.escapeHtml(s.name)}" aria-label="Delete ${this.escapeHtml(s.name)}">&times;</button>
                  </div>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
          : '';

      mirrorTelemetryHtml = `
        <div class="property-group">
          <span class="property-label" data-tooltip-id="mirror-surface">Surface</span>
          <div class="tool-segmented-group full-width" role="group" aria-label="Mirror surface type">
            <button id="btn-mirror-single" class="tool-segment-btn ${!mirror.doubleSided ? 'active' : ''}" type="button">Single-Sided</button>
            <button id="btn-mirror-double" class="tool-segment-btn ${mirror.doubleSided ? 'active' : ''}" type="button">Double-Sided</button>
          </div>
        </div>

        <div class="property-group">
          <span class="property-label" data-tooltip-id="mirror-shape">Mirror Shape</span>
          <div class="mirror-shape-grid">
            ${shapePresets
              .map(
                (s) =>
                  `<button type="button" class="template-preset-btn ${activeShape === s.id ? 'active' : ''}" data-mirror-shape="${s.id}">${s.label}</button>`
              )
              .join('')}
            <button id="btn-edit-shape-2d" class="template-preset-btn mirror-shape-create-btn" type="button" title="Open interactive 2D polygon editor">
              Create New Shape
            </button>
          </div>
          ${savedShapesHtml}
        </div>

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
    } else if (selected instanceof MirrorGroup) {
      const saveTemplateHtml = `
        <div class="property-group">
          <button id="btn-ungroup-selected" class="axis-inline-btn full-width-btn" type="button" data-tooltip-id="group-actions">Ungroup (Ctrl+Shift+G)</button>
        </div>
        <div class="property-group">
          <span class="property-label">Custom Template</span>
          <div class="save-template-row">
            <input type="text" id="inp-save-template-name" class="save-template-input" value="${this.escapeHtml(selected.name)}" placeholder="Template name" />
            <button id="btn-save-template" class="axis-inline-btn" type="button" title="Save this group to Custom Templates">Save as Template</button>
          </div>
        </div>
      `;

      if (selected.templateType === 'custom') {
        mirrorTelemetryHtml = saveTemplateHtml;
      } else {
        const isWedge = selected.templateType === 'wedge';
        const adjMode = selected.adjustMode;
        const minAngle = isWedge ? WEDGE_MIN_ANGLE : CONE_MIN_ANGLE;
        const maxAngle = isWedge ? WEDGE_MAX_ANGLE : CONE_MAX_ANGLE;
        const presets = isWedge ? [90, 60, 45, 36] : [90, 72, 65, 120];
        const cls = isWedge ? classifyWedge(selected.dihedralAngleDeg) : classifyCone(selected.dihedralAngleDeg);
        const angleLabel = isWedge ? 'Dihedral Angle (deg)' : 'Cone Dihedral Angle (deg)';

        const templateAboutHtml = isWedge
          ? `
            <div class="template-info-card">
              <div class="template-info-header">
                <span class="template-info-title">About this Template</span>
                <span class="template-info-tag">Dihedral Wedge</span>
              </div>
              <p class="template-info-text">
                Per Roe Goodman's analysis of dihedral reflection groups, two mirrors at angle <code>&theta;</code> close into a finite <code>I<sub>2</sub>(m)</code> tiling of <code>2m</code> chambers when <code>&theta; = 180&deg; / m</code> (90&deg;, 60&deg;, 45&deg;, 36&deg;, 30&deg;).
              </p>
              <p class="template-info-tip">
                Tip: Use <strong>Symmetric</strong> to pivot both faces evenly, or <strong>Anchored</strong> to keep Mirror A fixed.
              </p>
            </div>
          `
          : `
            <div class="template-info-card">
              <div class="template-info-header">
                <span class="template-info-title">About this Template</span>
                <span class="template-info-tag">Conical Chamber</span>
              </div>
              <p class="template-info-text">
                A 3-sided conical chamber formed by three planar mirrors meeting at an apex. Per Roe Goodman's analysis of conical reflection groups, equal angles close at <code>90&deg;</code> (<code>(2,2,2)</code>, 8 chambers).
              </p>
              <p class="template-info-tip">
                Tip: Place a cube or sphere inside the front aperture and switch to <strong>Chambers</strong> mode to inspect the 3D tiling.
              </p>
            </div>
          `;

        const modeToggleHtml = `
          <div class="property-group">
            <span class="property-label" data-tooltip-id="adjust-mode">Adjustment Mode</span>
            <div class="tool-segmented-group full-width" role="group" aria-label="Template adjustment mode">
              <button id="btn-mode-symmetric" class="tool-segment-btn ${adjMode === 'symmetric' ? 'active' : ''}" type="button" title="Rotate mirrors symmetrically around center/axis">Symmetric</button>
              <button id="btn-mode-anchored" class="tool-segment-btn ${adjMode === 'anchored' ? 'active' : ''}" type="button" title="Keep reference mirror anchored while adjusting others">Anchored</button>
            </div>
          </div>
        `;

        mirrorTelemetryHtml = `
          ${this.renderCoxeterBadgeHtml(cls)}
          ${modeToggleHtml}
          <div class="property-group">
            <div class="angle-label-row">
              <span class="property-label">${angleLabel}</span>
              <button
                id="btn-dihedral-info"
                class="info-icon-btn"
                type="button"
                title="About dihedral angles and reflection groups"
                aria-label="About dihedral angles and reflection groups"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                  <line x1="12" y1="17" x2="12.01" y2="17"></line>
                </svg>
              </button>
            </div>
            <div class="template-angle-row">
              <input type="range" id="inp-group-angle-range" class="template-angle-slider" min="${minAngle}" max="${maxAngle}" step="1" value="${selected.dihedralAngleDeg.toFixed(0)}" />
              <input type="number" id="inp-group-angle-num" class="template-angle-num" min="${minAngle}" max="${maxAngle}" step="0.5" value="${selected.dihedralAngleDeg.toFixed(1)}" />
            </div>
            <div class="template-preset-row">
              ${presets
                .map(
                  (deg) =>
                    `<button type="button" class="template-preset-btn ${Math.abs(selected.dihedralAngleDeg - deg) < 0.1 ? 'active' : ''}" data-angle-preset="${deg}">${deg}&deg;</button>`
                )
                .join('')}
            </div>
          </div>
          ${templateAboutHtml}
          ${saveTemplateHtml}
        `;
      }
    }

    const anchor = selected.customAxisAnchor;
    const dir = selected.customAxisDirection;
    const showTemplatePrompt =
      selected instanceof MirrorGroup &&
      this.workspaceState.getPendingTemplatePromptGroupId() === selected.id;

    const templatePromptHtml = showTemplatePrompt
      ? `
        <div id="group-template-prompt" class="template-prompt-card">
          <div class="template-prompt-title">Group created. Save as a repeatable template?</div>
          <input type="text" id="inp-prompt-template-name" class="save-template-input" value="${this.escapeHtml(selected.name)}" placeholder="Template name" />
          <div class="template-prompt-actions">
            <button id="btn-prompt-save-template" class="axis-inline-btn" type="button">Save Template</button>
            <button id="btn-prompt-skip-template" class="axis-inline-btn secondary-inline-btn" type="button">Skip</button>
          </div>
        </div>
      `
      : '';

    const extractChildHtml =
      !(selected instanceof MirrorGroup) && selected.parentId
        ? `
        <div class="property-group">
          <button id="btn-extract-from-group" class="axis-inline-btn full-width-btn" type="button" title="Break this child out of its parent group while preserving world position">Extract from Group</button>
        </div>
      `
        : '';

    this.container.innerHTML = `
      <div class="panel-header">
        <div class="panel-header-title">
          <span class="panel-title-text">Properties</span>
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
        ${templatePromptHtml}
        ${extractChildHtml}

        <div class="property-group">
          <span class="property-label">Name</span>
          <input type="text" id="inp-entity-name" class="entity-name-input" value="${this.escapeHtml(selected.name)}" aria-label="Entity name" />
        </div>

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

        <!-- Rotation Pivot / Arbitrary Axis Section -->
        <div class="property-group">
          <span class="property-label" data-tooltip-id="rotation-axis">Rotation Axis / Pivot</span>
          <div class="tool-segmented-group full-width" role="group" aria-label="Rotation axis mode">
            <button id="btn-axis-center" class="tool-segment-btn ${mode === 'center' ? 'active' : ''}" type="button" title="Center pivot (Origin)">Center</button>
            ${isMirror ? `
              <button id="btn-axis-left" class="tool-segment-btn ${mode === 'left_edge' ? 'active' : ''}" type="button" title="Left edge hinge">Left Edge</button>
              <button id="btn-axis-right" class="tool-segment-btn ${mode === 'right_edge' ? 'active' : ''}" type="button" title="Right edge hinge">Right Edge</button>
            ` : ''}
            <button id="btn-axis-custom" class="tool-segment-btn ${mode === 'custom' ? 'active' : ''}" type="button" title="Custom 3D Axis">Custom Axis</button>
          </div>
        </div>

        <!-- Custom Axis Parameters Panel -->
        <div id="custom-axis-controls" class="custom-axis-container ${mode === 'custom' ? '' : 'hidden'}">
          <div class="property-group">
            <div class="axis-header-row">
              <span class="property-label">Anchor Point (P)</span>
              <button id="btn-anchor-to-obj" class="axis-inline-btn" type="button" title="Snap anchor to entity center">To Object</button>
            </div>
            <div class="input-vec-row">
              <label class="input-num-wrapper">
                <span class="axis-tag">X</span>
                <input type="number" step="0.1" class="transform-input" id="inp-anchor-x" value="${anchor.x.toFixed(2)}" />
              </label>
              <label class="input-num-wrapper">
                <span class="axis-tag">Y</span>
                <input type="number" step="0.1" class="transform-input" id="inp-anchor-y" value="${anchor.y.toFixed(2)}" />
              </label>
              <label class="input-num-wrapper">
                <span class="axis-tag">Z</span>
                <input type="number" step="0.1" class="transform-input" id="inp-anchor-z" value="${anchor.z.toFixed(2)}" />
              </label>
            </div>
          </div>

          <div class="property-group">
            <div class="axis-header-row">
              <span class="property-label">Axis Direction (D)</span>
              <div class="axis-preset-group">
                <button id="btn-dir-x" class="axis-preset-btn" type="button" title="Align along X axis (1, 0, 0)">X</button>
                <button id="btn-dir-y" class="axis-preset-btn" type="button" title="Align along Y axis (0, 1, 0)">Y</button>
                <button id="btn-dir-z" class="axis-preset-btn" type="button" title="Align along Z axis (0, 0, 1)">Z</button>
              </div>
            </div>
            <div class="input-vec-row">
              <label class="input-num-wrapper">
                <span class="axis-tag">X</span>
                <input type="number" step="0.1" class="transform-input" id="inp-dir-x" value="${dir.x.toFixed(2)}" />
              </label>
              <label class="input-num-wrapper">
                <span class="axis-tag">Y</span>
                <input type="number" step="0.1" class="transform-input" id="inp-dir-y" value="${dir.y.toFixed(2)}" />
              </label>
              <label class="input-num-wrapper">
                <span class="axis-tag">Z</span>
                <input type="number" step="0.1" class="transform-input" id="inp-dir-z" value="${dir.z.toFixed(2)}" />
              </label>
            </div>
          </div>

          <div class="property-group">
            <button id="btn-pick-axis-edge" class="axis-action-btn" type="button" title="Click any edge in 3D scene to set axis">
              <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="22" y1="12" x2="18" y2="12"></line>
                <line x1="6" y1="12" x2="2" y2="12"></line>
                <line x1="12" y1="6" x2="12" y2="2"></line>
                <line x1="12" y1="22" x2="12" y2="18"></line>
              </svg>
              <span id="txt-pick-edge">Pick Axis from Scene Edge</span>
            </button>
          </div>

          <div class="property-group">
            <span class="property-label">Rotate Around Axis</span>
            <div class="axis-step-row">
              <button id="btn-rot-step-neg-45" class="axis-step-btn" type="button">-45&deg;</button>
              <button id="btn-rot-step-neg-15" class="axis-step-btn" type="button">-15&deg;</button>
              <button id="btn-rot-step-pos-15" class="axis-step-btn" type="button">+15&deg;</button>
              <button id="btn-rot-step-pos-45" class="axis-step-btn" type="button">+45&deg;</button>
            </div>
          </div>
        </div>

        ${mirrorTelemetryHtml}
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

    this.container.querySelector('#btn-extract-from-group')?.addEventListener('click', () => {
      this.workspaceState.extractChildFromGroup(selected.id);
    });

    const nameInput = this.container.querySelector('#inp-entity-name') as HTMLInputElement | null;
    if (nameInput) {
      nameInput.addEventListener('blur', () => {
        const trimmed = nameInput.value.trim();
        if (trimmed.length > 0 && trimmed !== selected.name) {
          this.workspaceState.renameEntity(selected.id, trimmed);
        } else {
          nameInput.value = selected.name;
        }
      });
      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') nameInput.blur();
        if (e.key === 'Escape') {
          nameInput.value = selected.name;
          nameInput.blur();
        }
      });
    }

    if (selected instanceof Mirror) {
      const setMirrorDoubleSided = (doubleSided: boolean) => {
        if (selected.doubleSided === doubleSided) return;
        const before = captureTransformSnapshot(selected);
        selected.setDoubleSided(doubleSided);
        const after = captureTransformSnapshot(selected);
        this.workspaceState.history.push(
          new TransformCommand(
            this.workspaceState,
            selected.id,
            before,
            after,
            `Set ${selected.name} to ${doubleSided ? 'double-sided' : 'single-sided'}`
          )
        );
        this.update(selected);
      };

      this.container.querySelector('#btn-mirror-single')?.addEventListener('click', () => setMirrorDoubleSided(false));
      this.container.querySelector('#btn-mirror-double')?.addEventListener('click', () => setMirrorDoubleSided(true));

      this.container.querySelector('#btn-edit-shape-2d')?.addEventListener('click', () => {
        this.shapeEditorModal.open(selected.localVertices, (newVerts) => {
          const before = captureTransformSnapshot(selected);
          selected.setLocalVertices(newVerts);
          const after = captureTransformSnapshot(selected);
          this.workspaceState.history.push(
            new TransformCommand(this.workspaceState, selected.id, before, after, 'Edit mirror shape in 2D')
          );
          this.update(selected);
        });
      });

      this.container.querySelectorAll<HTMLButtonElement>('[data-mirror-shape]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const shape = btn.getAttribute('data-mirror-shape') as MirrorShapePreset | null;
          if (!shape) return;
          const before = captureTransformSnapshot(selected);
          selected.setShapePreset(shape);
          const after = captureTransformSnapshot(selected);
          this.workspaceState.history.push(
            new TransformCommand(this.workspaceState, selected.id, before, after, `Change mirror shape to ${shape}`)
          );
          this.update(selected);
        });
      });

      this.container.querySelectorAll<HTMLButtonElement>('[data-apply-saved-shape]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-apply-saved-shape');
          const found = customShapeStore.loadAll().find((item) => item.id === id);
          if (!found) return;
          const before = captureTransformSnapshot(selected);
          selected.setLocalVertices(found.vertices.map((v) => new THREE.Vector3(v.x, v.y, 0)));
          const after = captureTransformSnapshot(selected);
          this.workspaceState.history.push(
            new TransformCommand(this.workspaceState, selected.id, before, after, `Apply saved shape ${found.name}`)
          );
          this.update(selected);
        });
      });

      this.container.querySelectorAll<HTMLButtonElement>('[data-delete-saved-shape]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-delete-saved-shape');
          if (id) {
            customShapeStore.delete(id);
          }
        });
      });
    }

    const setMode = (mode: RotationAxisMode) => {
      selected.setRotationAxisMode(mode);
      if (this.interactionManager) {
        this.interactionManager.updateGizmoAttachment(selected);
      }
      this.syncInputs(selected);
    };

    this.container.querySelector('#btn-axis-center')?.addEventListener('click', () => setMode('center'));
    this.container.querySelector('#btn-axis-left')?.addEventListener('click', () => setMode('left_edge'));
    this.container.querySelector('#btn-axis-right')?.addEventListener('click', () => setMode('right_edge'));
    this.container.querySelector('#btn-axis-custom')?.addEventListener('click', () => setMode('custom'));

    const btnAnchorToObj = this.container.querySelector('#btn-anchor-to-obj');
    btnAnchorToObj?.addEventListener('click', () => {
      selected.setCustomRotationAxis(selected.position, selected.customAxisDirection);
      if (this.interactionManager) {
        this.interactionManager.syncAxisProxy(selected);
      }
      this.syncInputs(selected);
    });

    const setDir = (x: number, y: number, z: number) => {
      selected.setCustomRotationAxis(selected.customAxisAnchor, new THREE.Vector3(x, y, z));
      if (this.interactionManager) {
        this.interactionManager.syncAxisProxy(selected);
      }
      this.syncInputs(selected);
    };

    this.container.querySelector('#btn-dir-x')?.addEventListener('click', () => setDir(1, 0, 0));
    this.container.querySelector('#btn-dir-y')?.addEventListener('click', () => setDir(0, 1, 0));
    this.container.querySelector('#btn-dir-z')?.addEventListener('click', () => setDir(0, 0, 1));

    const pickEdgeBtn = this.container.querySelector('#btn-pick-axis-edge') as HTMLButtonElement | null;
    const txtPickEdge = this.container.querySelector('#txt-pick-edge') as HTMLElement | null;

    if (pickEdgeBtn && this.interactionManager) {
      const im = this.interactionManager;
      pickEdgeBtn.addEventListener('click', () => {
        if (this.cancelEdgePicker) {
          this.cancelEdgePicker();
          this.cancelEdgePicker = null;
          pickEdgeBtn.classList.remove('picking-active');
          if (txtPickEdge) txtPickEdge.textContent = 'Pick Axis from Scene Edge';
          return;
        }

        pickEdgeBtn.classList.add('picking-active');
        if (txtPickEdge) txtPickEdge.textContent = 'Click any edge in 3D scene... (Click to cancel)';

        this.cancelEdgePicker = im.startEdgePicker((anchor, direction) => {
          this.cancelEdgePicker = null;
          pickEdgeBtn.classList.remove('picking-active');
          if (txtPickEdge) txtPickEdge.textContent = 'Pick Axis from Scene Edge';

          selected.setCustomRotationAxis(anchor, direction);
          selected.setRotationAxisMode('custom');
          im.syncAxisProxy(selected);
          this.syncInputs(selected);
        });
      });
    }

    const applyStepRotation = (deg: number) => {
      const before = captureTransformSnapshot(selected);
      const axisInfo = selected.getRotationAxis();
      const rad = (deg * Math.PI) / 180;
      selected.rotateAroundAxis(axisInfo.anchor, axisInfo.direction, rad);
      const after = captureTransformSnapshot(selected);

      this.workspaceState.history.push(
        new TransformCommand(
          this.workspaceState,
          selected.id,
          before,
          after,
          `Rotate ${selected.name} by ${deg > 0 ? '+' : ''}${deg}°`
        )
      );

      if (this.interactionManager) {
        this.interactionManager.syncAxisProxy(selected);
      }
      this.syncInputs(selected);
    };

    this.container.querySelector('#btn-rot-step-neg-45')?.addEventListener('click', () => applyStepRotation(-45));
    this.container.querySelector('#btn-rot-step-neg-15')?.addEventListener('click', () => applyStepRotation(-15));
    this.container.querySelector('#btn-rot-step-pos-15')?.addEventListener('click', () => applyStepRotation(15));
    this.container.querySelector('#btn-rot-step-pos-45')?.addEventListener('click', () => applyStepRotation(45));

    if (selected instanceof MirrorGroup) {
      const promptEl = this.container.querySelector('#group-template-prompt') as HTMLElement | null;
      const promptNameInput = this.container.querySelector('#inp-prompt-template-name') as HTMLInputElement | null;
      this.container.querySelector('#btn-prompt-save-template')?.addEventListener('click', () => {
        const tplName = promptNameInput?.value.trim() || selected.name;
        const saved = this.workspaceState.buildSavedTemplateFromGroup(selected, tplName);
        customTemplateStore.save(saved);
        this.workspaceState.clearPendingTemplatePrompt();
        promptEl?.remove();
      });
      this.container.querySelector('#btn-prompt-skip-template')?.addEventListener('click', () => {
        this.workspaceState.clearPendingTemplatePrompt();
        promptEl?.remove();
      });

      this.container.querySelector('#btn-ungroup-selected')?.addEventListener('click', () => {
        this.workspaceState.ungroupEntity(selected.id);
      });

      const saveNameInput = this.container.querySelector('#inp-save-template-name') as HTMLInputElement | null;
      const saveBtn = this.container.querySelector('#btn-save-template') as HTMLButtonElement | null;
      if (saveBtn) {
        saveBtn.addEventListener('click', () => {
          const tplName = saveNameInput?.value.trim() || selected.name;
          const saved = this.workspaceState.buildSavedTemplateFromGroup(selected, tplName);
          customTemplateStore.save(saved);
          const prevText = saveBtn.textContent;
          saveBtn.textContent = 'Saved';
          setTimeout(() => {
            if (saveBtn.isConnected) saveBtn.textContent = prevText;
          }, 1200);
        });
      }

      if (selected.templateType !== 'custom') {
        const commitGroupHistory = (before: TransformSnapshot | null, desc: string) => {
          if (!before) return;
          const after = captureTransformSnapshot(selected);
          const angleChanged = before.dihedralAngleDeg !== after.dihedralAngleDeg;
          const modeChanged = before.adjustMode !== after.adjustMode;

          if (angleChanged || modeChanged) {
            this.workspaceState.history.push(
              new TransformCommand(this.workspaceState, selected.id, before, after, desc)
            );
          }
        };

        const setAdjMode = (adjMode: TemplateAdjustMode) => {
          const before = captureTransformSnapshot(selected);
          this.workspaceState.setGroupAdjustMode(selected, adjMode);
          commitGroupHistory(before, `Set ${selected.name} mode to ${adjMode}`);
          this.syncInputs(selected);
        };

        this.container.querySelector('#btn-dihedral-info')?.addEventListener('click', () => {
          this.dihedralInfoModal.open();
        });
        this.container.querySelector('#btn-mode-symmetric')?.addEventListener('click', () => setAdjMode('symmetric'));
        this.container.querySelector('#btn-mode-anchored')?.addEventListener('click', () => setAdjMode('anchored'));

        const rangeInput = this.container.querySelector('#inp-group-angle-range') as HTMLInputElement | null;
        const numInput = this.container.querySelector('#inp-group-angle-num') as HTMLInputElement | null;
        let angleDragBefore: TransformSnapshot | null = null;

        const updateBadge = () => {
          const cls =
            selected.templateType === 'wedge'
              ? classifyWedge(selected.dihedralAngleDeg)
              : classifyCone(selected.dihedralAngleDeg);
          this.updateCoxeterBadgeDom(cls);
        };

        if (rangeInput) {
          rangeInput.addEventListener('pointerdown', () => {
            angleDragBefore = captureTransformSnapshot(selected);
          });
          rangeInput.addEventListener('input', () => {
            const val = parseFloat(rangeInput.value);
            if (Number.isFinite(val)) {
              this.workspaceState.updateGroupAngle(selected, val);
              if (numInput) numInput.value = val.toFixed(1);
              updateBadge();
            }
          });
          rangeInput.addEventListener('change', () => {
            commitGroupHistory(angleDragBefore, `Set ${selected.name} angle to ${selected.dihedralAngleDeg.toFixed(1)} deg`);
            angleDragBefore = null;
          });
        }

        if (numInput) {
          numInput.addEventListener('focus', () => {
            this.isEditingInputField = true;
            angleDragBefore = captureTransformSnapshot(selected);
          });
          numInput.addEventListener('blur', () => {
            this.isEditingInputField = false;
            const val = parseFloat(numInput.value);
            if (Number.isFinite(val)) {
              this.workspaceState.updateGroupAngle(selected, val);
              commitGroupHistory(angleDragBefore, `Set ${selected.name} angle to ${selected.dihedralAngleDeg.toFixed(1)} deg`);
            }
            angleDragBefore = null;
            this.syncInputs(selected);
          });
          numInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') numInput.blur();
          });
        }

        const presetBtns = this.container.querySelectorAll<HTMLButtonElement>('[data-angle-preset]');
        presetBtns.forEach((btn) => {
          btn.addEventListener('click', () => {
            const val = parseFloat(btn.getAttribute('data-angle-preset') ?? '60');
            if (!Number.isFinite(val)) return;
            const before = captureTransformSnapshot(selected);
            this.workspaceState.updateGroupAngle(selected, val);
            commitGroupHistory(before, `Set ${selected.name} angle to ${val} deg`);
            this.syncInputs(selected);
          });
        });
      }
    }

    const inputs = this.container.querySelectorAll<HTMLInputElement>('.transform-input');
    inputs.forEach((input) => {
      input.addEventListener('focus', () => {
        this.isEditingInputField = true;
        this.activeEditingInputId = input.id;
        if (!this.inputFocusTransform) {
          this.inputFocusTransform = captureTransformSnapshot(selected);
          this.inputFocusAnchor = selected.getRotationAxis().anchor.clone();
        }
      });

      input.addEventListener('blur', () => {
        this.isEditingInputField = false;
        this.commitTransformEdit(selected);
        this.activeEditingInputId = null;
        this.inputFocusAnchor = null;
      });

      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          input.blur();
        }
      });
    });
  }

  private commitTransformEdit(selected: WorkspaceEntity): void {
    const before = this.inputFocusTransform;
    this.applyInputs(selected);

    if (before) {
      const after = captureTransformSnapshot(selected);
      const posChanged = !this.isVectorEqual(selected.position, before.position);
      const rotChanged = !this.isEulerEqual(selected.rotation, before.rotation);
      const scaleChanged = !this.isVectorEqual(selected.scale, before.scale);

      if (posChanged || rotChanged || scaleChanged) {
        this.workspaceState.history.push(
          new TransformCommand(
            this.workspaceState,
            selected.id,
            before,
            after,
            `Edit ${selected.name} transform`
          )
        );
      }
      this.inputFocusTransform = null;
      this.inputFocusAnchor = null;
    }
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

    const isRotEdit = Boolean(this.activeEditingInputId?.startsWith('inp-rot'));
    const isPosEdit = Boolean(this.activeEditingInputId?.startsWith('inp-pos'));
    const isAnchorEdit = Boolean(this.activeEditingInputId?.startsWith('inp-anchor'));
    const isDirEdit = Boolean(this.activeEditingInputId?.startsWith('inp-dir'));

    const basePos = this.inputFocusTransform
      ? new THREE.Vector3(this.inputFocusTransform.position.x, this.inputFocusTransform.position.y, this.inputFocusTransform.position.z)
      : selected.position.clone();
    const baseRot = this.inputFocusTransform
      ? new THREE.Euler(this.inputFocusTransform.rotation.x, this.inputFocusTransform.rotation.y, this.inputFocusTransform.rotation.z, selected.rotation.order)
      : selected.rotation.clone();
    const baseScale = this.inputFocusTransform
      ? new THREE.Vector3(this.inputFocusTransform.scale.x, this.inputFocusTransform.scale.y, this.inputFocusTransform.scale.z)
      : selected.scale.clone();

    const newRot = new THREE.Euler(
      Number.isFinite(rotX) ? degToRad(rotX) : baseRot.x,
      Number.isFinite(rotY) ? degToRad(rotY) : baseRot.y,
      Number.isFinite(rotZ) ? degToRad(rotZ) : baseRot.z
    );

    const newScale = new THREE.Vector3(
      Number.isFinite(scaleX) ? scaleX : baseScale.x,
      Number.isFinite(scaleY) ? scaleY : baseScale.y,
      Number.isFinite(scaleZ) ? scaleZ : baseScale.z
    );

    let finalPos = basePos.clone();
    if (isPosEdit) {
      finalPos.set(
        Number.isFinite(posX) ? posX : basePos.x,
        Number.isFinite(posY) ? posY : basePos.y,
        Number.isFinite(posZ) ? posZ : basePos.z
      );
    } else if (isRotEdit || (!isPosEdit && !this.isEulerEqual(newRot, baseRot))) {
      if (selected.rotationAxisMode !== 'center') {
        const anchor = this.inputFocusAnchor ?? selected.getRotationAxis().anchor;

        if (selected instanceof Mirror && (selected.rotationAxisMode === 'left_edge' || selected.rotationAxisMode === 'right_edge')) {
          const edgeOffset = selected.getStaticEdgeOffset();
          const qNew = new THREE.Quaternion().setFromEuler(newRot);
          finalPos = anchor.clone().sub(edgeOffset.clone().applyQuaternion(qNew));
        } else {
          const qOld = new THREE.Quaternion().setFromEuler(baseRot);
          const qNew = new THREE.Quaternion().setFromEuler(newRot);
          const deltaQ = qNew.clone().multiply(qOld.clone().invert());

          const v = basePos.clone().sub(anchor);
          v.applyQuaternion(deltaQ);
          finalPos = anchor.clone().add(v);
        }

        const elX = this.container.querySelector<HTMLInputElement>('#inp-pos-x');
        const elY = this.container.querySelector<HTMLInputElement>('#inp-pos-y');
        const elZ = this.container.querySelector<HTMLInputElement>('#inp-pos-z');
        if (elX) elX.value = finalPos.x.toFixed(2);
        if (elY) elY.value = finalPos.y.toFixed(2);
        if (elZ) elZ.value = finalPos.z.toFixed(2);
      }
    }

    selected.setTransform(finalPos, newRot, newScale);

    if (selected.rotationAxisMode === 'custom' && (isAnchorEdit || isDirEdit)) {
      const anchorX = parseFloat((this.container.querySelector('#inp-anchor-x') as HTMLInputElement)?.value ?? '0');
      const anchorY = parseFloat((this.container.querySelector('#inp-anchor-y') as HTMLInputElement)?.value ?? '0');
      const anchorZ = parseFloat((this.container.querySelector('#inp-anchor-z') as HTMLInputElement)?.value ?? '0');

      const dirX = parseFloat((this.container.querySelector('#inp-dir-x') as HTMLInputElement)?.value ?? '0');
      const dirY = parseFloat((this.container.querySelector('#inp-dir-y') as HTMLInputElement)?.value ?? '1');
      const dirZ = parseFloat((this.container.querySelector('#inp-dir-z') as HTMLInputElement)?.value ?? '0');

      if (Number.isFinite(anchorX) && Number.isFinite(anchorY) && Number.isFinite(anchorZ)) {
        const dirVec = new THREE.Vector3(
          Number.isFinite(dirX) ? dirX : 0,
          Number.isFinite(dirY) ? dirY : 1,
          Number.isFinite(dirZ) ? dirZ : 0
        );
        selected.setCustomRotationAxis(new THREE.Vector3(anchorX, anchorY, anchorZ), dirVec);
        if (this.interactionManager) {
          this.interactionManager.syncAxisProxy(selected);
        }
      }
    }
  }

  private syncInputs(entity: WorkspaceEntity): void {
    if (this.isEditingInputField) return;

    const nameInput = this.container.querySelector('#inp-entity-name') as HTMLInputElement | null;
    if (nameInput && document.activeElement !== nameInput && nameInput.value !== entity.name) {
      nameInput.value = entity.name;
    }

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

    const axisInfo = entity.getRotationAxis();
    updateVal('inp-anchor-x', axisInfo.anchor.x.toFixed(2));
    updateVal('inp-anchor-y', axisInfo.anchor.y.toFixed(2));
    updateVal('inp-anchor-z', axisInfo.anchor.z.toFixed(2));

    updateVal('inp-dir-x', axisInfo.direction.x.toFixed(2));
    updateVal('inp-dir-y', axisInfo.direction.y.toFixed(2));
    updateVal('inp-dir-z', axisInfo.direction.z.toFixed(2));

    const mode = entity.rotationAxisMode;
    const btnCenter = this.container.querySelector('#btn-axis-center');
    const btnLeft = this.container.querySelector('#btn-axis-left');
    const btnRight = this.container.querySelector('#btn-axis-right');
    const btnCustom = this.container.querySelector('#btn-axis-custom');

    btnCenter?.classList.toggle('active', mode === 'center');
    btnLeft?.classList.toggle('active', mode === 'left_edge');
    btnRight?.classList.toggle('active', mode === 'right_edge');
    btnCustom?.classList.toggle('active', mode === 'custom');

    const customControls = this.container.querySelector('#custom-axis-controls');
    if (customControls) {
      customControls.classList.toggle('hidden', mode !== 'custom');
    }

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
    } else if (entity instanceof MirrorGroup && entity.templateType !== 'custom') {
      this.container.querySelector('#btn-mode-symmetric')?.classList.toggle('active', entity.adjustMode === 'symmetric');
      this.container.querySelector('#btn-mode-anchored')?.classList.toggle('active', entity.adjustMode === 'anchored');

      const cls =
        entity.templateType === 'wedge'
          ? classifyWedge(entity.dihedralAngleDeg)
          : classifyCone(entity.dihedralAngleDeg);
      this.updateCoxeterBadgeDom(cls);

      const rangeInput = this.container.querySelector('#inp-group-angle-range') as HTMLInputElement | null;
      const numInput = this.container.querySelector('#inp-group-angle-num') as HTMLInputElement | null;
      if (rangeInput && document.activeElement !== rangeInput) {
        rangeInput.value = entity.dihedralAngleDeg.toFixed(0);
      }
      if (numInput && document.activeElement !== numInput) {
        numInput.value = entity.dihedralAngleDeg.toFixed(1);
      }
      const presetBtns = this.container.querySelectorAll<HTMLButtonElement>('[data-angle-preset]');
      presetBtns.forEach((btn) => {
        const preset = parseFloat(btn.getAttribute('data-angle-preset') ?? '0');
        btn.classList.toggle('active', Math.abs(entity.dihedralAngleDeg - preset) < 0.1);
      });
    }
  }

  private updateCoxeterBadgeDom(cls: CoxeterClassification): void {
    const badge = this.container.querySelector('#coxeter-status-badge');
    if (!badge) return;
    badge.outerHTML = this.renderCoxeterBadgeHtml(cls);
  }

  private isVectorEqual(a: THREE.Vector3, b: { x: number; y: number; z: number }, eps = 1e-4): boolean {
    return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
  }

  private isEulerEqual(a: THREE.Euler, b: { x: number; y: number; z: number }, eps = 1e-4): boolean {
    return Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps && Math.abs(a.z - b.z) < eps;
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
