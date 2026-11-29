import { abilityAccessCtrl, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { warningHost } from '../warning/WarningHost';
import { clearSharedText, offerSharedText } from '../platform/ManualTextCheck';
import { enabled, loadProtections } from '../platform/ProtectionState';
import { navigationSignals } from '../platform/NavigationSignals';
import { endCallCheck } from '../platform/CallChecks';
import { loadOwnerModel } from '../platform/OwnerModel';

export default class EntryAbility extends UIAbility {
  private readonly access = abilityAccessCtrl.createAtManager();
  private windowStage?: window.WindowStage;
  private startPage: string = 'pages/FeatureChecks';
  private grantChange = (): void => {
    warningHost.checkGrant();
  };

  onCreate(want: Want): void {
    loadProtections(this.context);
    loadOwnerModel(this.context);
    warningHost.setEnabled(enabled('wifi'), false);
    this.startPage = offerSharedText(want) ? 'pages/CheckText' : 'pages/FeatureChecks';
  }

  onNewWant(want: Want): void {
    if (offerSharedText(want)) {
      this.startPage = 'pages/CheckText';
      this.windowStage?.loadContent(this.startPage);
    }
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    this.windowStage = windowStage;
    try {
      this.access.on('selfPermissionStateChange', ['ohos.permission.SYSTEM_FLOAT_WINDOW'], this.grantChange);
    } catch {
      hilog.warn(0x0000, 'CalmGuard', 'Permission change observer unavailable.');
    }
    windowStage.loadContent(this.startPage, error => {
      if (error.code) {
        hilog.error(0x0000, 'CalmGuard', 'Could not open CalmGuard: %{public}d', error.code);
      }
    });
  }

  onForeground(): void {
    warningHost.setForeground(true);
    warningHost.checkGrant();
  }

  onBackground(): void {
    navigationSignals.reset();
    clearSharedText();
    warningHost.setForeground(false);
  }

  onWindowStageDestroy(): void {
    this.windowStage = undefined;
    endCallCheck();
    clearSharedText();
    warningHost.shutdown();
    try {
      this.access.off('selfPermissionStateChange', ['ohos.permission.SYSTEM_FLOAT_WINDOW'], this.grantChange);
    } catch {
      hilog.warn(0x0000, 'CalmGuard', 'Permission observer was already unavailable.');
    }
  }
}
