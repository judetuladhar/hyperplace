import * as THREE from 'three';
import { WorkspaceState } from '../core/state/WorkspaceState';
import { WorkspaceEntity } from '../core/models/Entity';
import { Mirror } from '../core/models/Mirror';
import { MirrorGroup } from '../core/models/MirrorGroup';
import { ReferenceObject } from '../core/models/ReferenceObject';
import { customTemplateStore } from '../core/state/CustomTemplateStore';

export class HierarchyPanel {
  private readonly container: HTMLElement;
  private readonly workspaceState: WorkspaceState;
  private isCollapsed = false;
  private editingEntityId: string | null = null;
  private readonly expandedGroupIds: Set<string> = new Set();

  private listContainer!: HTMLElement;
  private badgeElement!: HTMLElement;

  constructor(parent: HTMLElement, workspaceState: WorkspaceState) {
    this.workspaceState = workspaceState;

    this.container = document.createElement('aside');
    this.container.className = 'hierarchy-panel';
    this.container.setAttribute('aria-label', 'Scene hierarchy and object spawning');
    parent.appendChild(this.container);

    this.render();
    this.bindEvents();
    this.updateList();
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="panel-header">
        <div class="panel-header-title">
          <svg class="panel-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
            <polyline points="2 17 12 22 22 17"></polyline>
            <polyline points="2 12 12 17 22 12"></polyline>
          </svg>
          <span class="panel-title-text">Hierarchy</span>
          <span id="hierarchy-count" class="count-badge">0</span>
        </div>
        <button id="btn-toggle-hierarchy" class="icon-toggle-btn" title="Toggle Hierarchy panel">
          <svg class="toggle-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 18 9 12 15 6"></polyline>
          </svg>
        </button>
      </div>

      <div class="hierarchy-body">
        <div class="spawn-section">
          <span class="section-label">Create</span>
          <div class="spawn-grid">
            <button id="btn-spawn-mirror" class="spawn-btn" title="Spawn square mirror at origin">
              <svg class="btn-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
              </svg>
              <span>+ Mirror</span>
            </button>
            <button id="btn-spawn-cube" class="spawn-btn" title="Spawn reference cube in front of mirror">
              <svg class="btn-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
              </svg>
              <span>+ Cube</span>
            </button>
            <button id="btn-spawn-sphere" class="spawn-btn" title="Spawn reference sphere in front of mirror">
              <svg class="btn-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
              </svg>
              <span>+ Sphere</span>
            </button>
          </div>
          <span class="section-label template-section-label">Templates</span>
          <div class="spawn-template-grid">
            <button id="btn-spawn-wedge" class="spawn-btn spawn-template-btn" title="Spawn 2-Mirror Dihedral Wedge group (2D kaleidoscope)">
              <svg class="btn-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="4 19 12 5 20 19"></polyline>
              </svg>
              <span>+ 2-Mirror Wedge</span>
            </button>
            <button id="btn-spawn-corner" class="spawn-btn spawn-template-btn" title="Spawn 3-Mirror Equal-Angle Corner group (3D chamber)">
              <svg class="btn-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z"></path>
                <polyline points="12 12 20 7.5"></polyline>
                <polyline points="12 12 12 21"></polyline>
                <polyline points="12 12 4 7.5"></polyline>
              </svg>
              <span>+ 3-Mirror Corner</span>
            </button>
          </div>
          <div id="custom-templates-section" class="custom-templates-section hidden"></div>
        </div>

        <div class="tree-section">
          <span class="section-label">Scene Entities</span>
          <div id="hierarchy-tree" class="hierarchy-tree-list"></div>
        </div>
      </div>
    `;

    this.listContainer = this.container.querySelector('#hierarchy-tree') as HTMLElement;
    this.badgeElement = this.container.querySelector('#hierarchy-count') as HTMLElement;
  }

  private bindEvents(): void {
    const toggleBtn = this.container.querySelector('#btn-toggle-hierarchy') as HTMLButtonElement;
    toggleBtn.addEventListener('click', () => {
      this.isCollapsed = !this.isCollapsed;
      this.container.classList.toggle('collapsed', this.isCollapsed);
    });

    const spawnMirrorBtn = this.container.querySelector('#btn-spawn-mirror') as HTMLButtonElement;
    spawnMirrorBtn.addEventListener('click', () => {
      const selected = this.workspaceState.getSelectedEntity();
      if (selected && selected instanceof Mirror) {
        this.workspaceState.createAdjacentMirror(selected);
      } else {
        const mirrors = this.workspaceState.getAllEntities().filter((e) => e.kind === 'mirror');
        const offset = mirrors.length * 2.0;
        this.workspaceState.createSquareMirror({
          position: new THREE.Vector3(offset, 1.0, 0)
        });
      }
    });

    const spawnCubeBtn = this.container.querySelector('#btn-spawn-cube') as HTMLButtonElement;
    spawnCubeBtn.addEventListener('click', () => {
      const cubes = this.workspaceState.getAllEntities().filter((e) => e instanceof ReferenceObject && e.shape === 'cube');
      const offset = cubes.length * 1.5;
      this.workspaceState.createReferenceObject('cube', {
        position: new THREE.Vector3(-2.0 - offset, 0.5, 2.0)
      });
    });

    const spawnSphereBtn = this.container.querySelector('#btn-spawn-sphere') as HTMLButtonElement;
    spawnSphereBtn.addEventListener('click', () => {
      const spheres = this.workspaceState.getAllEntities().filter((e) => e instanceof ReferenceObject && e.shape === 'sphere');
      const offset = spheres.length * 1.5;
      this.workspaceState.createReferenceObject('sphere', {
        position: new THREE.Vector3(2.0 + offset, 0.5, 2.0)
      });
    });

    const spawnWedgeBtn = this.container.querySelector('#btn-spawn-wedge') as HTMLButtonElement;
    spawnWedgeBtn.addEventListener('click', () => {
      const group = this.workspaceState.createMirrorWedgeGroup(60);
      this.expandedGroupIds.add(group.id);
      this.updateList();
    });

    const spawnCornerBtn = this.container.querySelector('#btn-spawn-corner') as HTMLButtonElement;
    spawnCornerBtn.addEventListener('click', () => {
      const group = this.workspaceState.createMirrorCornerGroup(90);
      this.expandedGroupIds.add(group.id);
      this.updateList();
    });

    this.workspaceState.onEntityAdded((entity) => {
      if (entity instanceof MirrorGroup) {
        this.expandedGroupIds.add(entity.id);
      }
      this.updateList();
    });
    this.workspaceState.onEntityRemoved(() => this.updateList());
    this.workspaceState.onEntityUpdated(() => {
      if (!this.editingEntityId) {
        this.updateList();
      }
    });
    this.workspaceState.onSelectionChanged(() => this.updateSelectionHighlight());
    customTemplateStore.onChange(() => this.renderCustomTemplates());
    this.renderCustomTemplates();
  }

  private renderCustomTemplates(): void {
    const container = this.container.querySelector('#custom-templates-section') as HTMLElement | null;
    if (!container) return;

    const templates = customTemplateStore.loadAll();
    if (templates.length === 0) {
      container.classList.add('hidden');
      container.innerHTML = '';
      return;
    }

    container.classList.remove('hidden');
    container.innerHTML = `
      <span class="section-label template-section-label">Custom Templates</span>
      <div class="custom-templates-list">
        ${templates
          .map(
            (tpl) => `
          <div class="custom-template-row">
            <button type="button" class="spawn-btn custom-template-spawn" data-spawn-tpl-id="${tpl.id}" title="Spawn ${this.escapeHtml(tpl.name)}">
              <span>+ ${this.escapeHtml(tpl.name)}</span>
            </button>
            <button type="button" class="tree-action-btn custom-template-del" data-del-tpl-id="${tpl.id}" title="Delete saved template">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    `;

    const spawnBtns = container.querySelectorAll<HTMLButtonElement>('[data-spawn-tpl-id]');
    spawnBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-spawn-tpl-id');
        const tpl = templates.find((t) => t.id === id);
        if (tpl) {
          const group = this.workspaceState.spawnCustomTemplate(tpl);
          this.expandedGroupIds.add(group.id);
          this.updateList();
        }
      });
    });

    const delBtns = container.querySelectorAll<HTMLButtonElement>('[data-del-tpl-id]');
    delBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-del-tpl-id');
        if (id) {
          customTemplateStore.delete(id);
        }
      });
    });
  }

  public updateList(): void {
    const entities = this.workspaceState.getAllEntities();
    this.badgeElement.textContent = String(entities.length);

    if (entities.length === 0) {
      this.listContainer.innerHTML = '<p class="tree-empty">No entities in workspace.</p>';
      return;
    }

    const selectedIds = new Set(this.workspaceState.getSelectedEntityIds());
    const topLevelEntities = entities.filter((e) => !e.parentId);

    const renderEntityRow = (entity: WorkspaceEntity, isChild = false): string => {
      const isSelected = selectedIds.has(entity.id);
      const isEditing = entity.id === this.editingEntityId;
      const iconSvg = this.getEntityIcon(entity);
      const isGroup = entity instanceof MirrorGroup;
      const isExpanded = isGroup && this.expandedGroupIds.has(entity.id);

      const expandBtnHtml = isGroup
        ? `<button class="tree-expand-btn ${isExpanded ? 'expanded' : ''}" data-expand-id="${entity.id}" title="${isExpanded ? 'Collapse group' : 'Expand group'}" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="9 18 15 12 9 6"></polyline>
            </svg>
          </button>`
        : '';

      const nameContent = isEditing
        ? `<input type="text" class="tree-rename-input" value="${this.escapeHtml(entity.name)}" data-rename-id="${entity.id}" />`
        : `<span class="tree-item-name" title="Double click to rename">${this.escapeHtml(entity.name)}</span>`;

      const extractBtnHtml = isChild
        ? `<button class="tree-action-btn tree-extract-btn" data-extract-id="${entity.id}" title="Extract from Group">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 3 21 3 21 9"></polyline>
              <line x1="10" y1="14" x2="21" y2="3"></line>
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            </svg>
          </button>`
        : '';

      let html = `
        <div class="tree-item ${isSelected ? 'selected' : ''} ${isChild ? 'tree-child-item' : ''}" data-id="${entity.id}">
          <div class="tree-item-main">
            ${expandBtnHtml}
            <span class="tree-item-icon">${iconSvg}</span>
            ${nameContent}
          </div>
          <div class="tree-item-actions">
            ${extractBtnHtml}
            <button class="tree-action-btn tree-edit-btn" data-edit-id="${entity.id}" title="Rename entity">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 20h9"></path>
                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
              </svg>
            </button>
            <button class="tree-action-btn tree-delete-btn" data-delete-id="${entity.id}" title="Delete entity">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </div>
      `;

      if (isGroup && isExpanded) {
        for (const childId of entity.childIds) {
          const child = this.workspaceState.getEntity(childId);
          if (child) {
            html += renderEntityRow(child, true);
          }
        }
      }

      return html;
    };

    this.listContainer.innerHTML = topLevelEntities.map((e) => renderEntityRow(e, false)).join('');

    this.bindRowEvents();
  }

  private bindRowEvents(): void {
    const expandBtns = this.listContainer.querySelectorAll<HTMLButtonElement>('.tree-expand-btn');
    expandBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-expand-id');
        if (id) {
          if (this.expandedGroupIds.has(id)) {
            this.expandedGroupIds.delete(id);
          } else {
            this.expandedGroupIds.add(id);
          }
          this.updateList();
        }
      });
    });

    const rows = this.listContainer.querySelectorAll<HTMLElement>('.tree-item');
    const orderedIds = Array.from(rows)
      .map((r) => r.getAttribute('data-id'))
      .filter((id): id is string => Boolean(id));

    rows.forEach((row) => {
      row.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.closest('.tree-action-btn') || target.closest('.tree-rename-input') || target.closest('.tree-expand-btn')) return;

        const id = row.getAttribute('data-id');
        if (id) {
          if (e.shiftKey) {
            this.workspaceState.selectEntityRange(id, orderedIds);
          } else if (e.ctrlKey || e.metaKey) {
            this.workspaceState.toggleEntitySelection(id);
          } else {
            this.workspaceState.selectEntity(id);
          }
        }
      });
    });

    const nameSpans = this.listContainer.querySelectorAll<HTMLElement>('.tree-item-name');
    nameSpans.forEach((span) => {
      span.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        const row = span.closest('.tree-item');
        const id = row?.getAttribute('data-id');
        if (id) {
          this.startRenaming(id);
        }
      });
    });

    const extractBtns = this.listContainer.querySelectorAll<HTMLButtonElement>('.tree-extract-btn');
    extractBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-extract-id');
        if (id) {
          this.workspaceState.extractChildFromGroup(id);
        }
      });
    });

    const editBtns = this.listContainer.querySelectorAll<HTMLButtonElement>('.tree-edit-btn');
    editBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-edit-id');
        if (id) {
          this.startRenaming(id);
        }
      });
    });

    const deleteBtns = this.listContainer.querySelectorAll<HTMLButtonElement>('.tree-delete-btn');
    deleteBtns.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-delete-id');
        if (id) {
          this.workspaceState.removeEntity(id);
        }
      });
    });

    const renameInputs = this.listContainer.querySelectorAll<HTMLInputElement>('.tree-rename-input');
    renameInputs.forEach((input) => {
      input.focus();
      input.select();

      const commit = () => {
        const id = input.getAttribute('data-rename-id');
        if (id) {
          const newName = input.value.trim();
          if (newName.length > 0) {
            this.workspaceState.renameEntity(id, newName);
          }
        }
        this.editingEntityId = null;
        this.updateList();
      };

      input.addEventListener('blur', commit);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          input.blur();
        } else if (e.key === 'Escape') {
          this.editingEntityId = null;
          this.updateList();
        }
      });
    });
  }

  private startRenaming(id: string): void {
    this.editingEntityId = id;
    this.updateList();
  }

  private updateSelectionHighlight(): void {
    const selectedIds = new Set(this.workspaceState.getSelectedEntityIds());
    const rows = this.listContainer.querySelectorAll<HTMLElement>('.tree-item');
    rows.forEach((row) => {
      const id = row.getAttribute('data-id');
      row.classList.toggle('selected', Boolean(id && selectedIds.has(id)));
    });
  }

  private getEntityIcon(entity: WorkspaceEntity): string {
    if (entity instanceof MirrorGroup) {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 2 7 12 12 22 7 12 2"></polygon><polyline points="2 17 12 22 22 17"></polyline><polyline points="2 12 12 17 22 12"></polyline></svg>`;
    }
    if (entity instanceof Mirror) {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"></rect></svg>`;
    }
    const ref = entity as ReferenceObject;
    if (ref.shape === 'cube') {
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path></svg>`;
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle></svg>`;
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
