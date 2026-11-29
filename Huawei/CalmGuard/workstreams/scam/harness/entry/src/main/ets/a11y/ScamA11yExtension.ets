// "Check this screen" on the emulator, manual and opt-in automatic. Reads the active window's
// accessibility text, keeps it in memory for one call, and returns only the coarse v1 scam facts.
// Never opens a link. System app only: the API 20 accessibility calls below need
// ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY. Automatic checks are event driven: browser page
// events re-arm a settle timer, nothing runs while idle, and screen off, lock, window change or
// opt-out cancel pending work.
import {
  AccessibilityElement, AccessibilityEventInfo, AccessibilityEventType, AccessibilityExtensionAbility,
} from '@kit.AccessibilityKit';
import { Want } from '@kit.AbilityKit';
import { preferences } from '@kit.ArkData';
import { BusinessError, commonEventManager } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import {
  CHECK_EVENT, DETAIL_PARAM, HEADLINE_PARAM, OPTIN_EVENT, OPTIN_KEY, OWN_BUNDLE, PREFS_NAME, TARGET,
} from '../common/Events';
import {
  CheckResult, CheckScheduler, ScamFacts, ScamScreenCheck, ScreenReader, ScreenState, SETTLE_MS, SurfaceStats,
  collectLines,
} from '../scam/ScamCheck';

const DOMAIN: number = 0x5c41;
const TAG: string = 'CalmGuardScam';
const MAX_NODES: number = 600;
const SCREEN_OFF: string = 'usual.event.SCREEN_OFF';
const SCREEN_LOCKED: string = 'usual.event.SCREEN_LOCKED';

class LinesReader implements ScreenReader {
  private text: string | null;
  constructor(text: string | null) { this.text = text; }
  readText(): string | null { return this.text; }
  readOnceWithLocalOcr(): string | null { return null; } // no on-device OCR engine on this target yet
}

class CheckLog {
  trigger: string = '';
  surface: string = '';
  bundle: string = '';
  skipped: string | null = null;
  method: string = '';
  urgency: string = '';
  credentialRequest: string = '';
  unusualPayment: string = '';
  cues: number = 0;
  nodes: number = 0;
  latencyMs: number = 0;
  accessibleReads: number = 0;
  ocrCaptures: number = 0;
}

function addText(lines: string[], value: string | undefined): void {
  if (value !== undefined && value.length > 0) lines.push(value);
}

function surfaceFor(bundle: string): string {
  const b: string = bundle.toLowerCase();
  if (b.indexOf('browser') >= 0) return 'browser';
  if (b.indexOf('whatsapp') >= 0) return 'whatsapp';
  if (b.indexOf('gmail') >= 0 || b === 'com.google.android.gm') return 'gmail';
  return 'unsupported';
}

// This app's own window or the system window manager mid-switch: not the screen the owner wants checked.
function isTransient(bundle: string | undefined): boolean {
  return bundle === undefined || bundle === OWN_BUNDLE || bundle.indexOf('sceneboard') >= 0 || bundle.indexOf('systemui') >= 0;
}

function countCues(facts: ScamFacts): number {
  let n: number = 0;
  if (facts.urgency === 'yes') n++;
  if (facts.credentialRequest === 'yes') n++;
  if (facts.unusualPayment === 'yes') n++;
  return n;
}

function isNavigation(type: AccessibilityEventType): boolean {
  return type === AccessibilityEventType.TYPE_PAGE_OPEN || type === AccessibilityEventType.TYPE_PAGE_STATE_UPDATE
    || type === AccessibilityEventType.TYPE_WINDOW_ACTIVE;
}

function isContentChange(type: AccessibilityEventType): boolean {
  return isNavigation(type) || type === AccessibilityEventType.TYPE_PAGE_CONTENT_UPDATE;
}

