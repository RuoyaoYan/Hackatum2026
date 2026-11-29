import type { AccessibilityElement, AccessibilityEventInfo, AccessibilityExtensionContext } from '@kit.AccessibilityKit';
import { AccessibilityEventType as EventType } from '@kit.AccessibilityKit';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import deviceInfo from '@ohos.deviceInfo';
import clock from '@ohos.systemDateTime';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { ObservationV1 } from '../integrated/CalmGuardModel';
import { analyzeText, collectLines, MIN_LETTERS, readableLetters, SAFE_NEXT_STEP, SETTLE_MS } from '../integrated/ScamCheck';
import { autoBrowserEnabled, autoBrowserGeneration, enabled, generation, serviceChoiceCurrent } from './ProtectionState';
import { ownerDecision } from './OwnerModel';
import { NavigationSignals } from './NavigationSignals';
import { warningHost } from '../warning/WarningHost';

export const STOCK_BROWSER = 'com.ohos.browser';
export const SYSTEM_SETTINGS = 'com.ohos.settings';

function unlocked(): boolean {
  try { return power.isActive() && !screenLock.isLocked(); } catch { return false; }
}

function now(): number { return clock.getUptime(clock.TimeType.STARTUP); }

// Examine only static labels from the active stock browser. No typed values or pixels enter the model.
function browserText(nodes: AccessibilityElement[]): string {
  const lines: string[] = [];
  for (const node of nodes.slice(0, 600)) {
    if (node.bundleName !== STOCK_BROWSER || node.isPassword || node.editable ||
        node.isVisible === false) continue;
    if (node.text) lines.push(node.text);
    if (node.accessibilityText) lines.push(node.accessibilityText);
    if (node.description) lines.push(node.description);
  }
  return collectLines(lines);
}

export class SystemScreenChecks {
  private readonly context: AccessibilityExtensionContext;
  private readonly navigation: NavigationSignals = new NavigationSignals();
  private revision: number = 0;
  private timer: number = -1;
  private activeIncident: string = '';
  private activeGeneration: number = -1;
  private lastBundle: string = '';
  private navigationIncident: string = '';
  private navigationGeneration: number = -1;
  private expiry: number = -1;
  private navigationExpiry: number = -1;

  constructor(context: AccessibilityExtensionContext) { this.context = context; }

  cancel(): void {
    this.clearPage();
    this.navigation.reset();
    clearTimeout(this.navigationExpiry);
    if (this.navigationIncident) warningHost.endIncident('stuck', this.navigationIncident, this.navigationGeneration);
    this.navigationIncident = '';
    this.lastBundle = '';
  }

  private clearPage(): void {
    this.revision++;
    clearTimeout(this.timer);
    clearTimeout(this.expiry);
    this.timer = -1;
    if (this.activeIncident) warningHost.endIncident('scam', this.activeIncident, this.activeGeneration);
    this.activeIncident = '';
  }

  event(event: AccessibilityEventInfo): void {
    const target = event.target;
    const bundle = target?.bundleName ?? '';
    if (!unlocked()) { this.cancel(); return; }
    const type = event.eventType;
    const page = type === EventType.TYPE_PAGE_OPEN || type === EventType.TYPE_PAGE_STATE_UPDATE ||
      type === EventType.TYPE_WINDOW_ACTIVE;
    if (page && bundle !== this.lastBundle) {
      this.cancel();
      this.lastBundle = bundle;
    }
    if (!target || (bundle !== STOCK_BROWSER && bundle !== SYSTEM_SETTINGS)) return;
    if (enabled('stuck') && target.pageId !== undefined && target.pageId >= 0) {
      if (page) this.navigation.open(bundle + '/' + target.pageId);
      if (type === EventType.TYPE_CLICK && target.inspectorKey === 'backButton' &&
          (bundle === SYSTEM_SETTINGS || target.componentType === 'Button')) this.navigation.back();
      if (this.navigation.takeLoop()) void this.offerHome(bundle);
    }
    if (bundle !== STOCK_BROWSER || !autoBrowserEnabled() || (!page && type !== EventType.TYPE_PAGE_CONTENT_UPDATE)) return;
    this.clearPage();
    const revision = this.revision;
    const consent = autoBrowserGeneration();
    this.timer = setTimeout(() => { this.timer = -1; void this.checkPage(revision, consent); }, SETTLE_MS);
  }

