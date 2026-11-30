import { InteractionManager } from '../rendering/InteractionManager';
import { MirrorDisplayMode } from '../rendering/MirrorView';
import { MIN_REFLECTION_DEPTH, MAX_REFLECTION_DEPTH } from '../rendering/ChamberManager';

export type EnvironmentTheme = 'dark' | 'slate' | 'bright';

export interface TopToolbarOptions {
  onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  onDepthChange?: (depth: number) => void;
  initialDepth?: number;
}

export class TopToolbar {
  private readonly container: HTMLElement;
  private readonly interactionManager: InteractionManager;
  private readonly onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  private readonly onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  private readonly onDepthChange?: (depth: number) => void;

  private translateBtn!: HTMLButtonElement;
  private rotateBtn!: HTMLButtonElement;
  private scaleBtn!: HTMLButtonElement;
  private themeBtn!: HTMLButtonElement;

  private modeOpticalBtn!: HTMLButtonElement;
  private modeChambersBtn!: HTMLButtonElement;
  private modeOffBtn!: HTMLButtonElement;

  private readonly depthButtons: Map<number, HTMLButtonElement> = new Map();

  private currentTheme: EnvironmentTheme = 'dark';
  private currentMirrorMode: MirrorDisplayMode = 'optical';
  private currentDepth = 2;

