import { WorkspaceState } from '../core/state/WorkspaceState';
import { InteractionManager } from '../rendering/InteractionManager';
import { HierarchyPanel } from './HierarchyPanel';
import { TopToolbar, EnvironmentTheme } from './TopToolbar';
import { InspectorPanel } from './InspectorPanel';
import { MirrorDisplayMode } from '../rendering/MirrorView';

export type { EnvironmentTheme };

export interface UIManagerOptions {
  onEnvironmentChange?: (theme: EnvironmentTheme) => void;
  onMirrorModeChange?: (mode: MirrorDisplayMode) => void;
  onDepthChange?: (depth: number) => void;
  initialDepth?: number;
}

export class UIManager {
  public readonly hierarchyPanel: HierarchyPanel;
  public readonly topToolbar: TopToolbar;
  public readonly inspectorPanel: InspectorPanel;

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

    this.topToolbar = new TopToolbar(this.rootWrapper, interactionManager, {
      onEnvironmentChange: options.onEnvironmentChange,
      onMirrorModeChange: (mode) => {
        if (options.onMirrorModeChange) {
          options.onMirrorModeChange(mode);
        }
      },
      onDepthChange: options.onDepthChange,
      initialDepth: options.initialDepth
    });

    const bodyLayout = document.createElement('div');
    bodyLayout.className = 'studio-body-layout';
    this.rootWrapper.appendChild(bodyLayout);

    this.hierarchyPanel = new HierarchyPanel(bodyLayout, workspaceState);
    this.inspectorPanel = new InspectorPanel(bodyLayout, workspaceState, interactionManager);
  }
}
