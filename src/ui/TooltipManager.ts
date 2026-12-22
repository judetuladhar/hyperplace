export interface TooltipEntry {
  summary: string;
  infoTitle?: string;
  infoBodyHtml?: string;
}

export const TOOLTIP_REGISTRY: Record<string, TooltipEntry> = {
  'about-hyperplace': {
    summary: 'About Hyperplace, the University of Waterloo Fall 2026 DRP project, and its mathematical background.'
  },
  'tool-translate': {
    summary: 'Move the selected entity or group along X, Y, or Z axes (Hotkey: T).'
  },
  'tool-rotate': {
    summary: 'Rotate the selected entity around its active pivot or hinge axis (Hotkey: R).'
  },
  'tool-scale': {
    summary: 'Scale the selected entity along local axes (Hotkey: G).'
  },
  'mode-optical': {
    summary: 'Render realistic mirror reflections clipped to each physical mirror aperture.',
    infoTitle: 'Optical Mode (Aperture Stencil Masking)',
    infoBodyHtml: `
      <p><strong>Optical Mode</strong> uses GPU stencil masking so reflections appear strictly inside the physical boundary of each mirror face.</p>
      <p>This reproduces what a viewer actually sees looking into physical mirrors from any camera angle, including multi-bounce reflections in wedges and 3D cones.</p>
    `
  },
  'mode-chambers': {
    summary: 'Reveal all virtual chamber copies and optical ray paths in 3D space.',
    infoTitle: 'Chambers Mode (Virtual Chamber Tree)',
    infoBodyHtml: `
      <p><strong>Chambers Mode</strong> renders every reachable virtual chamber copy produced by the reflection group without aperture clipping, along with optical ray segments.</p>
      <p>Use this mode to inspect the full geometric tessellation described in Roe Goodman's analysis of dihedral and conical reflection groups.</p>
    `
  },
  'mode-off': {
    summary: 'Show plain mirror planes with reflections disabled for clear geometry editing.'
  },
  'reflection-depth': {
    summary: 'Set maximum reflection bounces from 1 to 99 (breadth-first up to 500 ghosts).',
    infoTitle: 'Reflection Recursion Depth',
    infoBodyHtml: `
      <p>Controls how many mirror bounces are evaluated from each reference object (from <code>1</code> to <code>99</code>).</p>
      <p>Reflections are expanded level-by-level (breadth-first) and capped at 500 total virtual instances across all objects to keep frame rates responsive.</p>
    `
  },
  'ghost-appearance': {
    summary: 'Toggle reflected objects between Highlighted (tinted wireframe) and Normal (natural material).',
    infoTitle: 'Reflection Appearance: Highlight vs. Normal',
    infoBodyHtml: `
      <p><strong>Highlight:</strong> Tints reflected objects with a subtle translucent glow and wireframe edge so virtual chambers are easy to distinguish from physical objects.</p>
      <p><strong>Normal:</strong> Renders reflected objects with their natural solid shading and no wireframe highlight, matching real-world mirror reflections.</p>
    `
  },
  presets: {
    summary: 'Load a ready-made 2-Mirror Wedge or 3D Coxeter Cone scene preset.',
    infoTitle: 'Quick Scene Presets',
    infoBodyHtml: `
      <p>Instantly replaces the workspace with a calibrated kaleidoscope chamber and an interior reference cube:</p>
      <ul class="manual-list dihedral-info-list">
        <li><span>2-Mirror Wedge (60&deg;)</span><kbd>I2(3), 6 chambers</kbd></li>
        <li><span>(2,3,4) Octahedral Cone</span><kbd>90&deg;, 60&deg;, 45&deg; (48 chambers)</kbd></li>
        <li><span>(2,3,5) Icosahedral Cone</span><kbd>90&deg;, 60&deg;, 36&deg; (120 chambers)</kbd></li>
      </ul>
      <p>Loading a preset is recorded as a single Undo step (<code>Ctrl/Cmd + Z</code>).</p>
    `
  },
  grid: {
    summary: 'Configure grid dimensions and toggle XZ, XY, and YZ reference planes.'
  },
  presentation: {
    summary: 'Hide all studio panels for an unobstructed 3D viewport (Hotkey: Z).'
  },
  tour: {
    summary: 'Launch the 7-step interactive walkthrough of Hyperplace.'
  },
  manual: {
    summary: 'Open the full keyboard shortcuts and camera controls reference.'
  },
  theme: {
    summary: 'Cycle the 3D viewport atmosphere between Slate, Bright, and Dark.'
  },
  'spawn-mirror': {
    summary: 'Add a planar mirror at the origin, or adjacent to the selected mirror.'
  },
  'spawn-cube': {
    summary: 'Add a reference cube to observe reflections inside mirror chambers.'
  },
  'spawn-sphere': {
    summary: 'Add a reference sphere to observe reflections inside mirror chambers.'
  },
  'spawn-wedge': {
    summary: 'Create a 2-Mirror Dihedral Wedge group for 2D kaleidoscope tilings.',
    infoTitle: '2-Mirror Dihedral Wedge',
    infoBodyHtml: `
      <p>Spawns two rectangular mirrors joined along a shared vertical hinge edge.</p>
      <p>Adjust the dihedral angle in the Properties panel. When <code>&theta; = 180&deg; / m</code> (such as 90&deg;, 60&deg;, 45&deg;, 36&deg;, or 30&deg;), the wedge produces a finite, non-overlapping <code>I<sub>2</sub>(m)</code> chamber tiling.</p>
    `
  },
  'spawn-cone': {
    summary: 'Create a 3-Mirror Cone (3-sided conical chamber) meeting at a single apex.',
    infoTitle: '3-Mirror Cone Chamber',
    infoBodyHtml: `
      <p>Spawns three congruent triangular mirrors meeting at a common apex vertex to form a 3-sided conical chamber with an open front aperture.</p>
      <p>Equal pairwise angles of <code>90&deg;</code> yield an 8-chamber orthogonal cone; other angles let you inspect spherical Coxeter chambers in real time.</p>
    `
  },
  'mirror-surface': {
    summary: 'Switch between Single-Sided (striped non-reflective back) and Double-Sided (reflective on both faces).'
  },
  'mirror-shape': {
    summary: 'Switch this mirror between Square, Triangle (right), Equilateral, Pentagon, Hexagon, Octagon, or Circle.'
  },
  'adjust-mode': {
    summary: 'Choose Symmetric (both sides move) or Anchored (keep one face fixed) angle adjustment.',
    infoTitle: 'Symmetric vs. Anchored Adjustment',
    infoBodyHtml: `
      <p><strong>Symmetric:</strong> Rotates all mirror faces evenly around the group's central symmetry axis as you change the dihedral angle.</p>
      <p><strong>Anchored:</strong> Keeps the primary reference mirror fixed in place and pivots the remaining mirror(s) relative to it.</p>
    `
  },
  'rotation-axis': {
    summary: 'Select whether Rotate (R) pivots around the center, an edge hinge, or a custom axis (Hotkey: H).',
    infoTitle: 'Transform Pivots & Hinge Axes',
    infoBodyHtml: `
      <p>For mirrors and groups, you can switch the rotation pivot between the geometric center, any boundary edge hinge, or a custom picked axis.</p>
      <p>Press <strong>H</strong> in the viewport to cycle through available hinge axes without leaving the 3D canvas.</p>
    `
  },
  'group-actions': {
    summary: 'Dissolve this group into independent entities or save it as a reusable template.',
    infoTitle: 'Grouping & Reusable Templates',
    infoBodyHtml: `
      <p>Select two or more entities and press <strong>Ctrl/Cmd + G</strong> to group them, or click <strong>Ungroup</strong> (<strong>Ctrl/Cmd + Shift + G</strong>) to release children at their current world transforms.</p>
      <p>Any custom group can also be saved to your local template library for one-click spawning.</p>
    `
  }
};

