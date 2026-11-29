import { AccessibilityExtensionAbility } from '@kit.AccessibilityKit';
import type { AccessibilityEventInfo } from '@kit.AccessibilityKit';
import type { DecisionV1 } from '../integrated/CalmGuardModel';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import { BackgroundWifi } from '../platform/BackgroundWifi';
import { startBackgroundCalls, stopBackgroundCalls } from '../platform/BackgroundCalls';
import { SystemScreenChecks, STOCK_BROWSER, SYSTEM_SETTINGS } from '../platform/SystemScreenChecks';
import { enabled, features, generation, reloadServiceChoices, serviceChoiceCurrent, setProtectionEnabled } from '../platform/ProtectionState';
import { openPhone, WLAN_GUIDE } from '../platform/NativeChoices';
import { warningHost } from '../warning/WarningHost';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import events from '@ohos.commonEventManager';
import { BROWSER_PEER, startAutoBrowser, stopAutoBrowser } from '../platform/AutoBrowserCheck';
import { initializeOwner, ownerProtectionChanged, refreshOwnerProfile } from '../platform/OwnerModel';
import { autoBrowserEnabled, autoBrowserGeneration, OWNER_BUNDLE, OWNER_CHOICE_CHANGED, reloadBrowserChoice,
  setSystemBrowserConnected } from '../platform/ProtectionState';

// The OS controls service connection. The owner choice controls whether the connected service listens.
export default class CalmGuardBrowserService extends AccessibilityExtensionAbility {
  private connected = false;
  private connection = 0;
  private wifi?: BackgroundWifi;
  private screens?: SystemScreenChecks;
  private scopeVersion: number = 0;
  private scopedTo: string = '';
  private settingsSubscription?: events.CommonEventSubscriber;
  private screenSubscription?: events.CommonEventSubscriber;
  private choiceSubscription?: events.CommonEventSubscriber;

  onConnect(): void {
    if (this.connected) return;
    initializeOwner(this.context);
    this.connected = true;
    this.screens = new SystemScreenChecks(this.context);
    this.wifi = new BackgroundWifi(this.context, () => this.connected && serviceChoiceCurrent(this.context, 'wifi') && this.awake(),
      async (): Promise<string> => {
        try {
          await this.context.startAbility({ bundleName: 'com.ohos.settings', abilityName: 'com.ohos.settings.MainAbility',
            action: 'ohos.want.action.viewData', uri: 'wifi_entry' });
          return 'Wi-Fi settings requested. ' + WLAN_GUIDE;
        } catch { return WLAN_GUIDE; }
      });
    setSystemBrowserConnected(true);
    const token = ++this.connection;
    void this.observePower(token);
    void this.observeSettings(token);
    void this.observeOwnerChoice(token);
    hilog.info(0, 'CalmGuardService', 'Settings connected background protections.');
  }

  onDisconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    this.connection++;
    this.scopeVersion++;
    this.scopedTo = '';
    this.screens?.cancel();
    this.screens = undefined;
    this.wifi?.stop();
    this.wifi = undefined;
    stopBackgroundCalls();
    for (const feature of ['outgoingCall', 'wifi', 'stuck', 'familyCallback']) warningHost.disableFeature(feature);
    if (this.settingsSubscription) this.release(this.settingsSubscription);
    this.settingsSubscription = undefined;
    if (this.screenSubscription) this.release(this.screenSubscription);
    this.screenSubscription = undefined;
    const subscription = this.choiceSubscription;
    this.choiceSubscription = undefined;
    if (subscription) this.release(subscription);
    setSystemBrowserConnected(false);
    stopAutoBrowser();
    ownerProtectionChanged('scam', true);
    hilog.info(0, 'CalmGuardService', 'Settings disconnected background protections.');
  }

  onAccessibilityEventInfo(event: AccessibilityEventInfo): void {
    if (this.connected) this.screens?.event(event);
  }

  private awake(): boolean {
    try { return power.isActive() && !screenLock.isLocked(); } catch { return false; }
  }

  private async observePower(token: number): Promise<void> {
    try {
      const wake = 'usual.event.SCREEN_UNLOCKED';
      const on = 'usual.event.SCREEN_ON';
      const sub = await events.createSubscriber({ events: [wake, on, 'usual.event.SCREEN_LOCKED', 'usual.event.SCREEN_OFF'] });
      if (token !== this.connection) { this.release(sub); return; }
      this.screenSubscription = sub;
      events.subscribe(sub, (error: BusinessError, data: events.CommonEventData) => {
        if (token !== this.connection) return;
        this.wifi?.stop();
        this.screens?.cancel();
        if ((!error || !error.code) && (data?.event === wake || data?.event === on)) {
          this.syncFeatures(false, true);
          this.refreshChoice();
          void this.updateScope();
        } else {
          warningHost.screenLost();
        }
      });
    } catch { /* Event-time eligibility still excludes a locked or sleeping screen. */ }
  }

  private syncFeatures(initial: boolean = false, wake: boolean = false): void {
    const changed = reloadServiceChoices(this.context);
    for (const feature of changed) {
      if (feature !== 'scam') ownerProtectionChanged(feature);
      if (!enabled(feature)) warningHost.disableFeature(feature);
    }
    if (initial || wake || changed.includes('wifi')) {
      this.wifi?.stop();
      if (enabled('wifi') && this.awake()) this.wifi?.start();
    }
    if (initial || changed.includes('outgoingCall') || changed.includes('familyCallback')) {
      stopBackgroundCalls();
      if (enabled('outgoingCall') || enabled('familyCallback')) {
        startBackgroundCalls(this.context, (f: string): boolean => this.connected && enabled(f), generation,
          (decision: DecisionV1, current: () => boolean, closed: () => void): Promise<void> => warningHost.presentBackgroundDecision(this.context, decision,
            (): boolean => current() && serviceChoiceCurrent(this.context, decision.feature),
            async (choice: string): Promise<string> => {
              if (choice === 'callBack' || choice === 'openCallControls') return openPhone(this.context, choice);
              return choice === 'keepCall' ? 'Kept the call.' : 'Warning dismissed.';
            }, closed));
      }
    }
    if (initial || changed.includes('stuck') || changed.includes('scam')) this.screens?.cancel();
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
        if (data?.event === OWNER_CHOICE_CHANGED) {
          refreshOwnerProfile(this.context);
          this.syncFeatures();
          this.refreshChoice();
          void this.updateScope();
        }
      });
      refreshOwnerProfile(this.context);
      this.syncFeatures(true);
      this.refreshChoice(true);
      void this.updateScope();
    } catch {
      if (this.connection === connection) this.observerFailed();
    }
  }

  private async observeSettings(token: number): Promise<void> {
    const settings = 'com.ohos.settings';
    const request = 'org.hackatum.calmguard.settings.request';
    try {
      const sub = await events.createSubscriber({ events: [request], publisherBundleName: settings });
      if (token !== this.connection) { this.release(sub); return; }
      this.settingsSubscription = sub;
      events.subscribe(sub, (error: BusinessError, data: events.CommonEventData) => {
        if (token !== this.connection || error?.code || data?.event !== request) return;
        const fields = data.parameters;
        if (!fields || typeof fields.request !== 'string' ||
            !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(fields.request)) return;
        try {
          this.syncFeatures();
          if (fields.feature !== undefined || fields.enabled !== undefined) {
            if (typeof fields.feature !== 'string' || !features.includes(fields.feature) ||
                typeof fields.enabled !== 'boolean') return;
            setProtectionEnabled(this.context, fields.feature, fields.enabled);
            this.syncFeatures();
          }
          this.refreshChoice();
          void this.updateScope();
          events.publish('org.hackatum.calmguard.settings.state', { bundleName: settings, parameters: {
            request: fields.request, outgoingCall: enabled('outgoingCall'), wifi: enabled('wifi'),
            stuck: enabled('stuck'), scam: enabled('scam'), familyCallback: enabled('familyCallback')
          } }, () => {});
        } catch { /* Settings displays an unconfirmed choice until the next successful read. */ }
      });
    } catch { hilog.warn(0, 'CalmGuardService', 'Could not subscribe to Senior Mode choices.'); }
  }

  private observerFailed(): void {
    setSystemBrowserConnected(false);
    this.onDisconnect();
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
        void this.updateScope(true);
      } else {
        hilog.info(0, 'CalmGuardService', 'Owner scam choice is off. Automatic checks stopped.');
      }
    }
    return !changed && autoBrowserEnabled();
  }

  private async updateScope(forceBrowser: boolean = false): Promise<void> {
    const bundles: string[] = [];
    if (autoBrowserEnabled()) bundles.push(BROWSER_PEER, STOCK_BROWSER);
    if (enabled('stuck')) {
      if (!bundles.includes(STOCK_BROWSER)) bundles.push(STOCK_BROWSER);
      bundles.push(SYSTEM_SETTINGS);
    }
    const scope = bundles.join(',');
    if (!this.connected || (!forceBrowser && scope === this.scopedTo)) return;
    const version = ++this.scopeVersion;
    this.scopedTo = scope;
    if (bundles.length === 0) return;
    try { await this.context.setTargetBundleName(bundles); }
    catch {
      if (version === this.scopeVersion) { this.scopedTo = ''; this.screens?.cancel(); stopAutoBrowser(); }
      return;
    }
    if (this.connected && version === this.scopeVersion && autoBrowserEnabled()) {
      void startAutoBrowser(this.context, () => this.isPracticeBrowserInFront(), () => this.refreshChoice());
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
