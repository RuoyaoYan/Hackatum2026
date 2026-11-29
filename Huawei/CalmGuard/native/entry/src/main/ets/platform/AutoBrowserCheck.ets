import { common } from '@kit.AbilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import events from '@ohos.commonEventManager';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import util from '@ohos.util';
import clock from '@ohos.systemDateTime';
import deviceInfo from '@ohos.deviceInfo';
import { ObservationV1 } from '../integrated/CalmGuardModel';
import { autoBrowserEnabled, autoBrowserGeneration } from './ProtectionState';
import { ownerDecision, refreshBrowserOwnerProfile } from './OwnerModel';
import { BROWSER_REVISION_FIELDS, BROWSER_SESSION_FIELDS, hasBrowserEventFields } from './BrowserEventFields';
import { SAFE_NEXT_STEP } from '../integrated/ScamCheck';
import { warningHost } from '../warning/WarningHost';

const PREFIX = 'org.hackatum.calmguard.auto.';
export const BROWSER_PEER = 'org.hackatum.calmguard.browserfixture';
const LEASE_MS = 2500;
const PREPARATION_MS = 6000;
const CUE_FIELDS: string[] = ['urgency', 'credentialRequest', 'unusualPayment'];
const RESULT_FIELDS = [...BROWSER_SESSION_FIELDS, ...CUE_FIELDS];
let run = 0;
let started = false;
let systemContext: common.Context | undefined;
let subscriptions: events.CommonEventSubscriber[] = [];
let seen = new Set<string>();
let episode: BrowserEpisode | undefined;

class BrowserEpisode {
  readonly host: common.Context;
  revision: string;
  challenge: string;
  generation: number;
  deadline: number;
  readonly expires: number;
  timer: number = -1;
  answered: boolean = false;
  preparingUntil: number = 0;
  waitForPresence?: (present: boolean) => void;
  constructor(revision: string, host: common.Context) {
    this.host = host;
    this.revision = revision;
    this.generation = autoBrowserGeneration();
    this.challenge = util.generateRandomUUID().replace(/-/g, '').toLowerCase();
    this.deadline = clock.getUptime(clock.TimeType.STARTUP) + LEASE_MS;
    this.expires = this.deadline + 30000;
  }
  incident(): string { return 'web-' + this.revision; }
}

function report(message: string): void {
  AppStorage.setOrCreate('autoBrowserStatus', message);
  hilog.info(0x0000, 'CalmGuardAuto', '%{public}s', message);
}

function safeScreen(): boolean {
  try { return power.isActive() && !screenLock.isLocked(); } catch { return false; }
}

function closeEpisode(): void {
  const old = episode;
  episode = undefined;
  if (!old) return;
  clearTimeout(old.timer);
  releasePresence(old, false);
  warningHost.endIncident('scam', old.incident(), old.generation);
}

function cutoff(e: BrowserEpisode): number {
  return e.preparingUntil || e.deadline;
}

function current(e: BrowserEpisode): boolean {
  return episode === e && started && autoBrowserEnabled() && autoBrowserGeneration() === e.generation &&
    clock.getUptime(clock.TimeType.STARTUP) < cutoff(e) && safeScreen();
}

function fresh(e: BrowserEpisode): boolean {
  return clock.getUptime(clock.TimeType.STARTUP) < e.deadline;
}

function armExpiry(e: BrowserEpisode): void {
  clearTimeout(e.timer);
  const now = clock.getUptime(clock.TimeType.STARTUP);
  const until = cutoff(e);
  e.timer = setTimeout(() => {
    if (episode === e && cutoff(e) === until) closeEpisode();
  }, Math.max(0, until - now));
}

function releasePresence(e: BrowserEpisode, present: boolean): void {
  const pending = e.waitForPresence;
  e.waitForPresence = undefined;
  if (pending) pending(present);
}

function renew(e: BrowserEpisode): void {
  e.deadline = Math.min(clock.getUptime(clock.TimeType.STARTUP) + LEASE_MS, e.expires);
  armExpiry(e);
  releasePresence(e, true);
}

function waitUntilFresh(e: BrowserEpisode): Promise<boolean> {
  if (!current(e)) return Promise.resolve(false);
  if (fresh(e)) return Promise.resolve(true);
  // Display and input readiness are sequential. Only a new heartbeat or revocation can finish this wait.
  return new Promise<boolean>((resolve) => { e.waitForPresence = resolve; });
}

async function canShow(e: BrowserEpisode, confirmForeground: () => Promise<boolean>): Promise<boolean> {
  if (!(await waitUntilFresh(e)) || !(await confirmForeground())) return false;
  return current(e) && fresh(e);
}

async function confirmInput(e: BrowserEpisode, acknowledged: boolean): Promise<boolean> {
  if (!(await waitUntilFresh(e)) || !current(e) || !fresh(e)) return false;
  if (acknowledged) {
    e.preparingUntil = 0;
    armExpiry(e);
  }
  return true;
}

function ready(revision: string): void {
  if (seen.has(revision)) return;
  closeEpisode();
  const host = systemContext;
  if (!host || !started || !autoBrowserEnabled() || !safeScreen()) return;
  seen.add(revision);
  if (seen.size > 64) seen.delete(Array.from(seen)[0]);
  const e = new BrowserEpisode(revision, host);
  episode = e;
  renew(e);
  const params: Record<string, Object> = {};
  params['revision'] = revision;
  params['challenge'] = e.challenge;
  params['generation'] = e.generation;
  try {
    const message: events.CommonEventPublishData = { bundleName: BROWSER_PEER, parameters: params };
    events.publish(PREFIX + 'challenge', message, (error: BusinessError) => {
      if (error && error.code && episode === e) { closeEpisode(); report('Browser challenge could not be delivered.'); }
    });
    report('Checking the current supported browser page.');
  } catch {
    closeEpisode();
    report('Browser challenge unavailable.');
  }
}