export class TooltipManager {
  private readonly tooltipEl: HTMLElement;
  private readonly textEl: HTMLElement;
  private readonly infoBtn: HTMLButtonElement;

  private readonly modalBackdrop: HTMLElement;
  private readonly modalTitleEl: HTMLElement;
  private readonly modalBodyEl: HTMLElement;

  private activeTarget: HTMLElement | null = null;
  private activeEntry: TooltipEntry | null = null;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private isModalOpen = false;

  private readonly onPointerOver: (e: PointerEvent) => void;
  private readonly onPointerOut: (e: PointerEvent) => void;
  private readonly onFocusIn: (e: FocusEvent) => void;
  private readonly onFocusOut: (e: FocusEvent) => void;
  private readonly onPointerDownDoc: (e: PointerEvent) => void;
  private readonly onScrollDoc: () => void;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'studio-tooltip hidden';
    this.tooltipEl.setAttribute('role', 'tooltip');
    this.tooltipEl.innerHTML = `
      <span class="studio-tooltip-text"></span>
      <button type="button" class="studio-tooltip-info-btn hidden" title="More details" aria-label="More details">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
          <line x1="12" y1="17" x2="12.01" y2="17"></line>
        </svg>
      </button>
    `;
    parent.appendChild(this.tooltipEl);

