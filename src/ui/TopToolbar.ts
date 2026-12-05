import { InteractionManager } from '../rendering/InteractionManager';
import { MirrorDisplayMode } from '../rendering/MirrorView';
import { MIN_REFLECTION_DEPTH, MAX_REFLECTION_DEPTH } from '../rendering/ChamberManager';
import { ScenePresetId } from '../core/state/WorkspaceState';

export type EnvironmentTheme = 'dark' | 'slate' | 'bright';

export interface GridSettings {
  size: number;
  showXZ: boolean;
  showXY: boolean;
  showYZ: boolean;
}

export interface TopToolbarOptions {
  onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  onDepthChange?: (depth: number) => void;
  initialDepth?: number;
  onTogglePresentationMode?: () => void;
  onOpenManual?: () => void;
  onGridSettingsChange?: (settings: GridSettings) => void;
  initialGridSettings?: GridSettings;
  onLoadPreset?: (preset: ScenePresetId) => void;
  onStartTour?: () => void;
  onOpenAbout?: () => void;
}

export class TopToolbar {
  private readonly container: HTMLElement;
  private readonly interactionManager: InteractionManager;
  private readonly onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  private readonly onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  private readonly onDepthChange?: (depth: number) => void;
  private readonly onTogglePresentationMode?: () => void;
  private readonly onOpenManual?: () => void;
  private readonly onGridSettingsChange?: (settings: GridSettings) => void;
  private readonly onLoadPreset?: (preset: ScenePresetId) => void;
  private readonly onStartTour?: () => void;
  private readonly onOpenAbout?: () => void;

  private aboutBtn!: HTMLButtonElement;

  private translateBtn!: HTMLButtonElement;
  private rotateBtn!: HTMLButtonElement;
  private scaleBtn!: HTMLButtonElement;
  private themeBtn!: HTMLButtonElement;
  private presetsBtn!: HTMLButtonElement;
  private presetsPopover!: HTMLElement;
  private gridBtn!: HTMLButtonElement;
  private gridPopover!: HTMLElement;
  private presentationBtn!: HTMLButtonElement;
  private tourBtn!: HTMLButtonElement;
  private manualBtn!: HTMLButtonElement;

  private modeOpticalBtn!: HTMLButtonElement;
  private modeChambersBtn!: HTMLButtonElement;
  private modeOffBtn!: HTMLButtonElement;

  private depthDecBtn!: HTMLButtonElement;
  private depthIncBtn!: HTMLButtonElement;
  private depthInput!: HTMLInputElement;

  private currentTheme: EnvironmentTheme = 'slate';
  private currentMirrorMode: MirrorDisplayMode = 'optical';
  private currentDepth = 2;
  private gridSettings: GridSettings;

