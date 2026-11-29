import commonEventManager from '@ohos.commonEventManager';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import systemDateTime from '@ohos.systemDateTime';
import { util } from '@kit.ArkTS';
import { analyzeText, MIN_LETTERS, readableLetters } from './integrated/ScamCheck';
import { BROWSER_SESSION_FIELDS, hasBrowserEventFields } from './BrowserEventFields';

const CALMGUARD: string = 'org.hackatum.calmguard.wifi';
const PREFIX: string = 'org.hackatum.calmguard.auto.';
const TOKEN: RegExp = /^[a-f0-9]{32}$/;
const SETTLE_MS: number = 750;
const CHALLENGE_MS: number = 2500;
const HEARTBEAT_MS: number = 900;
const MAX_LEASE_MS: number = 30000;
const SCREEN_OFF = commonEventManager.Support.COMMON_EVENT_SCREEN_OFF;
const SCREEN_ON = commonEventManager.Support.COMMON_EVENT_SCREEN_ON;
const SCREEN_LOCKED = commonEventManager.Support.COMMON_EVENT_SCREEN_LOCKED;
const SCREEN_UNLOCKED = commonEventManager.Support.COMMON_EVENT_SCREEN_UNLOCKED;

type VisibleTextReader = () => Promise<string>;

class Revision {
  readonly id: string = util.generateRandomUUID().replace(/-/g, '').toLowerCase();
  readonly deadline: number = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) + CHALLENGE_MS;
  used: boolean = false;
}

class Lease {
  readonly revision: Revision;
  readonly challenge: string;
  readonly generation: number;
  readonly deadline: number;

  constructor(revision: Revision, challenge: string, generation: number, deadline: number) {
    this.revision = revision;
    this.challenge = challenge;
    this.generation = generation;
    this.deadline = deadline;
  }
}

function revisionFields(revision: Revision): Record<string, Object> {
  const parameters: Record<string, Object> = {};
  parameters['revision'] = revision.id;
  return parameters;
}

function challengeFields(revision: Revision, challenge: string, generation: number): Record<string, Object> {
  const parameters = revisionFields(revision);
  parameters['challenge'] = challenge;
  parameters['generation'] = generation;
  return parameters;
}

class BrowserAutoPublisher {
  private foreground: boolean = false;
  private visible: boolean = false;
  private scopeOpen: boolean = false;
  private read: VisibleTextReader | undefined;
  private checkedNavigation: boolean = false;
  private current: Revision | undefined;
  private challengeSubscriber: commonEventManager.CommonEventSubscriber | undefined;
  private screenSubscriber: commonEventManager.CommonEventSubscriber | undefined;
  private listenerVersion: number = 0;
  private session: number = 0;
  private settleTimer: number = -1;
  private leaseTimer: number = -1;

  setForeground(foreground: boolean): void {
    this.foreground = foreground;
    this.updateScope();
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.updateScope();
  }

  beginNavigation(): void {
    this.read = undefined;
    this.checkedNavigation = false;
    this.invalidate();
  }

  loaded(read: VisibleTextReader): void {
    if (this.read) return;
    this.read = read;
    this.schedule();
  }

  private updateScope(): void {
    const open = this.foreground && this.visible;
    if (open === this.scopeOpen) return;
    this.scopeOpen = open;
    const version = ++this.listenerVersion;
    if (open) {
      void this.connect(version);
    } else {
      this.invalidate();
      this.disconnect();
    }
  }

  private async connect(version: number): Promise<void> {
    try {
      const challenges = await commonEventManager.createSubscriber({
        events: [PREFIX + 'challenge'],
        publisherBundleName: CALMGUARD,
      });
      const screens = await commonEventManager.createSubscriber({
        events: [SCREEN_OFF, SCREEN_ON, SCREEN_LOCKED, SCREEN_UNLOCKED],
      });
      if (!this.scopeOpen || version !== this.listenerVersion) return;
      this.challengeSubscriber = challenges;
      this.screenSubscriber = screens;
      commonEventManager.subscribe(challenges, (error, event) => {
        if (!error?.code && version === this.listenerVersion && event?.event === PREFIX + 'challenge') {
          void this.challenge(event);
        }
      });
      commonEventManager.subscribe(screens, (error, event) => {
        if (error?.code || version !== this.listenerVersion || !event) return;
        if (event.event === SCREEN_OFF || event.event === SCREEN_LOCKED) this.invalidate();
        else this.schedule();
      });
      this.schedule();
    } catch {
      if (version !== this.listenerVersion) return;
      this.invalidate();
      this.disconnect();
    }
  }

