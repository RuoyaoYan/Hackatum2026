import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { initializeOwner } from '../platform/OwnerModel';

export default class ProtectionSettingsAbility extends UIAbility {
  onCreate(): void {
    initializeOwner(this.context);
  }

  onWindowStageCreate(stage: window.WindowStage): void {
    stage.loadContent('pages/ProtectionSettings', (error) => {
      if (error.code) hilog.error(0, 'CalmGuard', 'Could not open protection settings: %{public}d', error.code);
    });
  }
}