  private async inFront(bundle: string, windowId?: number, pageId?: number): Promise<boolean> {
    try {
      if (!unlocked()) return false;
      const root = await this.context.getRootInActiveWindow();
      return root.bundleName === bundle && (windowId === undefined || root.windowId === windowId) &&
        (pageId === undefined || root.pageId === pageId);
    }
    catch { return false; }
  }

  private async checkPage(revision: number, consent: number): Promise<void> {
    const current = (): boolean => this.revision === revision && autoBrowserEnabled() &&
      autoBrowserGeneration() === consent && unlocked();
    try {
      if (!current() || !serviceChoiceCurrent(this.context, 'scam')) return;
      const root = await this.context.getRootInActiveWindow();
      if (!current() || root.bundleName !== STOCK_BROWSER || root.windowId === undefined) return;
      const text = browserText(await this.context.getElements(root.windowId));
      if (!current() || !serviceChoiceCurrent(this.context, 'scam') || readableLetters(text) < MIN_LETTERS || !(await this.inFront(STOCK_BROWSER, root.windowId, root.pageId)) || !current()) return;
      const cues = analyzeText(text);
      const o = new ObservationV1();
      o.feature = 'scam'; o.origin = 'native'; o.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro'; o.atMs = now();
      o.incidentId = 'browser-' + revision; o.generation = consent;
      o.facts['method'] = 'text'; o.facts['urgency'] = cues.urgency;
      o.facts['credentialRequest'] = cues.credentialRequest; o.facts['unusualPayment'] = cues.unusualPayment;
      o.facts['nativeWarning'] = 'unknown';
      const decision = ownerDecision(o, false, true);
      hilog.info(0, 'CalmGuardService', 'Stock browser decision: %{public}s', decision.kind);
      if (decision.kind !== 'warning') return;
      this.activeIncident = o.incidentId; this.activeGeneration = consent;
      this.expiry = setTimeout(() => { if (this.activeIncident === o.incidentId) this.clearPage(); }, 30000);
      await warningHost.presentBackgroundDecision(this.context, decision,
        (): boolean => current() && serviceChoiceCurrent(this.context, 'scam'),
        async (choice: string): Promise<string> => choice === 'verifySeparately' ? SAFE_NEXT_STEP : 'Warning dismissed.',
        (): void => { if (this.activeIncident === o.incidentId) { this.activeIncident = ''; clearTimeout(this.expiry); } },
        () => this.inFront(STOCK_BROWSER, root.windowId, root.pageId));
    } catch { /* An inaccessible or replaced browser page is ineligible. */ }
  }

  private async offerHome(bundle: string): Promise<void> {
    const o = new ObservationV1();
    o.feature = 'stuck'; o.origin = 'native'; o.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro'; o.atMs = now();
    o.generation = generation('stuck'); o.incidentId = 'navigation-' + o.atMs;
    o.facts['repeatedBack'] = 'yes'; o.facts['screenCycle'] = 'yes';
    o.facts['retryWithoutProgress'] = 'unknown'; o.facts['madeProgress'] = 'no';
    if (!serviceChoiceCurrent(this.context, 'stuck')) return;
    const decision = ownerDecision(o);
    if (decision.kind !== 'warning') return;
    this.navigationIncident = o.incidentId;
    this.navigationGeneration = o.generation;
    clearTimeout(this.navigationExpiry);
    this.navigationExpiry = setTimeout(() => {
      if (this.navigationIncident === o.incidentId) this.cancel();
    }, 30000);
    const current = (): boolean => this.navigationIncident === o.incidentId && enabled('stuck') && generation('stuck') === o.generation && unlocked() &&
      this.lastBundle === bundle && serviceChoiceCurrent(this.context, 'stuck');
    await warningHost.presentBackgroundDecision(this.context, decision, current, async (choice: string): Promise<string> => {
      if (choice !== 'goHome') return 'Kept the current screen.';
      if (!current() || !(await this.inFront(bundle)) || !current()) return 'The navigation screen changed.';
      try {
        await this.context.startAbility({ action: 'ohos.want.action.home', entities: ['entity.system.home'] });
        return 'Home requested.';
      } catch { return 'Swipe up from the bottom edge to go Home.'; }
    }, (): void => {
      if (this.navigationIncident === o.incidentId) { this.navigationIncident = ''; clearTimeout(this.navigationExpiry); }
    }, () => this.inFront(bundle));
  }
}
