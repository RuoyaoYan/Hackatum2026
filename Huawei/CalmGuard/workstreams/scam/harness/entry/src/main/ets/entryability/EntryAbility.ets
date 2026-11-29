import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { DETAIL_PARAM, HEADLINE_PARAM } from '../common/Events';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.takeResult(want);
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.takeResult(want);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', error => {
      if (error.code) {
        hilog.error(0x5c41, 'CalmGuardScam', 'Could not load page: %{public}d', error.code);
      }
    });
  }

  // The accessibility extension starts this ability with a short verdict and the coarse facts.
  private takeResult(want: Want): void {
    const params: Record<string, Object> | undefined = want.parameters;
    if (params === undefined) return;
    const headline: Object | undefined = params[HEADLINE_PARAM];
    const detail: Object | undefined = params[DETAIL_PARAM];
    if (typeof headline === 'string') AppStorage.setOrCreate<string>('scamHeadline', headline);
    if (typeof detail === 'string') AppStorage.setOrCreate<string>('scamDetail', detail);
  }
}