    this.textEl = this.tooltipEl.querySelector('.studio-tooltip-text') as HTMLElement;
    this.infoBtn = this.tooltipEl.querySelector('.studio-tooltip-info-btn') as HTMLButtonElement;

    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'manual-modal-backdrop studio-info-backdrop hidden';
    this.modalBackdrop.setAttribute('role', 'dialog');
    this.modalBackdrop.setAttribute('aria-modal', 'true');
    this.modalBackdrop.setAttribute('aria-label', 'Feature details');
    this.modalBackdrop.innerHTML = `
      <div class="manual-modal-card studio-info-card">
        <div class="manual-modal-header">
          <div class="manual-modal-title">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span id="studio-info-modal-title">Details</span>
          </div>
          <button id="btn-close-studio-info" class="modal-close-btn" type="button" title="Close" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
        <div id="studio-info-modal-body" class="manual-modal-body studio-info-body"></div>
        <div class="manual-modal-footer">
          <button id="btn-studio-info-done" class="manual-close-primary" type="button">Close</button>
        </div>
      </div>
    `;
    parent.appendChild(this.modalBackdrop);

    this.modalTitleEl = this.modalBackdrop.querySelector('#studio-info-modal-title') as HTMLElement;
    this.modalBodyEl = this.modalBackdrop.querySelector('#studio-info-modal-body') as HTMLElement;

    this.onPointerOver = (e: PointerEvent) => {
      const target = this.findTooltipTarget(e.target);
      if (target) {
        this.scheduleShow(target);
      }
    };

    this.onPointerOut = (e: PointerEvent) => {
      const target = this.findTooltipTarget(e.target);
      if (!target || target !== this.activeTarget) return;
      const related = e.relatedTarget as Node | null;
      if (related && (target.contains(related) || this.tooltipEl.contains(related))) {
        return;
      }
      this.scheduleHide();
    };

    this.onFocusIn = (e: FocusEvent) => {
      const target = this.findTooltipTarget(e.target);
      if (target) {
        this.scheduleShow(target, 120);
      }
    };

    this.onFocusOut = (e: FocusEvent) => {
      const related = e.relatedTarget as Node | null;
      if (related && this.tooltipEl.contains(related)) return;
      this.scheduleHide();
    };

    this.onPointerDownDoc = (e: PointerEvent) => {
      const node = e.target as Node | null;
      if (node && this.tooltipEl.contains(node)) return;
      this.hide();
    };

    this.onScrollDoc = () => {
      this.hide();
    };

