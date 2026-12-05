import { WorkspaceState } from '../core/state/WorkspaceState';
import { InteractionManager } from '../rendering/InteractionManager';
import { HierarchyPanel } from './HierarchyPanel';
import { TopToolbar, EnvironmentTheme, GridSettings } from './TopToolbar';
import { InspectorPanel } from './InspectorPanel';
import { ControlsManualModal } from './ControlsManualModal';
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
}

export class UIManager {
  public readonly hierarchyPanel: HierarchyPanel;
  public readonly topToolbar: TopToolbar;
  public readonly inspectorPanel: InspectorPanel;
  public readonly controlsManualModal: ControlsManualModal;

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

    this.controlsManualModal = new ControlsManualModal(document.body);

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
      initialGridSettings: options.initialGridSettings
    });

    const bodyLayout = document.createElement('div');
    bodyLayout.className = 'studio-body-layout';
    this.rootWrapper.appendChild(bodyLayout);

    this.hierarchyPanel = new HierarchyPanel(bodyLayout, workspaceState);
    this.inspectorPanel = new InspectorPanel(bodyLayout, workspaceState, interactionManager);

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
}