  constructor(
    parent: HTMLElement,
    interactionManager: InteractionManager,
    options: TopToolbarOptions = {}
  ) {
    this.interactionManager = interactionManager;
    this.onEnvironmentChange = options.onEnvironmentChange;
    this.onMirrorModeChange = options.onMirrorModeChange;
    this.onDepthChange = options.onDepthChange;
    this.onTogglePresentationMode = options.onTogglePresentationMode;
    this.onOpenManual = options.onOpenManual;
    this.onGridSettingsChange = options.onGridSettingsChange;
    this.onLoadPreset = options.onLoadPreset;
    this.onStartTour = options.onStartTour;
    this.onOpenAbout = options.onOpenAbout;
    this.currentDepth = options.initialDepth ?? 2;
    this.gridSettings = options.initialGridSettings
      ? { ...options.initialGridSettings }
      : { size: 32, showXZ: true, showXY: false, showYZ: false };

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
        <button id="btn-about-hyperplace" class="brand-logo-btn" type="button" data-tooltip-id="about-hyperplace">
          <span class="app-brand-title">Hyperplace</span>
          <span class="version-tag">3D Studio</span>
        </button>
      </div>

      <div class="header-center">
        <div class="tool-segmented-group" role="group" aria-label="Transform mode">
          <button id="btn-mode-translate" class="tool-segment-btn active" data-tooltip-id="tool-translate">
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

          <button id="btn-mode-rotate" class="tool-segment-btn" data-tooltip-id="tool-rotate">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21.5 2v6h-6"></path>
              <path d="M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"></path>
            </svg>
            <span>Rotate (R)</span>
          </button>

          <button id="btn-mode-scale" class="tool-segment-btn" data-tooltip-id="tool-scale">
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
          <button id="btn-mirror-optical" class="tool-segment-btn active" data-tooltip-id="mode-optical">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
              <circle cx="12" cy="12" r="3"></circle>
            </svg>
            <span>Optical</span>
          </button>

          <button id="btn-mirror-chambers" class="tool-segment-btn" data-tooltip-id="mode-chambers">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2" stroke-dasharray="3 3"></rect>
              <rect x="8" y="8" width="8" height="8" rx="1" stroke-dasharray="2 2" opacity="0.65"></rect>
            </svg>
            <span>Chambers</span>
          </button>

          <button id="btn-mirror-off" class="tool-segment-btn" data-tooltip-id="mode-off">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
            <span>Off</span>
          </button>
        </div>

        <div class="header-vdivider"></div>

        <div class="tool-segmented-group depth-group" role="group" aria-label="Reflection recursion depth" data-tooltip-id="reflection-depth">
          <span class="segment-label">Depth</span>
          <button id="btn-depth-dec" class="tool-segment-btn depth-step-btn" type="button" title="Decrease reflection depth">-</button>
          <input id="inp-depth" class="depth-num-input" type="number" min="${MIN_REFLECTION_DEPTH}" max="${MAX_REFLECTION_DEPTH}" value="${this.currentDepth}" aria-label="Reflection depth (${MIN_REFLECTION_DEPTH} to ${MAX_REFLECTION_DEPTH})" title="Reflection depth (${MIN_REFLECTION_DEPTH} to ${MAX_REFLECTION_DEPTH}, auto-capped at 500 virtual instances)" />
          <button id="btn-depth-inc" class="tool-segment-btn depth-step-btn" type="button" title="Increase reflection depth">+</button>
        </div>
      </div>

      <div class="header-right">
        <div class="grid-popover-wrapper">
          <button id="btn-presets-popover" class="theme-cycle-btn" type="button" data-tooltip-id="presets">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="12 2 2 7 12 12 22 7 12 2"></polygon>
              <polyline points="2 17 12 22 22 17"></polyline>
              <polyline points="2 12 12 17 22 12"></polyline>
            </svg>
            <span>Presets</span>
          </button>
          <div id="presets-popover" class="grid-popover presets-popover hidden" role="dialog" aria-label="Scene presets">
            <span class="property-label">Quick Scene Presets</span>
            <div class="presets-popover-list">
              <button type="button" class="preset-option-btn" data-scene-preset="wedge">
                <span class="preset-option-title">2-Mirror Wedge (60&deg;)</span>
                <span class="preset-option-meta">I2(3), 6 chambers</span>
              </button>
              <button type="button" class="preset-option-btn" data-scene-preset="octahedral">
                <span class="preset-option-title">(2,3,4) Octahedral Cone</span>
                <span class="preset-option-meta">90&deg;, 60&deg;, 45&deg;, 48 chambers</span>
              </button>
              <button type="button" class="preset-option-btn" data-scene-preset="icosahedral">
                <span class="preset-option-title">(2,3,5) Icosahedral Cone</span>
                <span class="preset-option-meta">90&deg;, 60&deg;, 36&deg;, 120 chambers</span>
              </button>
            </div>
          </div>
        </div>

        <div class="grid-popover-wrapper">
          <button id="btn-grid-popover" class="theme-cycle-btn" type="button" data-tooltip-id="grid">
            <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="18" height="18" rx="2"></rect>
              <line x1="3" y1="9" x2="21" y2="9"></line>
              <line x1="3" y1="15" x2="21" y2="15"></line>
              <line x1="9" y1="3" x2="9" y2="21"></line>
              <line x1="15" y1="3" x2="15" y2="21"></line>
            </svg>
            <span>Grid</span>
          </button>
          <div id="grid-settings-popover" class="grid-popover hidden" role="dialog" aria-label="Reference grid settings">
            <div class="grid-popover-section">
              <span class="property-label">Grid Size</span>
              <div class="grid-size-presets">
                ${[16, 32, 64, 128]
                  .map(
                    (sz) =>
                      `<button type="button" class="template-preset-btn ${this.gridSettings.size === sz ? 'active' : ''}" data-grid-size="${sz}">${sz}</button>`
                  )
                  .join('')}
              </div>
              <input id="inp-grid-size" class="grid-size-input" type="number" min="8" max="256" step="2" value="${this.gridSettings.size}" aria-label="Custom grid size" />
            </div>
            <div class="grid-popover-section">
              <span class="property-label">Reference Planes</span>
              <label class="grid-plane-toggle">
                <input id="chk-grid-xz" type="checkbox" ${this.gridSettings.showXZ ? 'checked' : ''} />
                <span>XZ Floor (y = 0)</span>
              </label>
              <label class="grid-plane-toggle">
                <input id="chk-grid-xy" type="checkbox" ${this.gridSettings.showXY ? 'checked' : ''} />
                <span>XY Back (z = 0)</span>
              </label>
              <label class="grid-plane-toggle">
                <input id="chk-grid-yz" type="checkbox" ${this.gridSettings.showYZ ? 'checked' : ''} />
                <span>YZ Side (x = 0)</span>
              </label>
            </div>
          </div>
        </div>

        <button id="btn-presentation-mode" class="theme-cycle-btn" type="button" data-tooltip-id="presentation">
          <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="15 3 21 3 21 9"></polyline>
            <polyline points="9 21 3 21 3 15"></polyline>
            <line x1="21" y1="3" x2="14" y2="10"></line>
            <line x1="3" y1="21" x2="10" y2="14"></line>
          </svg>
          <span>Presentation</span>
        </button>

        <button id="btn-start-tour" class="theme-cycle-btn" type="button" data-tooltip-id="tour">
          <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>
          </svg>
          <span>Tour</span>
        </button>

        <button id="btn-open-manual-toolbar" class="theme-cycle-btn" type="button" data-tooltip-id="manual">
          <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
            <line x1="12" y1="17" x2="12.01" y2="17"></line>
          </svg>
          <span>Manual</span>
        </button>

        <button id="btn-theme-cycle" class="theme-cycle-btn" data-tooltip-id="theme">
          <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="5"></circle>
            <line x1="12" y1="1" x2="12" y2="3"></line>
            <line x1="12" y1="21" x2="12" y2="23"></line>
            <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
            <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
            <line x1="1" y1="12" x2="3" y2="12"></line>
            <line x1="21" y1="12" x2="23" y2="12"></line>
          </svg>
          <span id="theme-display-label">Slate</span>
        </button>
      </div>
    `;

    this.aboutBtn = this.container.querySelector('#btn-about-hyperplace') as HTMLButtonElement;
    this.translateBtn = this.container.querySelector('#btn-mode-translate') as HTMLButtonElement;
    this.rotateBtn = this.container.querySelector('#btn-mode-rotate') as HTMLButtonElement;
    this.scaleBtn = this.container.querySelector('#btn-mode-scale') as HTMLButtonElement;
    this.themeBtn = this.container.querySelector('#btn-theme-cycle') as HTMLButtonElement;
    this.presetsBtn = this.container.querySelector('#btn-presets-popover') as HTMLButtonElement;
    this.presetsPopover = this.container.querySelector('#presets-popover') as HTMLElement;
    this.gridBtn = this.container.querySelector('#btn-grid-popover') as HTMLButtonElement;
    this.gridPopover = this.container.querySelector('#grid-settings-popover') as HTMLElement;
    this.presentationBtn = this.container.querySelector('#btn-presentation-mode') as HTMLButtonElement;
    this.tourBtn = this.container.querySelector('#btn-start-tour') as HTMLButtonElement;
    this.manualBtn = this.container.querySelector('#btn-open-manual-toolbar') as HTMLButtonElement;

    this.modeOpticalBtn = this.container.querySelector('#btn-mirror-optical') as HTMLButtonElement;
    this.modeChambersBtn = this.container.querySelector('#btn-mirror-chambers') as HTMLButtonElement;
    this.modeOffBtn = this.container.querySelector('#btn-mirror-off') as HTMLButtonElement;

    this.depthDecBtn = this.container.querySelector('#btn-depth-dec') as HTMLButtonElement;
    this.depthIncBtn = this.container.querySelector('#btn-depth-inc') as HTMLButtonElement;
    this.depthInput = this.container.querySelector('#inp-depth') as HTMLInputElement;
  }

  private bindEvents(): void {
    this.aboutBtn.addEventListener('click', () => {
      this.onOpenAbout?.();
    });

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

    this.depthDecBtn.addEventListener('click', () => this.setDepth(this.currentDepth - 1));
    this.depthIncBtn.addEventListener('click', () => this.setDepth(this.currentDepth + 1));

    this.depthInput.addEventListener('input', () => {
      if (this.depthInput.value.length > 2) {
        this.depthInput.value = this.depthInput.value.slice(0, 2);
      }
      const parsed = parseInt(this.depthInput.value, 10);
      if (Number.isFinite(parsed) && parsed >= MIN_REFLECTION_DEPTH && parsed <= MAX_REFLECTION_DEPTH) {
        this.currentDepth = parsed;
        if (this.onDepthChange) {
          this.onDepthChange(parsed);
        }
      }
    });

    this.depthInput.addEventListener('blur', () => {
      const parsed = parseInt(this.depthInput.value, 10);
      this.setDepth(Number.isFinite(parsed) ? parsed : this.currentDepth);
    });

    this.depthInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        this.depthInput.blur();
      }
    });

    this.presentationBtn.addEventListener('click', () => {
      this.onTogglePresentationMode?.();
    });

    this.tourBtn.addEventListener('click', () => {
      this.onStartTour?.();
    });

    this.manualBtn.addEventListener('click', () => {
      this.onOpenManual?.();
    });

    this.presetsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.gridPopover.classList.add('hidden');
      this.presetsPopover.classList.toggle('hidden');
    });

    this.presetsPopover.querySelectorAll<HTMLButtonElement>('[data-scene-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const preset = btn.getAttribute('data-scene-preset') as ScenePresetId | null;
        if (preset) {
          this.presetsPopover.classList.add('hidden');
          this.onLoadPreset?.(preset);
        }
      });
    });

    this.gridBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.presetsPopover.classList.add('hidden');
      this.gridPopover.classList.toggle('hidden');
    });

    document.addEventListener('click', (e) => {
      if (!this.gridPopover.classList.contains('hidden') && !this.gridPopover.contains(e.target as Node) && !this.gridBtn.contains(e.target as Node)) {
        this.gridPopover.classList.add('hidden');
      }
      if (!this.presetsPopover.classList.contains('hidden') && !this.presetsPopover.contains(e.target as Node) && !this.presetsBtn.contains(e.target as Node)) {
        this.presetsPopover.classList.add('hidden');
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.presetsPopover.classList.add('hidden');
        this.gridPopover.classList.add('hidden');
      }
    });

    const emitGridSettings = () => {
      this.onGridSettingsChange?.({ ...this.gridSettings });
    };

    const gridSizeInput = this.container.querySelector('#inp-grid-size') as HTMLInputElement;
    const gridPresetBtns = this.container.querySelectorAll<HTMLButtonElement>('[data-grid-size]');

    const applyGridSize = (sz: number) => {
      const clamped = Math.max(8, Math.min(256, Math.round(sz)));
      this.gridSettings.size = clamped;
      gridSizeInput.value = String(clamped);
      gridPresetBtns.forEach((b) => {
        const val = parseInt(b.getAttribute('data-grid-size') ?? '0', 10);
        b.classList.toggle('active', val === clamped);
      });
      emitGridSettings();
    };

    gridPresetBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = parseInt(btn.getAttribute('data-grid-size') ?? '32', 10);
        if (Number.isFinite(val)) applyGridSize(val);
      });
    });

    gridSizeInput.addEventListener('change', () => {
      const val = parseInt(gridSizeInput.value, 10);
      applyGridSize(Number.isFinite(val) ? val : this.gridSettings.size);
    });

    const chkXZ = this.container.querySelector('#chk-grid-xz') as HTMLInputElement;
    const chkXY = this.container.querySelector('#chk-grid-xy') as HTMLInputElement;
    const chkYZ = this.container.querySelector('#chk-grid-yz') as HTMLInputElement;

    chkXZ.addEventListener('change', () => {
      this.gridSettings.showXZ = chkXZ.checked;
      emitGridSettings();
    });
    chkXY.addEventListener('change', () => {
      this.gridSettings.showXY = chkXY.checked;
      emitGridSettings();
    });
    chkYZ.addEventListener('change', () => {
      this.gridSettings.showYZ = chkYZ.checked;
      emitGridSettings();
    });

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
    this.depthInput.value = String(clamped);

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
