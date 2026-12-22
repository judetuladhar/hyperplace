export interface ControlsManualModalOptions {
  onResetOnboarding?: () => void;
}

export class ControlsManualModal {
  private readonly container: HTMLElement;
  private readonly onResetOnboarding?: () => void;
  private isModalOpen = false;

  constructor(parent: HTMLElement, options: ControlsManualModalOptions = {}) {
    this.onResetOnboarding = options.onResetOnboarding;
    this.container = document.createElement('div');
    this.container.className = 'manual-modal-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'Controls Manual');
    parent.appendChild(this.container);

    this.render();
    this.bindEvents();
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="manual-modal-card">
        <div class="manual-modal-header">
          <div class="manual-modal-title">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
            </svg>
            <span>Hyperplace Controls Manual</span>
          </div>
          <button id="btn-close-manual-modal" class="modal-close-btn" type="button" title="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="manual-modal-body">
          <div class="manual-grid">
            <section class="manual-section">
              <h3 class="manual-section-title">Camera and 3D Flight</h3>
              <ul class="manual-list">
                <li><span>Orbit Camera</span><kbd>Left Drag</kbd></li>
                <li><span>Pan Camera</span><kbd>Right Drag / Shift+Drag</kbd></li>
                <li><span>Zoom</span><kbd>Mouse Wheel</kbd></li>
                <li><span>Fly Forward / Back</span><kbd>W / S</kbd></li>
                <li><span>Strafe Left / Right</span><kbd>A / D</kbd></li>
                <li><span>Elevate / Descend</span><kbd>E or Space / Q</kbd></li>
                <li><span>Flight Boost</span><kbd>Hold Shift</kbd></li>
                <li><span>Focus Selected</span><kbd>F</kbd></li>
              </ul>
            </section>

            <section class="manual-section">
              <h3 class="manual-section-title">Transform Gizmos</h3>
              <ul class="manual-list">
                <li><span>Translate Tool</span><kbd>T</kbd></li>
                <li><span>Rotate Tool</span><kbd>R</kbd></li>
                <li><span>Scale Tool</span><kbd>G</kbd></li>
                <li><span>Cycle Hinge / Axis</span><kbd>H</kbd></li>
                <li><span>Toggle Grid Snapping</span><kbd>X</kbd></li>
                <li><span>Toggle Vertex Edit</span><kbd>V</kbd></li>
              </ul>
            </section>

            <section class="manual-section">
              <h3 class="manual-section-title">Selection, Groups and History</h3>
              <ul class="manual-list">
                <li><span>Select Entity</span><kbd>Click</kbd></li>
                <li><span>Multi-Select Toggle</span><kbd>Ctrl/Cmd + Click</kbd></li>
                <li><span>Range Select (Tree)</span><kbd>Shift + Click</kbd></li>
                <li><span>Group Selected</span><kbd>Ctrl/Cmd + G</kbd></li>
                <li><span>Ungroup</span><kbd>Ctrl/Cmd + Shift + G</kbd></li>
                <li><span>Copy / Paste</span><kbd>Ctrl/Cmd + C / V</kbd></li>
                <li><span>Undo / Redo</span><kbd>Ctrl/Cmd + Z / Y</kbd></li>
                <li><span>Delete Selected</span><kbd>Delete / Backspace</kbd></li>
              </ul>
            </section>

            <section class="manual-section">
              <h3 class="manual-section-title">Reflections and Presentation</h3>
              <ul class="manual-list">
                <li><span>Optical Mode</span><kbd>Aperture Stencil Mask</kbd></li>
                <li><span>Chambers Mode</span><kbd>Virtual Ray Trees</kbd></li>
                <li><span>Reflection Depth</span><kbd>1 to 99</kbd></li>
                <li><span>Toggle Controls Manual</span><kbd>M</kbd></li>
                <li><span>Presentation Mode</span><kbd>Z</kbd></li>
                <li><span>Exit Presentation / Deselect</span><kbd>Esc</kbd></li>
              </ul>
            </section>
          </div>
        </div>

        <div class="manual-modal-footer ${this.onResetOnboarding ? 'has-reset' : ''}">
          ${
            this.onResetOnboarding
              ? '<button id="btn-reset-onboarding" class="manual-reset-btn" type="button" title="Clear first-visit flag and reopen Welcome modal">Reset Onboarding</button>'
              : ''
          }
          <button id="btn-manual-done" class="manual-close-primary" type="button">Close</button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-close-manual-modal')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-manual-done')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-reset-onboarding')?.addEventListener('click', () => {
      this.close();
      this.onResetOnboarding?.();
    });

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.isModalOpen && e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    });
  }

  public open(): void {
    this.isModalOpen = true;
    this.container.classList.remove('hidden');
  }

  public close(): void {
    this.isModalOpen = false;
    this.container.classList.add('hidden');
  }

  public toggle(): void {
    if (this.isModalOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  public isOpen(): boolean {
    return this.isModalOpen;
  }
}

export class DihedralInfoModal {
  private readonly container: HTMLElement;
  private isModalOpen = false;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'manual-modal-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'Dihedral Angles and Reflection Groups');
    parent.appendChild(this.container);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (this.isModalOpen && e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    };

    this.render();
    this.bindEvents();
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="manual-modal-card dihedral-info-card">
        <div class="manual-modal-header">
          <div class="manual-modal-title">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
            <span>Dihedral Angles &amp; Reflection Groups</span>
          </div>
          <button id="btn-close-dihedral-info" class="modal-close-btn" type="button" title="Close" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="manual-modal-body dihedral-info-body">
          <section class="dihedral-info-section">
            <h3 class="manual-section-title">2D Dihedral Wedges (Roe Goodman's Analysis)</h3>
            <p class="dihedral-info-copy">
              Following Roe Goodman's analysis of dihedral reflection groups, two mirrors meeting at dihedral angle <code>&theta;</code> generate a finite, non-overlapping chamber tiling (<code>I<sub>2</sub>(m)</code>) with <code>2m</code> total chambers if and only if <code>&theta; = 180&deg; / m</code> for an integer <code>m &ge; 2</code>:
            </p>
            <ul class="manual-list dihedral-info-list">
              <li><span><code>m = 2</code> (4 chambers)</span><kbd>90&deg;</kbd></li>
              <li><span><code>m = 3</code> (6 chambers)</span><kbd>60&deg;</kbd></li>
              <li><span><code>m = 4</code> (8 chambers)</span><kbd>45&deg;</kbd></li>
              <li><span><code>m = 5</code> (10 chambers)</span><kbd>36&deg;</kbd></li>
              <li><span><code>m = 6</code> (12 chambers)</span><kbd>30&deg;</kbd></li>
            </ul>
          </section>

          <section class="dihedral-info-section">
            <h3 class="manual-section-title">3D Spherical Coxeter Cones</h3>
            <p class="dihedral-info-copy">
              In Roe Goodman's analysis of conical reflection groups, three mirrors meeting at an apex with pairwise angles <code>180&deg;/p</code>, <code>180&deg;/q</code>, <code>180&deg;/r</code> form a 3-sided conical chamber that tiles the sphere into finite chambers when <code>1/p + 1/q + 1/r &gt; 1</code>.
            </p>
            <ul class="manual-list dihedral-info-list">
              <li><span><code>(2, 3, 3)</code> Tetrahedral (24 chambers)</span><kbd>90&deg;, 60&deg;, 60&deg;</kbd></li>
              <li><span><code>(2, 3, 4)</code> Octahedral (48 chambers)</span><kbd>90&deg;, 60&deg;, 45&deg;</kbd></li>
              <li><span><code>(2, 3, 5)</code> Icosahedral (120 chambers)</span><kbd>90&deg;, 60&deg;, 36&deg;</kbd></li>
              <li><span><code>(2, 2, m)</code> Prismatic (4m chambers)</span><kbd>90&deg;, 90&deg;, 180&deg;/m</kbd></li>
            </ul>
            <p class="dihedral-info-note">
              Angles that are not integer submultiples of 180&deg; produce infinite or overlapping virtual chambers.
            </p>
          </section>
        </div>

        <div class="manual-modal-footer">
          <button id="btn-dihedral-info-done" class="manual-close-primary" type="button">Close</button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-close-dihedral-info')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-dihedral-info-done')?.addEventListener('click', () => this.close());

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });

    window.addEventListener('keydown', this.onKeyDown);
  }

  public open(): void {
    this.isModalOpen = true;
    this.container.classList.remove('hidden');
  }

  public close(): void {
    this.isModalOpen = false;
    this.container.classList.add('hidden');
  }

  public isOpen(): boolean {
    return this.isModalOpen;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.container.remove();
  }
}