export default class ScamA11yExtension extends AccessibilityExtensionAbility {
  private check: ScamScreenCheck = new ScamScreenCheck('native');
  private scheduler: CheckScheduler = new CheckScheduler(SETTLE_MS);
  private subscribers: commonEventManager.CommonEventSubscriber[] = [];
  private started: boolean = false;
  private automatic: boolean = false;
  private manualCount: number = 0;
  private navigation: number = 0;
  private contentVersion: number = 0;
  private warnedNavigation: number = -1;
  private timerId: number = -1;
  private lastNodes: number = 0;

  onConnect(): void { this.start('onConnect'); }
  onAccessibilityConnect(): void { this.start('onAccessibilityConnect'); }
  onDisconnect(): void { this.stop(); }
  onAccessibilityDisconnect(): void { this.stop(); }

  onAccessibilityEventInfo(event: AccessibilityEventInfo): void {
    const target: AccessibilityElement | undefined = event.target;
    const bundle: string = target !== undefined && target.bundleName !== undefined ? target.bundleName : 'unknown';
    hilog.debug(DOMAIN, TAG, 'event type=%{public}d bundle=%{public}s', event.eventType, bundle);
    if (!this.automatic || !isContentChange(event.eventType)) return;
    const nowMs: number = Date.now();
    if (surfaceFor(bundle) !== 'browser') {
      if (event.eventType === AccessibilityEventType.TYPE_WINDOW_ACTIVE && bundle !== 'unknown') {
        this.scheduler.cancel('windowChange', nowMs);
        this.clearTimer();
      }
      return;
    }
    // The revision changes with navigation and with each content update, so the settled, fully
    // rendered page is read once even when the first settle caught it half drawn.
    if (isNavigation(event.eventType)) {
      this.navigation++;
      this.contentVersion = 0;
    } else {
      this.contentVersion++;
    }
    const state: ScreenState = new ScreenState();
    state.target = TARGET;
    state.surface = 'browser';
    state.automaticOptIn = true;
    state.safeLocalOcrAvailable = false;
    state.revisionId = 'auto-' + this.navigation + '-' + this.contentVersion;
    this.scheduler.contentChanged(state, nowMs);
    this.armTimer();
  }

  private start(source: string): void {
    if (this.started) return;
    this.started = true;
    this.loadOptIn();
    hilog.info(DOMAIN, TAG, 'connected via %{public}s automatic=%{public}s', source, String(this.automatic));
    // Only this app's own controls may trigger a read or change the opt-in.
    this.subscribe([CHECK_EVENT, OPTIN_EVENT], OWN_BUNDLE);
    this.subscribe([SCREEN_OFF, SCREEN_LOCKED], '');
  }

  private stop(): void {
    for (const sub of this.subscribers) commonEventManager.unsubscribe(sub);
    this.subscribers = [];
    this.clearTimer();
    this.started = false;
  }

  private subscribe(events: string[], publisher: string): void {
    const info: commonEventManager.CommonEventSubscribeInfo = { events: events };
    if (publisher.length > 0) info.publisherBundleName = publisher;
    commonEventManager.createSubscriber(info).then((sub: commonEventManager.CommonEventSubscriber) => {
      this.subscribers.push(sub);
      commonEventManager.subscribe(sub, (err: BusinessError, data: commonEventManager.CommonEventData) => {
        if (err) {
          hilog.error(DOMAIN, TAG, 'event error %{public}d', err.code);
          return;
        }
        this.onCommonEvent(data.event);
      });
    }).catch((err: BusinessError) => {
      hilog.error(DOMAIN, TAG, 'subscribe failed %{public}d', err.code);
    });
  }