  constructor(
    parent: HTMLElement,
    interactionManager: InteractionManager,
    options: TopToolbarOptions = {}
  ) {
    this.interactionManager = interactionManager;
    this.onEnvironmentChange = options.onEnvironmentChange;
    this.onMirrorModeChange = options.onMirrorModeChange;
    this.onDepthChange = options.onDepthChange;
    this.currentDepth = options.initialDepth ?? 2;

    this.container = document.createElement('header');
    this.container.className = 'top-header-toolbar';
    this.container.setAttribute('role', 'toolbar');
    this.container.setAttribute('aria-label', 'Transform tools, mirror reflection modes, and atmosphere');
    parent.appendChild(this.container);

    this.render();
    this.bindEvents();
    this.setDepth(this.currentDepth);
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="header-left">
        <span class="app-brand-title">Hyperplace</span>
        <span class="version-tag">3D Studio</span>
      </div>

      <div class="header-center">
        <div class="tool-segmented-group" role="group" aria-label="Transform mode">
          <button id="btn-mode-translate" class="tool-segment-btn active" title="Translate Tool (Hotkey: T)">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="5 9 2 12 5 15"></polyline>
              <polyline points="9 5 12 2 15 5"></polyline>
              <polyline points="15 19 12 22 9 19"></polyline>
              <polyline points="19 9 22 12 19 15"></polyline>
              <line x1="2" y1="12" x2="22" y2="12"></line>
              <line x1="12" y1="2" x2="12" y2="22"></line>
            </svg>
            <span>Translate (T)</span>
          </button>

          <button id="btn-mode-rotate" class="tool-segment-btn" title="Rotate Tool (Hotkey: R)">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.5 2v6h-6"></path>
              <path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
            </svg>
            <span>Rotate (R)</span>
          </button>

          <button id="btn-mode-scale" class="tool-segment-btn" title="Unilateral Scale Tool (Hotkey: G)">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="15 3 21 3 21 9"></polyline>
              <polyline points="9 21 3 21 3 15"></polyline>
              <line x1="21" y1="3" x2="14" y2="10"></line>
              <line x1="3" y1="21" x2="10" y2="14"></line>
            </svg>
            <span>Scale (G)</span>
          </button>
        </div>

        <div class="header-vdivider"></div>

        <div class="tool-segmented-group" role="group" aria-label="Mirror reflection display mode">
          <button id="btn-mirror-optical" class="tool-segment-btn active" title="Clipped Optical View: Reflections masked to physical mirror boundary">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            <span>Optical</span>
          </button>

          <button id="btn-mirror-chambers" class="tool-segment-btn" title="Chambers Mode: Virtual chamber propagation with optical ray lines">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"></rect>
              <rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2" opacity="0.65"></rect>
            </svg>
            <span>Chambers</span>
          </button>

          <button id="btn-mirror-off" class="tool-segment-btn" title="Disabled: Plain geometric planes without reflections">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
            <span>Off</span>
          </button>
        </div>

        <div class="header-vdivider"></div>

        <div class="tool-segmented-group depth-group" role="group" aria-label="Reflection recursion depth">
          <span class="segment-label">Depth</span>
          <button id="btn-depth-1" class="tool-segment-btn" title="Reflection depth: 1 pass">1</button>
          <button id="btn-depth-2" class="tool-segment-btn active" title="Reflection depth: 2 passes (supports corner mirror chambers)">2</button>
          <button id="btn-depth-3" class="tool-segment-btn" title="Reflection depth: 3 passes (multi-chamber recursion)">3</button>
          <button id="btn-depth-4" class="tool-segment-btn" title="Reflection depth: 4 passes (high-order recursive chambers)">4</button>
          <button id="btn-depth-5" class="tool-segment-btn" title="Reflection depth: 5 passes (deep cavity propagation)">5</button>
          <button id="btn-depth-6" class="tool-segment-btn" title="Reflection depth: 6 passes (maximum depth, auto-pruned for performance)">6</button>
        </div>
      </div>

      <div class="header-right">
        <button id="btn-theme-cycle" class="theme-cycle-btn" title="Switch atmosphere theme">
          <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
          </svg>
          <span id="theme-display-label">Dark</span>
        </button>
      </div>
    `;

    this.translateBtn = this.container.querySelector('#btn-mode-translate') as HTMLButtonElement;
    this.rotateBtn = this.container.querySelector('#btn-mode-rotate') as HTMLButtonElement;
    this.scaleBtn = this.container.querySelector('#btn-mode-scale') as HTMLButtonElement;
    this.themeBtn = this.container.querySelector('#btn-theme-cycle') as HTMLButtonElement;

    this.modeOpticalBtn = this.container.querySelector('#btn-mirror-optical') as HTMLButtonElement;
    this.modeChambersBtn = this.container.querySelector('#btn-mirror-chambers') as HTMLButtonElement;
    this.modeOffBtn = this.container.querySelector('#btn-mirror-off') as HTMLButtonElement;

    this.depthButtons.clear();
    for (let d = MIN_REFLECTION_DEPTH; d <= MAX_REFLECTION_DEPTH; d++) {
      const btn = this.container.querySelector(`#btn-depth-${d}`) as HTMLButtonElement | null;
      if (btn) {
        this.depthButtons.set(d, btn);
      }
    }
  }

  private bindEvents(): void {
    this.translateBtn.addEventListener('click', () => {
      this.interactionManager.setTransformMode('translate');
    });

    this.rotateBtn.addEventListener('click', () => {
      this.interactionManager.setTransformMode('rotate');
    });

    this.scaleBtn.addEventListener('click', () => {
      this.interactionManager.setTransformMode('scale');
    });

    this.interactionManager.onModeChange((mode) => {
      this.translateBtn.classList.toggle('active', mode === 'translate');
      this.rotateBtn.classList.toggle('active', mode === 'rotate');
      this.scaleBtn.classList.toggle('active', mode === 'scale');
    });

    this.modeOpticalBtn.addEventListener('click', () => this.setMirrorMode('optical'));
    this.modeChambersBtn.addEventListener('click', () => this.setMirrorMode('chambers'));
    this.modeOffBtn.addEventListener('click', () => this.setMirrorMode('disabled'));

    for (const [depth, btn] of this.depthButtons.entries()) {
      btn.addEventListener('click', () => this.setDepth(depth));
    }

    this.themeBtn.addEventListener('click', () => {
      if (this.currentTheme === 'dark') {
        this.currentTheme = 'slate';
      } else if (this.currentTheme === 'slate') {
        this.currentTheme = 'bright';
      } else {
        this.currentTheme = 'dark';
      }

      const label = this.container.querySelector('#theme-display-label');
      if (label) {
        label.textContent = this.currentTheme.charAt(0).toUpperCase() + this.currentTheme.slice(1);
      }

      if (this.onEnvironmentChange) {
        this.onEnvironmentChange(this.currentTheme);
      }
    });
  }

  public setMirrorMode(mode: MirrorDisplayMode): void {
    this.currentMirrorMode = mode;
    this.modeOpticalBtn.classList.toggle('active', mode === 'optical');
    this.modeChambersBtn.classList.toggle('active', mode === 'chambers');
    this.modeOffBtn.classList.toggle('active', mode === 'disabled');

    if (mode === 'optical') {
      this.showOpticalNotice();
    }

    if (this.onMirrorModeChange) {
      this.onMirrorModeChange(mode);
    }
  }

  public setDepth(depth: number): void {
    const clamped = Math.max(MIN_REFLECTION_DEPTH, Math.min(MAX_REFLECTION_DEPTH, Math.round(depth)));
    this.currentDepth = clamped;
    for (const [btnDepth, btn] of this.depthButtons.entries()) {
      btn.classList.toggle('active', btnDepth === clamped);
    }

    if (this.onDepthChange) {
      this.onDepthChange(clamped);
    }
  }

  public getDepth(): number {
    return this.currentDepth;
  }

  private showOpticalNotice(): void {
    const STORAGE_KEY = 'hyperplace_optical_mode_notice_seen';
    if (sessionStorage.getItem(STORAGE_KEY)) return;
    sessionStorage.setItem(STORAGE_KEY, '1');

    const toast = document.createElement('aside');
    toast.className = 'optical-notice-toast';
    toast.setAttribute('role', 'alert');
    toast.setAttribute('aria-live', 'polite');
    toast.innerHTML = `
      <div class="toast-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      </div>
      <div class="toast-content">
        <div class="toast-title">Optical Stencil View Active</div>
        <div class="toast-msg">Real-time optical stencil rendering can introduce GPU overhead on complex scenes. For coordinate analysis and peak performance, Chambers Mode is recommended.</div>
      </div>
      <button class="toast-close-btn" title="Dismiss notice">&times;</button>
    `;
    document.body.appendChild(toast);

    const closeBtn = toast.querySelector('.toast-close-btn');
    closeBtn?.addEventListener('click', () => {
      toast.classList.add('fade-out');
      setTimeout(() => toast.remove(), 200);
    });

    setTimeout(() => {
      if (toast.parentElement) {
        toast.classList.add('fade-out');
        setTimeout(() => toast.remove(), 200);
      }
    }, 6000);
  }

  public getMirrorMode(): MirrorDisplayMode {
    return this.currentMirrorMode;
  }
}