export class AboutHyperplaceModal {
  private readonly container: HTMLElement;
  private isModalOpen = false;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'manual-modal-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'About Hyperplace');
    parent.appendChild(this.container);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (this.isModalOpen && e.key === 'Escape') {
        e.stopPropagation();
        this.close();
      }
    };

    this.render();
    this.bindEvents();
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="manual-modal-card about-hyperplace-card">
        <div class="manual-modal-header">
          <div class="manual-modal-title">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
              <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
              <line x1="12" y1="22.08" x2="12" y2="12"></line>
            </svg>
            <span>About Hyperplace</span>
          </div>
          <button id="btn-close-about-modal" class="modal-close-btn" type="button" title="Close" aria-label="Close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        <div class="manual-modal-body dihedral-info-body">
          <section class="dihedral-info-section">
            <h3 class="manual-section-title">Origin: University of Waterloo Fall 2026 DRP</h3>
            <p class="dihedral-info-copy">
              Hyperplace was created for the <strong>University of Waterloo Fall 2026 Pure Math Reading Group 1 of the Directed Reading Program (DRP)</strong> as an interactive 3D studio for exploring finite and infinite reflection systems.
            </p>
          </section>

          <section class="dihedral-info-section">
            <h3 class="manual-section-title">Mathematical Foundation</h3>
            <p class="dihedral-info-copy">
              The workspace is grounded in <strong>Roe Goodman's</strong> reflection group literature (<em>Alice Through Looking Glass After Looking Glass: The Mathematics of Mirrors and Kaleidoscopes</em>), connecting physical 2-mirror dihedral wedges (<code>I<sub>2</sub>(m)</code>) and 3-mirror spherical cones (<code>(2,3,3)</code>, <code>(2,3,4)</code>, <code>(2,3,5)</code>) to Coxeter chamber geometry.
            </p>
          </section>

          <section class="dihedral-info-section">
            <h3 class="manual-section-title">Studio Capabilities</h3>
            <p class="dihedral-info-copy">
              Combine real-time stencil-masked optical reflections, virtual chamber trees, parametric wedge and cone templates, and custom mirror assemblies to visualize how dihedral angles govern reflection tilings in 3D space.
            </p>
          </section>
        </div>

        <div class="manual-modal-footer">
          <button id="btn-about-done" class="manual-close-primary" type="button">Close</button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-close-about-modal')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-about-done')?.addEventListener('click', () => this.close());

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.close();
      }
    });

    window.addEventListener('keydown', this.onKeyDown);
  }

  public open(): void {
    this.isModalOpen = true;
    this.container.classList.remove('hidden');
  }

  public close(): void {
    this.isModalOpen = false;
    this.container.classList.add('hidden');
  }

  public isOpen(): boolean {
    return this.isModalOpen;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    this.container.remove();
  }
}