function receive(data: events.CommonEventData, confirmForeground: () => Promise<boolean>): void {
  if (!autoBrowserEnabled() || !started) { closeEpisode(); return; }
  const p = data.parameters as Record<string, Object>;
  if (!p || typeof p['revision'] !== 'string') return;
  const revision = p['revision'] as string;
  if (!/^[0-9a-f]{32}$/.test(revision)) return;
  if (data.event === PREFIX + 'ready') {
    if (hasBrowserEventFields(p, BROWSER_REVISION_FIELDS)) ready(revision);
    return;
  }
  const e = episode;
  if (!e || e.revision !== revision) return;
  if (data.event === PREFIX + 'invalid') {
    if (hasBrowserEventFields(p, BROWSER_REVISION_FIELDS)) closeEpisode();
    return;
  }
  if (p['challenge'] !== e.challenge || p['generation'] !== e.generation) return;
  if (!current(e)) { closeEpisode(); return; }
  if (data.event === PREFIX + 'visible') {
    if (e.answered && hasBrowserEventFields(p, BROWSER_SESSION_FIELDS)) renew(e);
    return;
  }
  if (data.event !== PREFIX + 'result' || e.answered || !hasBrowserEventFields(p, RESULT_FIELDS)) return;
  const o = new ObservationV1();
  for (const field of CUE_FIELDS) {
    const flag = p[field];
    if (flag !== 'yes' && flag !== 'no') return;
    o.facts[field] = flag as string;
  }
  e.answered = true;
  renew(e);
  o.feature = 'scam';
  o.origin = 'native';
  o.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro';
  o.incidentId = e.incident();
  o.generation = e.generation;
  o.atMs = clock.getUptime(clock.TimeType.STARTUP);
  o.facts['method'] = 'text';
  o.facts['nativeWarning'] = 'unknown';
  if (!refreshBrowserOwnerProfile(e.host)) { closeEpisode(); return; }
  const decision = ownerDecision(o, false, true);
  if (decision.kind !== 'warning') {
    report('Supported browser page checked automatically. No warning.');
    closeEpisode();
    return;
  }
  // Layout has a fixed budget. The grace authorizes preparation only, not a stale display or input.
  e.preparingUntil = Math.min(clock.getUptime(clock.TimeType.STARTUP) + PREPARATION_MS, e.expires);
  armExpiry(e);
  report('Supported browser page checked automatically. Warning requested.');
  warningHost.presentBrowserDecision(e.host, decision, (): boolean => current(e),
    async (choice: string): Promise<string> => choice === 'verifySeparately' ? SAFE_NEXT_STEP : 'Warning dismissed.',
    (): void => { if (episode === e) closeEpisode(); }, () => canShow(e, confirmForeground),
    (acknowledged: boolean) => confirmInput(e, acknowledged));
}

function release(sub: events.CommonEventSubscriber): void {
  try { events.unsubscribe(sub, () => {}); } catch { /* Service already disconnected. */ }
}

function disconnect(): void {
  started = false;
  run++;
  closeEpisode();
  seen.clear();
  for (const sub of subscriptions) release(sub);
  subscriptions = [];
}

export function stopAutoBrowser(): void {
  systemContext = undefined;
  disconnect();
}

export async function startAutoBrowser(host: common.Context, confirmForeground: () => Promise<boolean>,
    confirmConsent: () => boolean): Promise<void> {
  if (!autoBrowserEnabled()) return;
  if (started) return;
  systemContext = host;
  started = true;
  const token = ++run;
  try {
    // OS-reserved lock/off signals can invalidate even when the peer dies before sending invalid.
    const lockFilter: events.CommonEventSubscribeInfo = { events: ['usual.event.SCREEN_OFF', 'usual.event.SCREEN_LOCKED'] };
    const lock = await events.createSubscriber(lockFilter);
    if (!started || token !== run) { release(lock); return; }
    subscriptions.push(lock);
    events.subscribe(lock, (error: BusinessError, data: events.CommonEventData) => {
      if (token !== run) return;
      if ((error && error.code) || !data || data.event === 'usual.event.SCREEN_OFF' || data.event === 'usual.event.SCREEN_LOCKED') closeEpisode();
    });
    const peerFilter: events.CommonEventSubscribeInfo = { events: [PREFIX + 'ready', PREFIX + 'invalid', PREFIX + 'result',
      PREFIX + 'visible'], publisherBundleName: BROWSER_PEER };
    const peer = await events.createSubscriber(peerFilter);
    if (!started || token !== run) { release(peer); return; }
    subscriptions.push(peer);
    events.subscribe(peer, (error: BusinessError, data: events.CommonEventData) => {
      if (token !== run) return;
      if ((error && error.code) || !data) { closeEpisode(); return; }
      if (confirmConsent()) receive(data, confirmForeground);
    });
    report('Automatic checks are listening for the supported browser.');
  } catch {
    if (token === run) {
      disconnect();
      report('Automatic browser checks unavailable. You can still check shared or pasted text.');
    }
  }
}
