import { abilityAccessCtrl, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { warningHost } from '../warning/WarningHost';
import { clearSharedText, deliverSharedText, offerSharedText } from '../platform/ManualTextCheck';
import { enabled } from '../platform/ProtectionState';
import { navigationSignals } from '../platform/NavigationSignals';
import { endCallCheck } from '../platform/CallChecks';
import { initializeOwner } from '../platform/OwnerModel';
import events from '@ohos.commonEventManager';

const SHARE_PAGE = 'pages/CheckText';

export default class EntryAbility extends UIAbility {
  private readonly access = abilityAccessCtrl.createAtManager();
  private windowStage?: window.WindowStage;
  private startPage: string = 'pages/FeatureChecks';
  private screenEvents?: events.CommonEventSubscriber;
  private alive: boolean = false;
  private foreground: boolean = false;
  private loadingSharePage: boolean = false;
  private grantChange = (): void => {
    warningHost.checkGrant();
  };

  onCreate(want: Want): void {
    initializeOwner(this.context);
    warningHost.setEnabled(enabled('wifi'), false);
    this.startPage = offerSharedText(want) ? SHARE_PAGE : 'pages/FeatureChecks';
  }

  onNewWant(want: Want): void {
    if (!offerSharedText(want)) return;
    this.startPage = SHARE_PAGE;
    if (this.foreground && deliverSharedText()) return;
    const stage = this.windowStage;
    if (!stage || this.loadingSharePage) return;
    try {
      const current = stage.getMainWindowSync().getUIContext().getRouter().getState();
      if (current.name === 'CheckText') return;
    } catch (error) {
      // A window without a ready page still needs to load the share route.
      hilog.warn(0, 'CalmGuard', 'Share page state unavailable.');
    }
    this.loadPage(stage, SHARE_PAGE);
  }

  private loadPage(stage: window.WindowStage, page: string): void {
    const openingShare = page === SHARE_PAGE;
    this.loadingSharePage = openingShare;
    stage.loadContent(page, error => {
      if (this.windowStage !== stage) return;
      if (openingShare) this.loadingSharePage = false;
      if (error.code) {
        if (openingShare) clearSharedText();
        hilog.error(0, 'CalmGuard', 'Could not open CalmGuard: %{public}d', error.code);
      }
    });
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
    this.loadPage(windowStage, this.startPage);
  }

  onForeground(): void {
    this.foreground = true;
    deliverSharedText();
    warningHost.setForeground(true);
    warningHost.checkGrant();
  }

  onBackground(): void {
    this.foreground = false;
    navigationSignals.reset();
    clearSharedText();
    warningHost.setForeground(false);
  }

  onWindowStageDestroy(): void {
    this.alive = false;
    this.foreground = false;
    this.loadingSharePage = false;
    if (this.screenEvents) {
      events.unsubscribe(this.screenEvents, () => {});
      this.screenEvents = undefined;
    }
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
