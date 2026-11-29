import { UIAbility } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { browserAutoPublisher } from '../BrowserAutoPublisher';

export default class EntryAbility extends UIAbility {
  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Launch');
  }

  onForeground(): void {
    browserAutoPublisher.setForeground(true);
  }

  onBackground(): void {
    browserAutoPublisher.setForeground(false);
  }

  onWindowStageDestroy(): void {
    browserAutoPublisher.setForeground(false);
  }
}
