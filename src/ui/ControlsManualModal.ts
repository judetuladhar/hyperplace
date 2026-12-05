export class ControlsManualModal {
  private readonly container: HTMLElement;
  private isModalOpen = false;

  constructor(parent: HTMLElement) {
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
                <li><span>Reflection Depth</span><kbd>1 to 99 (Cap 500)</kbd></li>
                <li><span>Presentation Mode</span><kbd>Z</kbd></li>
                <li><span>Exit Presentation / Deselect</span><kbd>Esc</kbd></li>
              </ul>
            </section>
          </div>
        </div>

        <div class="manual-modal-footer">
          <button id="btn-manual-done" class="manual-close-primary" type="button">Close</button>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.container.querySelector('#btn-close-manual-modal')?.addEventListener('click', () => this.close());
    this.container.querySelector('#btn-manual-done')?.addEventListener('click', () => this.close());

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