  private onCommonEvent(name: string): void {
    const nowMs: number = Date.now();
    if (name === CHECK_EVENT) {
      this.manualCount++;
      const state: ScreenState = new ScreenState();
      state.target = TARGET;
      state.automaticOptIn = false;
      state.safeLocalOcrAvailable = false;
      state.revisionId = 'manual-' + this.manualCount;
      this.runCheck(state, 'manual');
    } else if (name === OPTIN_EVENT) {
      const was: boolean = this.automatic;
      this.loadOptIn();
      if (was && !this.automatic) {
        this.scheduler.cancel('optOut', nowMs);
        this.clearTimer();
      }
      hilog.info(DOMAIN, TAG, 'automatic=%{public}s', String(this.automatic));
    } else if (name === SCREEN_OFF) {
      this.scheduler.cancel('screenOff', nowMs);
      this.clearTimer();
    } else if (name === SCREEN_LOCKED) {
      this.scheduler.cancel('locked', nowMs);
      this.clearTimer();
    }
  }

  private loadOptIn(): void {
    try {
      const options: preferences.Options = { name: PREFS_NAME };
      preferences.removePreferencesFromCacheSync(this.context, options);
      const store: preferences.Preferences = preferences.getPreferencesSync(this.context, options);
      this.automatic = store.getSync(OPTIN_KEY, false) as boolean;
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      hilog.error(DOMAIN, TAG, 'opt-in unreadable %{public}d', err.code);
      this.automatic = false;
    }
  }

  private armTimer(): void {
    this.clearTimer();
    this.timerId = setTimeout(() => this.onSettled(), SETTLE_MS + 50);
  }

  private clearTimer(): void {
    if (this.timerId !== -1) {
      clearTimeout(this.timerId);
      this.timerId = -1;
    }
  }

  private onSettled(): void {
    this.timerId = -1;
    const due: ScreenState | null = this.scheduler.due(Date.now());
    if (due === null) {
      if (this.scheduler.hasPending()) this.armTimer();
      return;
    }
    this.runCheck(due, 'automatic');
  }

  // A manual check starts from this app's own button, so wait until the owner has switched to the
  // screen they want checked (at most about eight seconds).
  private async tryRoot(windowId: number): Promise<AccessibilityElement | null> {
    try {
      return windowId < 0 ? await this.context.getRootInActiveWindow() : await this.context.getRootInActiveWindow(windowId);
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      hilog.debug(DOMAIN, TAG, 'root unavailable %{public}d', err.code);
      return null;
    }
  }

  private async activeRoot(trigger: string): Promise<AccessibilityElement> {
    let root: AccessibilityElement | null = await this.tryRoot(-1);
    for (let attempt = 0; trigger === 'manual' && attempt < 10 && (root === null || isTransient(root.bundleName)); attempt++) {
      await new Promise<void>((resolve: () => void) => { setTimeout(resolve, 800); });
      root = await this.tryRoot(-1);
    }
    if (trigger === 'manual' && (root === null || isTransient(root.bundleName))) {
      // The window manager can stay active during the switch; use the first app window instead.
      try {
        const windows: AccessibilityElement[] = this.context.getAccessibilityWindowsSync();
        for (const win of windows) {
          if (win.windowId === undefined) continue;
          const candidate: AccessibilityElement | null = await this.tryRoot(win.windowId);
          if (candidate !== null && !isTransient(candidate.bundleName)) return candidate;
        }
      } catch (e) {
        hilog.debug(DOMAIN, TAG, 'window list unavailable');
      }
    }
    if (root === null) throw new Error('no readable window');
    return root;
  }

  private async runCheck(state: ScreenState, trigger: string): Promise<void> {
    let startedMs: number = Date.now();
    let text: string | null = null;
    let bundle: string = 'unknown';
    this.lastNodes = 0;
    try {
      const root: AccessibilityElement = await this.activeRoot(trigger);
      startedMs = Date.now();
      bundle = root.bundleName !== undefined ? root.bundleName : 'unknown';
      text = collectLines(await this.collectWindowText(root));
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      hilog.error(DOMAIN, TAG, 'read failed %{public}d', err.code);
    }
    state.surface = surfaceFor(bundle);
    state.protection = bundle === OWN_BUNDLE || bundle.indexOf('systemui') >= 0 ? 'protected' : 'clear';
    const result: CheckResult = this.check.check(state, trigger, new LinesReader(text), startedMs);
    text = null;
    const log: CheckLog = this.describe(result, trigger, state.surface, bundle, Date.now() - startedMs);
    hilog.info(DOMAIN, TAG, '%{public}s check %{public}s', trigger, JSON.stringify(log));
    // A manual check always answers. An automatic check speaks up only when several cues agree,
    // which is the profile model's evidence gate; the integrated app asks the model itself.
    if (trigger === 'manual') {
      this.showResult(log);
    } else if (log.skipped === null && log.cues >= 2 && this.warnedNavigation !== this.navigation) {
      this.warnedNavigation = this.navigation; // one warning per page visit
      this.showResult(log);
    }
  }