    this.onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (this.isModalOpen) {
          e.stopPropagation();
          this.closeModal();
        } else {
          this.hide();
        }
      }
    };

    this.bindEvents();
  }

  private bindEvents(): void {
    document.addEventListener('pointerover', this.onPointerOver);
    document.addEventListener('pointerout', this.onPointerOut);
    document.addEventListener('focusin', this.onFocusIn);
    document.addEventListener('focusout', this.onFocusOut);
    document.addEventListener('pointerdown', this.onPointerDownDoc);
    document.addEventListener('scroll', this.onScrollDoc, true);
    window.addEventListener('keydown', this.onKeyDown);

    this.tooltipEl.addEventListener('pointerenter', () => {
      this.clearHideTimer();
    });
    this.tooltipEl.addEventListener('pointerleave', () => {
      this.scheduleHide();
    });

    this.infoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeEntry?.infoTitle && this.activeEntry.infoBodyHtml) {
        this.openModal(this.activeEntry.infoTitle, this.activeEntry.infoBodyHtml);
        this.hide();
      }
    });

    this.modalBackdrop.querySelector('#btn-close-studio-info')?.addEventListener('click', () => this.closeModal());
    this.modalBackdrop.querySelector('#btn-studio-info-done')?.addEventListener('click', () => this.closeModal());
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) {
        this.closeModal();
      }
    });
  }

  private findTooltipTarget(raw: EventTarget | null): HTMLElement | null {
    if (!(raw instanceof Element)) return null;
    return raw.closest<HTMLElement>('[data-tooltip-id]');
  }

  private clearShowTimer(): void {
    if (this.showTimer !== null) {
      window.clearTimeout(this.showTimer);
      this.showTimer = null;
    }
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private scheduleShow(target: HTMLElement, delayMs = 220): void {
    this.clearHideTimer();
    if (this.activeTarget === target && !this.tooltipEl.classList.contains('hidden')) {
      return;
    }
    this.clearShowTimer();
    this.activeTarget = target;
    this.showTimer = window.setTimeout(() => {
      this.showForTarget(target);
    }, delayMs);
  }

  private scheduleHide(): void {
    this.clearShowTimer();
    this.clearHideTimer();
    this.hideTimer = window.setTimeout(() => {
      this.hide();
    }, 140);
  }

  private showForTarget(target: HTMLElement): void {
    if (!target.isConnected) return;
    const id = target.getAttribute('data-tooltip-id');
    if (!id) return;
    const entry = TOOLTIP_REGISTRY[id];
    if (!entry) return;

    this.activeTarget = target;
    this.activeEntry = entry;
    this.textEl.textContent = entry.summary;
    const hasInfo = Boolean(entry.infoTitle && entry.infoBodyHtml);
    this.infoBtn.classList.toggle('hidden', !hasInfo);

    this.tooltipEl.classList.remove('hidden');
    this.positionTooltip(target);
  }

  private positionTooltip(target: HTMLElement): void {
    const rect = target.getBoundingClientRect();
    const tipRect = this.tooltipEl.getBoundingClientRect();
    const margin = 12;

    let top = rect.bottom + 8;
    if (top + tipRect.height > window.innerHeight - margin) {
      top = Math.max(margin, rect.top - tipRect.height - 8);
    }

    let left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(margin, Math.min(window.innerWidth - tipRect.width - margin, left));

    this.tooltipEl.style.top = `${Math.round(top)}px`;
    this.tooltipEl.style.left = `${Math.round(left)}px`;
  }

  public hide(): void {
    this.clearShowTimer();
    this.clearHideTimer();
    this.activeTarget = null;
    this.tooltipEl.classList.add('hidden');
  }

  public openModal(title: string, bodyHtml: string): void {
    this.modalTitleEl.textContent = title;
    this.modalBodyEl.innerHTML = bodyHtml;
    this.isModalOpen = true;
    this.modalBackdrop.classList.remove('hidden');
  }

  public closeModal(): void {
    this.isModalOpen = false;
    this.modalBackdrop.classList.add('hidden');
  }

  public dispose(): void {
    this.clearShowTimer();
    this.clearHideTimer();
    document.removeEventListener('pointerover', this.onPointerOver);
    document.removeEventListener('pointerout', this.onPointerOut);
    document.removeEventListener('focusin', this.onFocusIn);
    document.removeEventListener('focusout', this.onFocusOut);
    document.removeEventListener('pointerdown', this.onPointerDownDoc);
    document.removeEventListener('scroll', this.onScrollDoc, true);
    window.removeEventListener('keydown', this.onKeyDown);
    this.tooltipEl.remove();
    this.modalBackdrop.remove();
  }
}
