import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import { display, window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import { DecisionV1 } from '../integrated/CalmGuardModel';
import { WarningDecision } from '../integrated/warnings/CardCopy';
import { generation } from '../platform/ProtectionState';
import { markOperable } from '../platform/OwnerModel';
import { openWifiSettings } from '../platform/NativeChoices';
import {
  cancelWifiObservation, declineWifiVisit, forgetSavedPlace, leaveSavedPlace,
  readFixtureWifiCheck, readOwnerWifiCheck, recordWifiVisit
} from '../platform/WifiCheck';

const FLOAT_PERMISSION = 'ohos.permission.SYSTEM_FLOAT_WINDOW';

class WarningSession {
  readonly id: number;
  readonly fixture: boolean;
  readonly context: common.Context;
  readonly ui?: common.UIAbilityContext;
  decision: DecisionV1 = new DecisionV1();
  stillEnabled: () => boolean = () => false;
  action?: (choice: string) => Promise<string>;
  onClosed?: () => void;
  confirmBrowserInput?: (acknowledged: boolean) => Promise<boolean>;
  acknowledgingBrowser: boolean = false;
  floating?: window.Window;
  shown: boolean = false;
  operable: boolean = false;
  selecting: boolean = false;
  storage?: LocalStorage;
  cardBounds?: window.Rect;
  cardInset: number = 0;
  activatingInput: boolean = false;
  readyTimer: number = -1;

  constructor(id: number, fixture: boolean, context: common.Context, ui?: common.UIAbilityContext) {
    this.id = id;
    this.fixture = fixture;
    this.context = context;
    this.ui = ui;
  }
}

function status(message: string): void {
  AppStorage.setOrCreate('warningStatus', message);
  AppStorage.setOrCreate('wifiStatus', message);
  hilog.info(0x0000, 'CalmGuard', '%{public}s', message);
}

async function removeWindow(floating: window.Window): Promise<void> {
  try {
    await floating.destroyWindow();
  } catch (error) {
    hilog.warn(0x0000, 'CalmGuard', 'Window cleanup returned %{public}d', (error as BusinessError).code);
  }
}

class WarningHost {
  private enabled: boolean = false;
  private foreground: boolean = false;
  private sequence: number = 0;
  private active?: WarningSession;
  private editingVisit: boolean = false;
  private readonly access = abilityAccessCtrl.createAtManager();

  screenLost(): void {
    if (this.active || this.editingVisit) this.cancel('Check closed when the screen locked or turned off.');
  }

  setForeground(value: boolean): void {
    this.foreground = value;
    if (!value && (this.editingVisit || (this.active && !this.active.floating && !this.active.onClosed))) {
      this.cancel('Check cancelled when CalmGuard left the foreground.');
    }
  }

  setEnabled(value: boolean, announce: boolean = true): void {
    this.enabled = value;
    AppStorage.setOrCreate('wifiEnabled', value);
    if (announce && (!this.active || this.active.decision.feature === 'wifi')) {
      this.cancel(value ? 'Ready for a one-time Wi-Fi check.' : 'Wi-Fi checks are off.');
    }
  }

  disableFeature(feature: string): void {
    if (this.active?.decision.feature === feature) {
      this.cancel('Protection disabled. Warning closed.');
    }
  }

  shutdown(): void {
    this.enabled = false;
    AppStorage.setOrCreate('wifiEnabled', false);
    // Browser sessions own their own lifecycle, including when UIAbility is absent.
    if (!this.active || this.active.ui) this.cancel('CalmGuard closed.');
  }

  private cancel(message: string): void {
    const previous = this.active;
    this.sequence++;
    this.editingVisit = false;
    this.active = undefined;
    cancelWifiObservation();
    if (previous && previous.readyTimer !== -1) {
      clearTimeout(previous.readyTimer);
    }
    if (previous?.floating) {
      removeWindow(previous.floating);
    }
    if (previous?.onClosed) {
      previous.onClosed();
    }
    AppStorage.setOrCreate('wifiBusy', false);
    status(message);
  }

  async changePlace(context: common.UIAbilityContext, operation: string): Promise<void> {
    if (!this.enabled || !this.foreground || this.active || this.editingVisit) {
      return;
    }
    this.editingVisit = true;
    const revision = ++this.sequence;
    const current = (): boolean => this.sequence === revision && this.enabled && this.foreground;
    AppStorage.setOrCreate('wifiBusy', true);
    try {
      let result: string;
      if (operation === 'save') {
        result = await recordWifiVisit(context, current);
      } else if (operation === 'leave') {
        result = await leaveSavedPlace(context, current);
      } else {
        result = await forgetSavedPlace(context);
      }
      if (current()) {
        this.cancel(result);
      }
    } catch (error) {
      if (current()) {
        this.cancel('Could not update the saved place. Platform error ' + (error as BusinessError).code + '.');
      }
    }
  }

  private granted(session: WarningSession): boolean {
    try {
      return power.isActive() && !screenLock.isLocked() &&
        this.access.checkAccessTokenSync(session.context.applicationInfo.accessTokenId, FLOAT_PERMISSION)
        === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED;
    } catch {
      return false;
    }
  }

  async check(context: common.UIAbilityContext, fixture: boolean): Promise<void> {
    if (!this.enabled || !this.foreground || this.active || this.editingVisit) {
      return;
    }
    const session = new WarningSession(++this.sequence, fixture, context, context);
    session.decision.feature = 'wifi';
    const consent = generation('wifi');
    session.stillEnabled = (): boolean => this.enabled && generation('wifi') === consent;
    this.active = session;
    AppStorage.setOrCreate('wifiBusy', true);
    const incident = 'wifi-' + session.id;
    try {
      const result = fixture ? readFixtureWifiCheck(session.id, incident) :
        await readOwnerWifiCheck(context, consent, incident);
      if (this.active !== session || !session.stillEnabled()) {
        return;
      }
      if (!result.warning) {
        this.cancel('Quiet. ' + result.status);
        return;
      }
      session.decision = result.decision;
      await this.show(session);
    } catch (error) {
      this.failed(session, error as BusinessError);
    }
  }

  async presentDecision(context: common.UIAbilityContext, decision: DecisionV1, fixture: boolean,
      stillEnabled: () => boolean, onChoice: (choice: string) => Promise<string>,
      observedSessionClosed?: () => void): Promise<void> {
    await this.present(context, context, decision, fixture, stillEnabled, onChoice, observedSessionClosed);
  }

  async presentBackgroundDecision(context: common.Context, decision: DecisionV1,
      stillCurrent: () => boolean, onChoice: (choice: string) => Promise<string>,
      onClosed?: () => void, confirmForeground?: () => Promise<boolean>): Promise<void> {
    await this.present(context, undefined, decision, false, stillCurrent, onChoice, onClosed, confirmForeground);
  }

  async presentBrowserDecision(context: common.Context, decision: DecisionV1, stillEnabled: () => boolean,
      onChoice: (choice: string) => Promise<string>, onClosed: () => void, confirmForeground: () => Promise<boolean>,
      confirmInput: (acknowledged: boolean) => Promise<boolean>): Promise<void> {
    if (decision.feature !== 'scam') return;
    await this.present(context, undefined, decision, false, stillEnabled, onChoice, onClosed, confirmForeground, confirmInput);
  }

  private async present(context: common.Context, ui: common.UIAbilityContext | undefined, decision: DecisionV1, fixture: boolean,
      stillEnabled: () => boolean, onChoice: (choice: string) => Promise<string>, observedSessionClosed?: () => void,
      confirmForeground?: () => Promise<boolean>, confirmInput?: (acknowledged: boolean) => Promise<boolean>): Promise<void> {
    if (this.active || this.editingVisit) {
      status('Finish the current check first.');
      return;
    }
    const externalObservation = !fixture && (ui === undefined ||
      (!!observedSessionClosed && (decision.feature === 'outgoingCall' || decision.feature === 'scam')));
    if ((!this.foreground && !externalObservation) || !stillEnabled()) {
      status('Protection is off or the check left the foreground.');
      return;
    }
    if (decision.kind !== 'warning' || decision.choices.length !== 2) {
      status('Quiet. No warning needed.');
      return;
    }
    const session = new WarningSession(++this.sequence, fixture, context, ui);
    session.decision = decision;
    session.stillEnabled = stillEnabled;
    session.action = onChoice;
    session.onClosed = observedSessionClosed;
    session.confirmBrowserInput = confirmInput;
    this.active = session;
    try {
      await this.show(session, confirmForeground);
    } catch (error) {
      this.failed(session, error as BusinessError);
    }
  }

  endIncident(feature: string, incidentId: string, generation: number): void {
    const decision = this.active?.decision;
    if (decision && decision.feature === feature && decision.incidentId === incidentId &&
        decision.generation === generation) {
      this.cancel('Warning closed because the observation ended.');
    }
  }

  private failed(session: WarningSession, error: BusinessError): void {
    if (this.active === session) {
      this.cancel('Cross-app warning unavailable. Platform error ' + error.code + '.');
    }
  }

  private async show(session: WarningSession, confirmForeground?: () => Promise<boolean>): Promise<void> {
    if (!this.granted(session)) {
      this.cancel('Cross-app warning unavailable. The system floating-window permission is missing.');
      return;
    }
    const floating = await window.createWindow({
      name: 'CalmGuardWarning' + session.id, windowType: window.WindowType.TYPE_FLOAT, ctx: session.context
    });
    if (this.active !== session) {
      await removeWindow(floating);
      return;
    }
    session.floating = floating;
    floating.on('windowEvent', (event: window.WindowEventType) => {
      if (this.active === session && (event === window.WindowEventType.WINDOW_HIDDEN ||
        event === window.WindowEventType.WINDOW_DESTROYED)) {
        this.cancel('Warning closed because its window was lost.');
      }
    });
    const screen = display.getDefaultDisplaySync();
    // The V6 backdrop is visual. Enable native input only after the white card has a measured region.
    await floating.setWindowTouchable(false);
    await floating.resize(screen.width, screen.height);
    await floating.moveWindowTo(0, 0);
    await floating.setWindowFocusable(true);
    const storage = new LocalStorage();
    storage.setOrCreate('warningId', session.id);
    storage.setOrCreate('warningFixture', session.fixture);
    storage.setOrCreate('virtualCall', !!session.ui && !!session.onClosed && session.decision.feature === 'outgoingCall');
    storage.setOrCreate('warningDecision', session.decision);
    storage.setOrCreate('hostAcceptsInput', false);
    session.storage = storage;
    await floating.loadContent('pages/WarningOverlay', storage);
    floating.setWindowBackgroundColor('#00000000');
    if (this.active !== session) {
      return;
    }
    if (confirmForeground) {
      const inForeground = await confirmForeground();
      if (this.active !== session) return;
      if (!inForeground || !session.stillEnabled()) {
        this.cancel('Automatic warning cancelled because the browser check is no longer current.');
        return;
      }
    }
    await floating.showWindow();
    if (this.active !== session) {
      return;
    }
    session.shown = this.granted(session) && floating.isWindowShowing();
    if (!session.shown || !session.stillEnabled()) {
      this.cancel('Warning closed because its window was unavailable.');
      return;
    }
    session.readyTimer = setTimeout(() => {
      if (this.active === session && !session.operable) {
        this.cancel('Warning closed because both controls could not be shown.');
      }
    }, 8000);
    const shownRect = floating.getWindowProperties().windowRect;
    floating.on('windowSizeChange', (size: window.Size) => {
      if (this.active === session && (size.width !== shownRect.width || size.height !== shownRect.height)) {
        this.cancel('Warning closed because the display changed.');
      }
    });
    this.applyCardArea(session);
  }

  cardArea(id: number, bounds: window.Rect, inset: number): void {
    const session = this.active;
    if (!session || session.id !== id) return;
    session.cardBounds = bounds;
    session.cardInset = inset;
    this.applyCardArea(session);
  }

  private applyCardArea(session: WarningSession): void {
    const floating = session.floating;
    const bounds = session.cardBounds;
    if (!session.shown || !floating || !bounds) return;
    try {
      const frame = floating.getWindowProperties().windowRect;
      const left = Math.max(0, Math.ceil(bounds.left));
      const top = Math.ceil(Math.max(session.cardInset, bounds.top));
      const width = Math.min(frame.width, Math.floor(bounds.left + bounds.width)) - left;
      const height = Math.floor(Math.min(frame.height - session.cardInset, bounds.top + bounds.height)) - top;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
        if (session.activatingInput) this.cancel('Warning closed because its touch area was unavailable.');
        return;
      }
      floating.setTouchableAreas([{ left: left, top: top, width: width, height: height }]);
      if (session.activatingInput) return;
      session.activatingInput = true;
      floating.setWindowTouchable(true).then(async () => {
        if (this.active !== session) return;
        if (session.confirmBrowserInput && !(await session.confirmBrowserInput(false))) {
          if (this.active === session) this.cancel('Automatic warning cancelled because the browser check is no longer current.');
          return;
        }
        if (this.active === session && floating.isWindowShowing() && floating.getWindowProperties().touchable) {
          session.storage?.set('hostAcceptsInput', true);
        }
      }).catch((error: BusinessError) => this.failed(session, error));
    } catch (error) {
      this.failed(session, error as BusinessError);
    }
  }

  private match(id: number, decision: WarningDecision): WarningSession | undefined {
    const session = this.active;
    return session && session.id === id && session.decision.feature === decision.feature &&
      session.decision.generation === decision.generation && session.decision.incidentId === decision.incidentId
      ? session : undefined;
  }

  lost(id: number, decision: WarningDecision): void {
    const session = this.match(id, decision);
    if (session) {
      this.cancel('Warning closed because its controls were lost.');
    }
  }

  acknowledge(id: number, decision: WarningDecision): void {
    const session = this.match(id, decision);
    if (!session || !session.floating || !session.shown || session.operable || session.acknowledgingBrowser) return;
    if (session.confirmBrowserInput) {
      session.acknowledgingBrowser = true;
      session.confirmBrowserInput(true).then((accepted: boolean) => {
        if (this.active !== session) return;
        if (accepted) this.finishAcknowledgement(session);
        else this.cancel('Automatic warning cancelled because the browser check is no longer current.');
      }).catch((error: BusinessError) => this.failed(session, error));
      return;
    }
    this.finishAcknowledgement(session);
  }

  private finishAcknowledgement(session: WarningSession): void {
    const floating = session.floating;
    if (!floating || !session.stillEnabled() || !this.granted(session) || !floating.isWindowShowing() ||
      !floating.getWindowProperties().touchable) {
      this.cancel('Warning closed because its controls were unavailable.');
      return;
    }
    session.operable = true;
    if (!session.fixture) markOperable(session.decision);
    clearTimeout(session.readyTimer);
    session.readyTimer = -1;
    status('Warning controls are ready.');
    if (session.fixture) {
      // This button explicitly promises a demonstration over the separate Settings application.
      this.openDemoSettings(session);
    }
  }

  private async openDemoSettings(session: WarningSession): Promise<void> {
    if (!session.ui) return;
    for (const bundle of ['com.ohos.settings', 'com.huawei.hmos.settings']) {
      if (this.active !== session || session.selecting) {
        return;
      }
      try {
        await session.ui.startAbility({ bundleName: bundle, abilityName: bundle + '.MainAbility' });
        return;
      } catch {
        // The target image determines which Settings bundle is installed.
      }
    }
    if (this.active === session) {
      status('Warning ready. Switch to another app to see the card there.');
    }
  }

  async choose(id: number, decision: WarningDecision, choice: string): Promise<void> {
    const session = this.match(id, decision);
    if (!session || !session.operable || session.selecting || !session.floating ||
        !session.decision.choices.includes(choice)) {
      return;
    }
    session.selecting = true;
    try {
      if (!session.stillEnabled() || !this.granted(session) || !session.floating.isWindowShowing() ||
          !session.floating.getWindowProperties().touchable) {
        this.cancel('Warning closed because its permission or window was lost.');
        return;
      }
      if (session.action) {
        const result = await session.action(choice);
        if (this.active === session) {
          this.cancel(result);
        }
        return;
      }
      const ui = session.ui;
      if (!ui) return;
      if (choice === 'keepMobileData') {
        if (session.fixture) {
          this.cancel('Kept mobile data. Simulated visit dismissed.');
        } else {
          const result = await declineWifiVisit(ui);
          if (this.active === session) {
            this.cancel(result);
          }
        }
        return;
      }
      if (!session.fixture) {
        const latest = await readOwnerWifiCheck(ui, session.decision.generation,
          session.decision.incidentId, true);
        if (this.active !== session) {
          return;
        }
        if (!latest.warning || !session.stillEnabled() || !this.granted(session) || !session.floating.isWindowShowing()) {
          this.cancel('Warning closed because the device conditions changed.');
          return;
        }
      }
      // Invoke while the tap still belongs to the visible warning. The OS owns the settings change.
      const opening = openWifiSettings(ui);
      this.cancel('Opening Wi-Fi settings…');
      const result = await opening;
      if (this.sequence === id + 1 && session.stillEnabled() && !this.active) status(result);
    } catch (error) {
      if (this.active === session || (this.sequence === id + 1 && this.enabled && !this.active)) {
        this.cancel('Could not complete the choice. Platform error ' + (error as BusinessError).code + '.');
      }
    }
  }

  checkGrant(): void {
    const session = this.active;
    if (session?.floating && !this.granted(session)) {
      this.cancel('Warning closed because its floating-window permission was lost.');
    }
  }
}

export const warningHost = new WarningHost();
