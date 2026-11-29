import { AccessibilityExtensionAbility } from '@kit.AccessibilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import events from '@ohos.commonEventManager';
import { BROWSER_PEER, startAutoBrowser, stopAutoBrowser } from '../platform/AutoBrowserCheck';
import { initializeOwner, ownerProtectionChanged } from '../platform/OwnerModel';
import { autoBrowserEnabled, autoBrowserGeneration, OWNER_BUNDLE, OWNER_CHOICE_CHANGED, reloadBrowserChoice,
  setSystemBrowserConnected } from '../platform/ProtectionState';

// The OS controls service connection. The owner choice controls whether the connected service listens.
export default class CalmGuardBrowserService extends AccessibilityExtensionAbility {
  private connected = false;
  private connection = 0;
  private choiceSubscription?: events.CommonEventSubscriber;

  onConnect(): void {
    if (this.connected) return;
    initializeOwner(this.context);
    this.connected = true;
    setSystemBrowserConnected(true);
    this.observeOwnerChoice(++this.connection);
    hilog.info(0, 'CalmGuardService', 'Settings connected browser protection.');
  }

  onDisconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.connection++;
    const subscription = this.choiceSubscription;
    this.choiceSubscription = undefined;
    if (subscription) this.release(subscription);
    setSystemBrowserConnected(false);
    stopAutoBrowser();
    ownerProtectionChanged('scam', true);
    hilog.info(0, 'CalmGuardService', 'Settings disconnected browser protection.');
  }

  private release(sub: events.CommonEventSubscriber): void {
    try { events.unsubscribe(sub, () => {}); } catch { /* Observer already disconnected. */ }
  }

  private async observeOwnerChoice(connection: number): Promise<void> {
    try {
      const filter: events.CommonEventSubscribeInfo = { events: [OWNER_CHOICE_CHANGED], publisherBundleName: OWNER_BUNDLE };
      const sub = await events.createSubscriber(filter);
      if (this.connection !== connection) { this.release(sub); return; }
      this.choiceSubscription = sub;
      events.subscribe(sub, (error: BusinessError, data: events.CommonEventData) => {
        if (this.connection !== connection) return;
        if (error && error.code) { this.observerFailed(); return; }
        if (data?.event === OWNER_CHOICE_CHANGED) this.refreshChoice();
      });
      this.refreshChoice(true);
    } catch {
      if (this.connection === connection) this.observerFailed();
    }
  }

  private observerFailed(): void {
    setSystemBrowserConnected(false);
    stopAutoBrowser();
    ownerProtectionChanged('scam', true);
    hilog.warn(0, 'CalmGuardService', 'Could not observe the owner scam choice.');
  }

  private refreshChoice(initial: boolean = false): boolean {
    if (!this.connected) return false;
    const changed = reloadBrowserChoice(this.context);
    if (initial || changed) {
      // A new durable revision also invalidates work if a rapid off/on arrived as one notification.
      stopAutoBrowser();
      ownerProtectionChanged('scam', true);
      if (autoBrowserEnabled()) {
        this.startScopedBrowser();
      } else {
        hilog.info(0, 'CalmGuardService', 'Owner scam choice is off. Automatic checks stopped.');
      }
    }
    return !changed && autoBrowserEnabled();
  }

  private async startScopedBrowser(): Promise<void> {
    const consent = autoBrowserGeneration();
    try {
      await this.context.setTargetBundleName([BROWSER_PEER]);
    } catch {
      if (autoBrowserGeneration() === consent) {
        hilog.warn(0, 'CalmGuardService', 'Could not scope accessibility to the practice browser.');
      }
      return;
    }
    if (autoBrowserEnabled() && autoBrowserGeneration() === consent) {
      startAutoBrowser(this.context, () => this.isPracticeBrowserInFront(), () => this.refreshChoice());
    }
  }

  private async isPracticeBrowserInFront(): Promise<boolean> {
    try {
      const root = await this.context.getRootInActiveWindow();
      return root.bundleName === BROWSER_PEER && this.refreshChoice();
    } catch {
      return false;
    }
  }
}
