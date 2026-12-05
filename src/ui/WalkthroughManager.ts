import { WorkspaceState } from '../core/state/WorkspaceState';
import { MirrorGroup } from '../core/models/MirrorGroup';
import { Mirror } from '../core/models/Mirror';

export interface WalkthroughContext {
  workspaceState: WorkspaceState;
  ensureHierarchyExpanded: () => void;
}

export interface WalkthroughStep {
  id: string;
  title: string;
  badge: string;
  bodyHtml: string;
  targetSelector: string | null;
  placement?: 'right' | 'left' | 'bottom' | 'top' | 'center';
  onEnter?: (ctx: WalkthroughContext) => void;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'workspace',
    title: '3D Workspace & Mirrors',
    badge: 'Stage 1 of 7',
    targetSelector: null,
    placement: 'center',
    bodyHtml: `
      <p>Hyperplace renders physical mirrors and reference objects in real time inside an interactive 3D viewport.</p>
      <p>Navigate freely using <strong>Left Drag</strong> (orbit), <strong>Right Drag</strong> (pan), <strong>Scroll</strong> (zoom), or <strong>WASD + E/Q</strong> for 3D flight as you inspect how objects reflect across mirror surfaces.</p>
    `
  },
  {
    id: 'creation',
    title: 'Creation Bar',
    badge: 'Stage 2 of 7',
    targetSelector: '.spawn-section',
    placement: 'right',
    onEnter: (ctx) => ctx.ensureHierarchyExpanded(),
    bodyHtml: `
      <p>Use the <strong>Create</strong> section to spawn individual planar mirrors, reference cubes, or spheres at the origin.</p>
      <p>The <strong>Templates</strong> row spawns ready-to-adjust parametric assemblies: a <strong>2-Mirror Wedge</strong> (planar dihedral kaleidoscope) or a <strong>3-Mirror Cone</strong> (a 3-sided conical chamber meeting at a shared apex).</p>
    `
  },
  {
    id: 'properties',
    title: 'Properties Panel',
    badge: 'Stage 3 of 7',
    targetSelector: '.inspector-panel',
    placement: 'left',
    onEnter: (ctx) => {
      if (!ctx.workspaceState.getSelectedEntity()) {
        const entities = ctx.workspaceState.getAllEntities();
        const preferred =
          entities.find((e) => e instanceof MirrorGroup) ??
          entities.find((e) => e instanceof Mirror) ??
          entities[0];
        if (preferred) {
          ctx.workspaceState.selectEntity(preferred.id);
        }
      }
    },
    bodyHtml: `
      <p>Selecting any mirror, object, or group opens the <strong>Properties</strong> inspector on the right.</p>
      <p>Edit exact Position, Rotation, and Scale coordinates, switch between <strong>Symmetric</strong> and <strong>Anchored</strong> modes, drag dihedral angle sliders, and read the <strong>About this Template</strong> reference card.</p>
    `
  },
  {
    id: 'hierarchy',
    title: 'Hierarchy Tree',
    badge: 'Stage 4 of 7',
    targetSelector: '.tree-section',
    placement: 'right',
    onEnter: (ctx) => ctx.ensureHierarchyExpanded(),
    bodyHtml: `
      <p><strong>Scene Entities</strong> lists every mirror, reference object, and group in your workspace.</p>
      <p>Click to select, <strong>Ctrl/Cmd + Click</strong> for multi-select, or <strong>Shift + Click</strong> for range select. Expand groups to inspect, rename, or extract individual child faces.</p>
    `
  },
  {
    id: 'gizmos',
    title: 'Transform Gizmos & Pivots',
    badge: 'Stage 5 of 7',
    targetSelector: '.header-center',
    placement: 'bottom',
    onEnter: (ctx) => {
      if (!ctx.workspaceState.getSelectedEntity()) {
        const first = ctx.workspaceState.getAllEntities()[0];
        if (first) ctx.workspaceState.selectEntity(first.id);
      }
    },
    bodyHtml: `
      <p>Switch gizmo modes with <strong>T</strong> (Translate), <strong>R</strong> (Rotate), and <strong>G</strong> (Scale). Press <strong>X</strong> for grid snapping or <strong>V</strong> to edit mirror vertices directly, and press <strong>H</strong> to cycle pivots between center and edge hinges.</p>
      <p>This top bar also lets you switch reflection display modes (<strong>Optical</strong>, <strong>Chambers</strong>, <strong>Off</strong>) and set recursion <strong>Depth</strong>.</p>
    `
  },
  {
    id: 'grouping',
    title: 'Grouping & Templates',
    badge: 'Stage 6 of 7',
    targetSelector: '.spawn-template-grid',
    placement: 'right',
    onEnter: (ctx) => ctx.ensureHierarchyExpanded(),
    bodyHtml: `
      <p>Select multiple items and press <strong>Ctrl/Cmd + G</strong> to combine them into a group, or <strong>Ctrl/Cmd + Shift + G</strong> to ungroup while keeping world transforms.</p>
      <p>Use <strong>Ctrl/Cmd + C / V</strong> to duplicate entities or entire groups, and save any custom assembly as a repeatable template in your local library.</p>
    `
  },
  {
    id: 'math',
    title: 'Workspace Navigation & Contextual Help',
    badge: 'Stage 7 of 7',
    targetSelector: null,
    placement: 'center',
    bodyHtml: `
      <p>Hover over almost any toolbar button, sidebar action, or inspector label to see a <strong>context-sensitive helper tooltip</strong>. Technical controls also include a <strong>[?] info button</strong> that opens an in-depth explanation modal.</p>
      <p>Use <strong>Presets</strong> in the top bar to load calibrated 2-Mirror Wedges or 3-Mirror Cones (based on Roe Goodman's analysis of dihedral and conical reflection groups), or reopen <strong>Manual</strong> and <strong>Tour</strong> anytime.</p>
    `
  }
];