  private async collectWindowText(root: AccessibilityElement): Promise<string[]> {
    let nodes: AccessibilityElement[] = [];
    const windowId: number = root.windowId !== undefined ? root.windowId : -1;
    try {
      nodes = await this.context.getElements(windowId);
    } catch (e) {
      nodes = await this.walk(root);
    }
    const lines: string[] = [];
    let count: number = 0;
    for (const node of nodes) {
      count++;
      if (count > MAX_NODES) break;
      if (node.isPassword === true || node.editable === true) continue; // never read what the person types
      addText(lines, node.text);
      addText(lines, node.accessibilityText);
      addText(lines, node.description);
      const contents: string[] | undefined = node.contents;
      if (contents !== undefined) {
        for (const item of contents) addText(lines, item);
      }
    }
    this.lastNodes = Math.min(count, MAX_NODES);
    return lines;
  }

  private async walk(root: AccessibilityElement): Promise<AccessibilityElement[]> {
    const out: AccessibilityElement[] = [];
    const queue: AccessibilityElement[] = [root];
    while (queue.length > 0 && out.length < MAX_NODES) {
      const node: AccessibilityElement | undefined = queue.shift();
      if (node === undefined) break;
      out.push(node);
      try {
        const children: AccessibilityElement[] = await node.getChildren();
        for (const child of children) queue.push(child);
      } catch (e) {
        hilog.debug(DOMAIN, TAG, 'children unavailable');
      }
    }
    return out;
  }

  private describe(result: CheckResult, trigger: string, surface: string, bundle: string, latencyMs: number): CheckLog {
    const log: CheckLog = new CheckLog();
    log.trigger = trigger;
    log.surface = surface;
    log.bundle = bundle;
    log.skipped = result.skipped;
    log.nodes = this.lastNodes;
    log.latencyMs = latencyMs;
    const stats: SurfaceStats | undefined = this.check.stats[surface];
    if (stats !== undefined) {
      log.accessibleReads = stats.accessibleReads;
      log.ocrCaptures = stats.ocrCaptures;
    }
    if (result.observation !== null) {
      const facts: ScamFacts = result.observation.facts;
      log.method = facts.method;
      log.urgency = facts.urgency;
      log.credentialRequest = facts.credentialRequest;
      log.unusualPayment = facts.unusualPayment;
      log.cues = countCues(facts);
    }
    return log;
  }

  private showResult(log: CheckLog): void {
    let headline: string = 'No clear scam signs found on this screen.';
    if (log.skipped !== null) {
      headline = 'This screen was not checked (' + log.skipped + '). Open the screen you want to check first.';
    } else if (log.method === 'unreadable') {
      headline = 'This screen could not be read. If it asks for money or codes, check with the company directly.';
    } else if (log.cues >= 2) {
      headline = 'Several scam signs found. Do not pay or share codes from this screen.';
    }
    const want: Want = {
      bundleName: OWN_BUNDLE,
      abilityName: 'EntryAbility',
      parameters: { 'scamHeadline': headline, 'scamDetail': JSON.stringify(log) },
    };
    this.context.startAbility(want).catch((err: BusinessError) => {
      hilog.error(DOMAIN, TAG, 'could not show result %{public}d', err.code);
    });
  }
}