  private disconnect(): void {
    const challenges = this.challengeSubscriber;
    const screens = this.screenSubscriber;
    this.challengeSubscriber = undefined;
    this.screenSubscriber = undefined;
    this.unsubscribe(challenges);
    this.unsubscribe(screens);
  }

  private unsubscribe(subscriber: commonEventManager.CommonEventSubscriber | undefined): void {
    if (!subscriber) return;
    try {
      commonEventManager.unsubscribe(subscriber, () => {});
    } catch {
      // Revoked listeners are inert because their version no longer matches.
    }
  }

  private eligible(): boolean {
    return this.scopeOpen && this.read !== undefined &&
      this.challengeSubscriber !== undefined && this.screenSubscriber !== undefined;
  }

  private async activeAndUnlocked(): Promise<boolean> {
    try {
      return power.isActive() && !(await screenLock.isScreenLocked()) && power.isActive();
    } catch {
      return false;
    }
  }

  private schedule(): void {
    if (!this.eligible() || this.checkedNavigation || this.current || this.settleTimer !== -1) return;
    const session = this.session;
    this.settleTimer = setTimeout(() => {
      this.settleTimer = -1;
      void this.ready(session);
    }, SETTLE_MS);
  }

  private async ready(session: number): Promise<void> {
    if (!(await this.activeAndUnlocked()) || session !== this.session || !this.eligible() ||
      this.checkedNavigation || this.current) return;
    const revision = new Revision();
    this.current = revision;
    this.publish('ready', revisionFields(revision), revision);
  }

  private async challenge(event: commonEventManager.CommonEventData): Promise<void> {
    const current = this.current;
    const read = this.read;
    const params = event.parameters as Record<string, Object>;
    if (!current || !read || current.used || !params || !this.eligible() ||
      !hasBrowserEventFields(params, BROWSER_SESSION_FIELDS)) return;
    const challenge: Object | undefined = params['challenge'];
    const generation: Object | undefined = params['generation'];
    if (params['revision'] !== current.id || typeof challenge !== 'string' || !TOKEN.test(challenge) ||
      typeof generation !== 'number' || !Number.isSafeInteger(generation) || generation < 0) return;
    current.used = true;
    try {
      if (!(await this.activeAndUnlocked()) || !this.canRead(current)) {
        this.invalidateCurrent(current);
        return;
      }
      this.checkedNavigation = true;
      const text = await read();
      if (!(await this.activeAndUnlocked()) || !this.canRead(current) ||
        text.length > 4096 || readableLetters(text) < MIN_LETTERS) {
        this.invalidateCurrent(current);
        return;
      }
      const cues = analyzeText(text);
      const parameters = challengeFields(current, challenge, generation);
      parameters['urgency'] = cues.urgency;
      parameters['credentialRequest'] = cues.credentialRequest;
      parameters['unusualPayment'] = cues.unusualPayment;
      this.publish('result', parameters, current);
      const deadline = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) + MAX_LEASE_MS;
      this.renew(new Lease(current, challenge, generation, deadline));
    } catch {
      this.invalidateCurrent(current);
    }
  }

  private canRead(revision: Revision): boolean {
    return this.current === revision && this.eligible() &&
      systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) < revision.deadline;
  }

  private renew(lease: Lease): void {
    this.leaseTimer = setTimeout(() => {
      this.leaseTimer = -1;
      void this.sendLease(lease);
    }, HEARTBEAT_MS);
  }

  private async sendLease(lease: Lease): Promise<void> {
    if (this.current !== lease.revision) return;
    if (!(await this.activeAndUnlocked()) || !this.eligible() ||
      systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) >= lease.deadline) {
      this.invalidateCurrent(lease.revision);
      return;
    }
    if (this.current !== lease.revision) return;
    this.publish('visible', challengeFields(lease.revision, lease.challenge, lease.generation), lease.revision);
    this.renew(lease);
  }

  private invalidateCurrent(revision: Revision): void {
    if (this.current === revision) this.invalidate();
  }

  private invalidate(): void {
    this.session++;
    clearTimeout(this.settleTimer);
    clearTimeout(this.leaseTimer);
    this.settleTimer = -1;
    this.leaseTimer = -1;
    const old = this.current;
    this.current = undefined;
    if (old) this.publish('invalid', revisionFields(old));
  }

  private publish(kind: string, parameters: Record<string, Object>, current?: Revision): void {
    try {
      commonEventManager.publish(PREFIX + kind, { bundleName: CALMGUARD, parameters: parameters }, (error) => {
        if (error?.code && current) this.invalidateCurrent(current);
      });
    } catch {
      if (current) this.invalidateCurrent(current);
    }
  }
}

export const browserAutoPublisher = new BrowserAutoPublisher();