export class WalkthroughManager {
  private readonly layer: HTMLElement;
  private readonly backdrop: HTMLElement;
  private readonly spotlight: HTMLElement;
  private readonly card: HTMLElement;

  private readonly badgeEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly bodyEl: HTMLElement;
  private readonly dotsEl: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  private readonly skipBtn: HTMLButtonElement;
  private readonly closeBtn: HTMLButtonElement;

  private readonly context: WalkthroughContext;
  private currentIndex = 0;
  private active = false;
  private resizeRafId: number | null = null;
  private targetResizeObserver: ResizeObserver | null = null;

  private readonly onKeyDown: (e: KeyboardEvent) => void;
  private readonly onResize: () => void;

  constructor(parent: HTMLElement, context: WalkthroughContext) {
    this.context = context;

    this.layer = document.createElement('div');
    this.layer.className = 'walkthrough-layer hidden';
    this.layer.setAttribute('role', 'dialog');
    this.layer.setAttribute('aria-modal', 'true');
    this.layer.setAttribute('aria-label', 'Interactive walkthrough tour');

    this.layer.innerHTML = `
      <div class="walkthrough-backdrop"></div>
      <div class="walkthrough-spotlight hidden" aria-hidden="true"></div>
      <div class="walkthrough-card">
        <div class="walkthrough-header">
          <div class="walkthrough-header-meta">
            <span id="wt-badge" class="walkthrough-badge">Stage 1 of 7</span>
            <div id="wt-dots" class="walkthrough-step-dots" aria-hidden="true"></div>
          </div>
          <button id="btn-wt-close" class="modal-close-btn" type="button" title="Exit tour" aria-label="Exit tour">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div class="walkthrough-body">
          <h3 id="wt-title" class="walkthrough-title"></h3>
          <div id="wt-body" class="walkthrough-copy"></div>
        </div>
        <div class="walkthrough-footer">
          <button id="btn-wt-skip" class="walkthrough-skip-btn" type="button">Skip Tour</button>
          <div class="walkthrough-nav-group">
            <button id="btn-wt-back" class="walkthrough-nav-btn secondary" type="button">Back</button>
            <button id="btn-wt-next" class="walkthrough-nav-btn primary" type="button">Next</button>
          </div>
        </div>
      </div>
    `;
    parent.appendChild(this.layer);

    this.backdrop = this.layer.querySelector('.walkthrough-backdrop') as HTMLElement;
    this.spotlight = this.layer.querySelector('.walkthrough-spotlight') as HTMLElement;
    this.card = this.layer.querySelector('.walkthrough-card') as HTMLElement;

    this.badgeEl = this.layer.querySelector('#wt-badge') as HTMLElement;
    this.titleEl = this.layer.querySelector('#wt-title') as HTMLElement;
    this.bodyEl = this.layer.querySelector('#wt-body') as HTMLElement;
    this.dotsEl = this.layer.querySelector('#wt-dots') as HTMLElement;
    this.backBtn = this.layer.querySelector('#btn-wt-back') as HTMLButtonElement;
    this.nextBtn = this.layer.querySelector('#btn-wt-next') as HTMLButtonElement;
    this.skipBtn = this.layer.querySelector('#btn-wt-skip') as HTMLButtonElement;
    this.closeBtn = this.layer.querySelector('#btn-wt-close') as HTMLButtonElement;

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.active) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.stop();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        e.stopPropagation();
        this.next();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopPropagation();
        this.back();
      } else if (e.key === 'Enter') {
        const activeEl = document.activeElement;
        if (activeEl !== this.backBtn && activeEl !== this.skipBtn && activeEl !== this.closeBtn) {
          e.preventDefault();
          e.stopPropagation();
          this.next();
        }
      }
    };

    this.onResize = () => {
      if (this.active) {
        this.scheduleReposition();
      }
    };

    this.bindEvents();
  }

  private bindEvents(): void {
    this.skipBtn.addEventListener('click', () => this.stop());
    this.closeBtn.addEventListener('click', () => this.stop());
    this.backBtn.addEventListener('click', () => this.back());
    this.nextBtn.addEventListener('click', () => this.next());

    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('scroll', this.onResize, true);
  }

  private scheduleReposition(): void {
    if (this.resizeRafId !== null) return;
    this.resizeRafId = requestAnimationFrame(() => {
      this.resizeRafId = null;
      if (this.active) {
        this.positionCurrentStep();
      }
    });
  }

  private observeTarget(target: HTMLElement | null): void {
    if (this.targetResizeObserver) {
      this.targetResizeObserver.disconnect();
      this.targetResizeObserver = null;
    }
    if (target && typeof ResizeObserver !== 'undefined') {
      this.targetResizeObserver = new ResizeObserver(() => {
        if (this.active) {
          this.scheduleReposition();
        }
      });
      this.targetResizeObserver.observe(target);
    }
  }

  public start(startIndex = 0): void {
    this.active = true;
    this.currentIndex = Math.max(0, Math.min(WALKTHROUGH_STEPS.length - 1, startIndex));
    this.layer.classList.remove('hidden');
    this.renderStep();
    requestAnimationFrame(() => {
      if (this.active) {
        this.nextBtn.focus();
      }
    });
  }

  public stop(): void {
    this.active = false;
    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }
    this.observeTarget(null);
    this.layer.classList.add('hidden');
    this.spotlight.classList.add('hidden');
  }

  public isActive(): boolean {
    return this.active;
  }

  private back(): void {
    if (this.currentIndex > 0) {
      this.currentIndex -= 1;
      this.renderStep();
    }
  }

  private next(): void {
    if (this.currentIndex < WALKTHROUGH_STEPS.length - 1) {
      this.currentIndex += 1;
      this.renderStep();
    } else {
      this.stop();
    }
  }

  private renderStep(): void {
    const step = WALKTHROUGH_STEPS[this.currentIndex];
    if (step.onEnter) {
      step.onEnter(this.context);
    }

    this.badgeEl.textContent = step.badge;
    this.titleEl.textContent = step.title;
    this.bodyEl.innerHTML = step.bodyHtml;

    this.dotsEl.innerHTML = WALKTHROUGH_STEPS.map(
      (s, idx) =>
        `<span class="walkthrough-dot ${idx === this.currentIndex ? 'active' : idx < this.currentIndex ? 'done' : ''}" data-step-id="${s.id}"></span>`
    ).join('');

    this.backBtn.disabled = this.currentIndex === 0;
    this.nextBtn.textContent = this.currentIndex === WALKTHROUGH_STEPS.length - 1 ? 'Finish' : 'Next';

    requestAnimationFrame(() => {
      if (this.active) {
        this.positionCurrentStep();
      }
    });
  }

  private positionCurrentStep(): void {
    const step = WALKTHROUGH_STEPS[this.currentIndex];
    const target = step.targetSelector ? document.querySelector<HTMLElement>(step.targetSelector) : null;
    const isTargetVisible = Boolean(target && !target.classList.contains('hidden') && target.offsetWidth > 0 && target.offsetHeight > 0);

    if (!target || !isTargetVisible || step.placement === 'center') {
      this.observeTarget(null);
      this.spotlight.classList.add('hidden');
      this.backdrop.classList.remove('hidden');
      this.card.style.top = '50%';
      this.card.style.left = '50%';
      this.card.style.transform = 'translate(-50%, -50%)';
      return;
    }

    const rect = target.getBoundingClientRect();
    this.observeTarget(target);
    const pad = 8;
    const spotLeft = Math.max(4, rect.left - pad);
    const spotTop = Math.max(4, rect.top - pad);
    const spotWidth = Math.min(window.innerWidth - spotLeft - 4, rect.width + pad * 2);
    const spotHeight = Math.min(window.innerHeight - spotTop - 4, rect.height + pad * 2);

    this.backdrop.classList.add('hidden');
    this.spotlight.classList.remove('hidden');
    this.spotlight.style.left = `${Math.round(spotLeft)}px`;
    this.spotlight.style.top = `${Math.round(spotTop)}px`;
    this.spotlight.style.width = `${Math.round(spotWidth)}px`;
    this.spotlight.style.height = `${Math.round(spotHeight)}px`;

    this.card.style.transform = 'none';
    const cardRect = this.card.getBoundingClientRect();
    const gap = 16;
    const margin = 16;

    let cardLeft = (window.innerWidth - cardRect.width) / 2;
    let cardTop = (window.innerHeight - cardRect.height) / 2;

    if (step.placement === 'right') {
      cardLeft = spotLeft + spotWidth + gap;
      cardTop = Math.max(margin, spotTop);
      if (cardLeft + cardRect.width > window.innerWidth - margin) {
        cardLeft = Math.max(margin, spotLeft - cardRect.width - gap);
      }
    } else if (step.placement === 'left') {
      cardLeft = spotLeft - cardRect.width - gap;
      cardTop = Math.max(margin, spotTop);
      if (cardLeft < margin) {
        cardLeft = Math.min(window.innerWidth - cardRect.width - margin, spotLeft + spotWidth + gap);
      }
    } else if (step.placement === 'bottom') {
      cardLeft = spotLeft + spotWidth / 2 - cardRect.width / 2;
      cardTop = spotTop + spotHeight + gap;
      if (cardTop + cardRect.height > window.innerHeight - margin) {
        cardTop = Math.max(margin, spotTop - cardRect.height - gap);
      }
    } else if (step.placement === 'top') {
      cardLeft = spotLeft + spotWidth / 2 - cardRect.width / 2;
      cardTop = spotTop - cardRect.height - gap;
    }

    cardLeft = Math.max(margin, Math.min(window.innerWidth - cardRect.width - margin, cardLeft));
    cardTop = Math.max(margin, Math.min(window.innerHeight - cardRect.height - margin, cardTop));

    this.card.style.left = `${Math.round(cardLeft)}px`;
    this.card.style.top = `${Math.round(cardTop)}px`;
  }

  public dispose(): void {
    this.stop();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('scroll', this.onResize, true);
    this.layer.remove();
  }
}
