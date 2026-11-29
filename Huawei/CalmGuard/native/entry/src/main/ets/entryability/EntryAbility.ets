import { abilityAccessCtrl, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { warningHost } from '../warning/WarningHost';
import { clearSharedText, offerSharedText } from '../platform/ManualTextCheck';
import { enabled, loadProtections } from '../platform/ProtectionState';
import { navigationSignals } from '../platform/NavigationSignals';
import { endCallCheck } from '../platform/CallChecks';
import { loadOwnerModel } from '../platform/OwnerModel';
import { startAutoBrowser, stopAutoBrowser } from '../platform/AutoBrowserCheck';
import events from '@ohos.commonEventManager';

export default class EntryAbility extends UIAbility {
  private readonly access = abilityAccessCtrl.createAtManager();
  private windowStage?: window.WindowStage;
  private startPage: string = 'pages/FeatureChecks';
  private screenEvents?: events.CommonEventSubscriber;
  private alive: boolean = false;
  private grantChange = (): void => {
    warningHost.checkGrant();
  };

  onCreate(want: Want): void {
    loadProtections(this.context);
    loadOwnerModel(this.context);
    if (enabled('scam')) startAutoBrowser(this.context);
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
    this.alive = true;
    events.createSubscriber({ events: [events.Support.COMMON_EVENT_SCREEN_OFF, events.Support.COMMON_EVENT_SCREEN_LOCKED] })
      .then((subscriber: events.CommonEventSubscriber) => {
        if (!this.alive) return;
        this.screenEvents = subscriber;
        events.subscribe(subscriber, (error) => {
          if (error && error.code) return;
          warningHost.screenLost();
          endCallCheck();
          clearSharedText();
          navigationSignals.reset();
        });
      }).catch(() => { hilog.warn(0, 'CalmGuard', 'Screen state events unavailable.'); });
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
    this.alive = false;
    if (this.screenEvents) {
      events.unsubscribe(this.screenEvents, () => {});
      this.screenEvents = undefined;
    }
    stopAutoBrowser();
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
