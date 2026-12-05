export const WELCOME_STORAGE_KEY = 'hyperplace.onboarding.seen.v1';

export interface WelcomeModalOptions {
  onStartTour: () => void;
  onSkip?: () => void;
}

export class WelcomeModal {
  private readonly container: HTMLElement;
  private readonly options: WelcomeModalOptions;
  private startTourBtn!: HTMLButtonElement;
  private skipBtn!: HTMLButtonElement;
  private isModalOpen = false;
  private readonly onKeyDown: (e: KeyboardEvent) => void;

  constructor(parent: HTMLElement, options: WelcomeModalOptions) {
    this.options = options;
    this.container = document.createElement('div');
    this.container.className = 'manual-modal-backdrop welcome-modal-backdrop hidden';
    this.container.setAttribute('role', 'dialog');
    this.container.setAttribute('aria-modal', 'true');
    this.container.setAttribute('aria-label', 'Welcome to Hyperplace');
    parent.appendChild(this.container);

    this.onKeyDown = (e: KeyboardEvent) => {
      if (!this.isModalOpen) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.dismiss();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (document.activeElement === this.skipBtn) {
          this.dismiss();
        } else {
          this.startTour();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (document.activeElement === this.startTourBtn) {
          this.skipBtn.focus();
        } else {
          this.startTourBtn.focus();
        }
      }
    };

    this.render();
    this.bindEvents();
  }

  public static hasVisited(): boolean {
    try {
      return window.localStorage.getItem(WELCOME_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  public static markVisited(): void {
    try {
      window.localStorage.setItem(WELCOME_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  public static resetVisited(): void {
    try {
      window.localStorage.removeItem(WELCOME_STORAGE_KEY);
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  private render(): void {
    this.container.innerHTML = `
      <div class="manual-modal-card welcome-modal-card">
        <div class="welcome-left">
          <div class="welcome-graphic" aria-hidden="true">
            <svg viewBox="0 0 220 170" fill="none" xmlns="http://www.w3.org/2000/svg">
              <polygon points="110,22 36,136 184,136" stroke="#334155" stroke-width="1.5" fill="rgba(15, 23, 42, 0.55)" />
              <line x1="110" y1="22" x2="110" y2="96" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 4" />
              <line x1="36" y1="136" x2="110" y2="96" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 4" />
              <line x1="184" y1="136" x2="110" y2="96" stroke="#475569" stroke-width="1.2" stroke-dasharray="4 4" />
              <polygon points="110,64 78,118 142,118" stroke="#38bdf8" stroke-width="1.6" fill="rgba(56, 189, 248, 0.1)" />
              <circle cx="110" cy="96" r="5" fill="#38bdf8" />
              <circle cx="72" cy="84" r="3.5" fill="#64748b" />
              <circle cx="148" cy="84" r="3.5" fill="#64748b" />
              <circle cx="110" cy="136" r="3.5" fill="#64748b" />
              <line x1="110" y1="96" x2="72" y2="84" stroke="#64748b" stroke-width="1" stroke-dasharray="2 3" />
              <line x1="110" y1="96" x2="148" y2="84" stroke="#64748b" stroke-width="1" stroke-dasharray="2 3" />
              <line x1="110" y1="96" x2="110" y2="136" stroke="#64748b" stroke-width="1" stroke-dasharray="2 3" />
            </svg>
          </div>
          <div class="welcome-left-copy">
            <div class="welcome-brand-row">
              <span class="app-brand-title">Hyperplace</span>
              <span class="version-tag">3D Studio</span>
            </div>
            <p class="welcome-overview-text">
              An interactive 3D mirror kaleidoscope and Coxeter reflection studio. Build planar wedges, spherical cones, and custom mirror assemblies with real-time stencil reflections and virtual chamber trees.
            </p>
          </div>
        </div>

        <div class="welcome-right">
          <div class="welcome-right-header">
            <h2 class="welcome-title">Welcome to Hyperplace</h2>
            <p class="welcome-subtitle">Choose how you would like to start in the 3D workspace.</p>
          </div>

          <div class="welcome-choices">
            <button id="btn-welcome-start-tour" class="welcome-choice-btn primary" type="button">
              <span class="welcome-choice-head">
                <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"></polygon>
                </svg>
                <span>New here? Start Tour</span>
              </span>
              <span class="welcome-choice-desc">Take a 7-step guided walkthrough of the tools, templates, and reflection math.</span>
            </button>

            <button id="btn-welcome-skip" class="welcome-choice-btn secondary" type="button">
              <span class="welcome-choice-head">
                <svg class="tool-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <polyline points="9 18 15 12 9 6"></polyline>
                </svg>
                <span>I've been here before</span>
              </span>
              <span class="welcome-choice-desc">Go straight to the 3D viewport. You can restart the tour anytime from the top bar.</span>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    this.startTourBtn = this.container.querySelector('#btn-welcome-start-tour') as HTMLButtonElement;
    this.skipBtn = this.container.querySelector('#btn-welcome-skip') as HTMLButtonElement;

    this.startTourBtn.addEventListener('click', () => {
      this.startTour();
    });

    this.skipBtn.addEventListener('click', () => {
      this.dismiss();
    });

    this.container.addEventListener('click', (e) => {
      if (e.target === this.container) {
        this.dismiss();
      }
    });

    window.addEventListener('keydown', this.onKeyDown, true);
  }

  private startTour(): void {
    WelcomeModal.markVisited();
    this.close();
    this.options.onStartTour();
  }

  private dismiss(): void {
    WelcomeModal.markVisited();
    this.close();
    this.options.onSkip?.();
  }

  public open(): void {
    this.isModalOpen = true;
    this.container.classList.remove('hidden');
    requestAnimationFrame(() => {
      if (this.isModalOpen) {
        this.startTourBtn.focus();
      }
    });
  }

  public close(): void {
    this.isModalOpen = false;
    this.container.classList.add('hidden');
  }

  public isOpen(): boolean {
    return this.isModalOpen;
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown, true);
    this.container.remove();
  }
}
