// Manual "Check this screen" on the emulator. Reads the active window's accessibility text, keeps it in
// memory for one call, and returns only the coarse v1 scam facts. Never opens a link. System app only:
// the API 20 accessibility calls below need ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY.
import { AccessibilityElement, AccessibilityEventInfo, AccessibilityExtensionAbility } from '@kit.AccessibilityKit';
import { Want } from '@kit.AbilityKit';
import { BusinessError, commonEventManager } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { CHECK_EVENT, DETAIL_PARAM, HEADLINE_PARAM, OWN_BUNDLE, TARGET } from '../common/Events';
import { CheckResult, ScamFacts, ScamScreenCheck, ScreenReader, ScreenState, SurfaceStats, collectLines } from '../scam/ScamCheck';

const DOMAIN: number = 0x5c41;
const TAG: string = 'CalmGuardScam';
const MAX_NODES: number = 600;

class LinesReader implements ScreenReader {
  private text: string | null;
  constructor(text: string | null) { this.text = text; }
  readText(): string | null { return this.text; }
  readOnceWithLocalOcr(): string | null { return null; } // no on-device OCR engine on this target yet
}

class CheckLog {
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

function countCues(facts: ScamFacts): number {
  let n: number = 0;
  if (facts.urgency === 'yes') n++;
  if (facts.credentialRequest === 'yes') n++;
  if (facts.unusualPayment === 'yes') n++;
  return n;
}

export default class ScamA11yExtension extends AccessibilityExtensionAbility {
  private check: ScamScreenCheck = new ScamScreenCheck('native');
  private subscriber: commonEventManager.CommonEventSubscriber | null = null;
  private started: boolean = false;
  private manualCount: number = 0;
  private lastNodes: number = 0;

  onConnect(): void { this.start('onConnect'); }
  onAccessibilityConnect(): void { this.start('onAccessibilityConnect'); }
  onDisconnect(): void { this.stop(); }
  onAccessibilityDisconnect(): void { this.stop(); }

  onAccessibilityEventInfo(event: AccessibilityEventInfo): void {
    // Coverage log: event type and app only, never content.
    const target: AccessibilityElement | undefined = event.target;
    const bundle: string = target !== undefined && target.bundleName !== undefined ? target.bundleName : 'unknown';
    hilog.debug(DOMAIN, TAG, 'event type=%{public}d bundle=%{public}s', event.eventType, bundle);
  }

  private start(source: string): void {
    if (this.started) return;
    this.started = true;
    hilog.info(DOMAIN, TAG, 'connected via %{public}s', source);
    // Only this app's own button may trigger a read, so other apps cannot make the service read the screen.
    const info: commonEventManager.CommonEventSubscribeInfo = { events: [CHECK_EVENT], publisherBundleName: OWN_BUNDLE };
    commonEventManager.createSubscriber(info).then((sub: commonEventManager.CommonEventSubscriber) => {
      this.subscriber = sub;
      commonEventManager.subscribe(sub, (err: BusinessError) => {
        if (err) {
          hilog.error(DOMAIN, TAG, 'check event error %{public}d', err.code);
          return;
        }
        this.runManualCheck();
      });
    }).catch((err: BusinessError) => {
      hilog.error(DOMAIN, TAG, 'subscribe failed %{public}d', err.code);
    });
  }

  private stop(): void {
    if (this.subscriber !== null) {
      commonEventManager.unsubscribe(this.subscriber);
      this.subscriber = null;
    }
    this.started = false;
  }

  private async runManualCheck(): Promise<void> {
    const startedMs: number = Date.now();
    this.manualCount++;
    const state: ScreenState = new ScreenState();
    state.target = TARGET;
    state.automaticOptIn = false;
    state.safeLocalOcrAvailable = false;
    state.revisionId = 'manual-' + this.manualCount;
    let text: string | null = null;
    let bundle: string = 'unknown';
    this.lastNodes = 0;
    try {
      const root: AccessibilityElement = await this.context.getRootInActiveWindow();
      bundle = root.bundleName !== undefined ? root.bundleName : 'unknown';
      text = collectLines(await this.collectWindowText(root));
    } catch (e) {
      const err: BusinessError = e as BusinessError;
      hilog.error(DOMAIN, TAG, 'read failed %{public}d', err.code);
    }
    state.surface = surfaceFor(bundle);
    state.protection = bundle === OWN_BUNDLE || bundle.indexOf('systemui') >= 0 ? 'protected' : 'clear';
    const result: CheckResult = this.check.check(state, 'manual', new LinesReader(text), startedMs);
    text = null;
    const log: CheckLog = this.describe(result, state.surface, bundle, Date.now() - startedMs);
    hilog.info(DOMAIN, TAG, 'manual check %{public}s', JSON.stringify(log));
    this.showResult(log);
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

  private describe(result: CheckResult, surface: string, bundle: string, latencyMs: number): CheckLog {
    const log: CheckLog = new CheckLog();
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
