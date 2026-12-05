import { WorkspaceState, ScenePresetId } from '../core/state/WorkspaceState';
import { InteractionManager } from '../rendering/InteractionManager';
import { HierarchyPanel } from './HierarchyPanel';
import { TopToolbar, EnvironmentTheme, GridSettings } from './TopToolbar';
import { InspectorPanel } from './InspectorPanel';
import { ControlsManualModal, AboutHyperplaceModal } from './ControlsManualModal';
import { TooltipManager } from './TooltipManager';
import { WelcomeModal } from './WelcomeModal';
import { WalkthroughManager } from './WalkthroughManager';
import { MirrorDisplayMode } from '../rendering/MirrorView';

export type { EnvironmentTheme, GridSettings };

export interface UIManagerOptions {
  onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  onDepthChange?: (depth: number) => void;
  initialDepth?: number;
  onTogglePresentationMode?: () => void;
  onGridSettingsChange?: (settings: GridSettings) => void;
  initialGridSettings?: GridSettings;
  onLoadPreset?: (preset: ScenePresetId) => void;
}

export class UIManager {
  public readonly hierarchyPanel: HierarchyPanel;
  public readonly topToolbar: TopToolbar;
  public readonly inspectorPanel: InspectorPanel;
  public readonly controlsManualModal: ControlsManualModal;
  public readonly aboutModal: AboutHyperplaceModal;
  public readonly tooltipManager: TooltipManager;
  public readonly welcomeModal: WelcomeModal;
  public readonly walkthroughManager: WalkthroughManager;

  private readonly rootWrapper: HTMLElement;

  constructor(
    parentElement: HTMLElement,
    workspaceState: WorkspaceState,
    interactionManager: InteractionManager,
    options: UIManagerOptions = {}
  ) {
    this.rootWrapper = document.createElement('div');
    this.rootWrapper.className = 'studio-ui-root';
    parentElement.appendChild(this.rootWrapper);

    this.controlsManualModal = new ControlsManualModal(document.body, {
      onResetOnboarding: () => {
        WelcomeModal.resetVisited();
        this.welcomeModal.open();
      }
    });
    this.aboutModal = new AboutHyperplaceModal(document.body);
    this.tooltipManager = new TooltipManager(document.body);

    this.topToolbar = new TopToolbar(this.rootWrapper, interactionManager, {
      onEnvironmentChange: options.onEnvironmentChange,
      onMirrorModeChange: (mode) => {
        if (options.onMirrorModeChange) {
          options.onMirrorModeChange(mode);
        }
      },
      onDepthChange: options.onDepthChange,
      initialDepth: options.initialDepth,
      onTogglePresentationMode: options.onTogglePresentationMode,
      onOpenManual: () => this.controlsManualModal.open(),
      onGridSettingsChange: options.onGridSettingsChange,
      initialGridSettings: options.initialGridSettings,
      onLoadPreset: options.onLoadPreset,
      onStartTour: () => this.walkthroughManager.start(),
      onOpenAbout: () => this.aboutModal.open()
    });

    const bodyLayout = document.createElement('div');
    bodyLayout.className = 'studio-body-layout';
    this.rootWrapper.appendChild(bodyLayout);

    this.hierarchyPanel = new HierarchyPanel(bodyLayout, workspaceState);
    this.inspectorPanel = new InspectorPanel(bodyLayout, workspaceState, interactionManager);

    this.walkthroughManager = new WalkthroughManager(document.body, {
      workspaceState,
      ensureHierarchyExpanded: () => this.hierarchyPanel.setCollapsed(false)
    });

    this.welcomeModal = new WelcomeModal(document.body, {
      onStartTour: () => this.walkthroughManager.start()
    });

    this.scheduleFirstVisitWelcome();

    const hudPanel = document.querySelector<HTMLElement>('.hud-panel');
    const toggleHudBtn = document.querySelector<HTMLButtonElement>('#btn-toggle-hud');
    const openManualHudBtn = document.querySelector<HTMLButtonElement>('#btn-open-manual-hud');

    if (hudPanel && toggleHudBtn) {
      toggleHudBtn.addEventListener('click', () => {
        const collapsed = hudPanel.classList.toggle('collapsed');
        toggleHudBtn.setAttribute('aria-expanded', String(!collapsed));
      });
    }

    if (openManualHudBtn) {
      openManualHudBtn.addEventListener('click', () => {
        this.controlsManualModal.open();
      });
    }
  }

  private scheduleFirstVisitWelcome(): void {
    const triggerIfFirstVisit = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!WelcomeModal.hasVisited() && !this.welcomeModal.isOpen()) {
            this.welcomeModal.open();
          }
        });
      });
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', triggerIfFirstVisit, { once: true });
    } else {
      triggerIfFirstVisit();
    }
  }
}
