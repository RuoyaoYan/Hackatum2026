import connection from '@ohos.net.connection';
import wifiManager from '@ohos.wifiManager';
import systemDateTime from '@ohos.systemDateTime';
import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';
import util from '@ohos.util';
import deviceInfo from '@ohos.deviceInfo';
import { DecideOptions, DecisionV1, evaluate, ObservationV1, OwnerProfile, RoutineRow } from '../integrated/CalmGuardModel';
import { ownerDecision, refreshWifiRoutine, forgetWifiRoutine, learnOwnerWifiVisit } from './OwnerModel';
import type { Flag, Transport } from './WifiVisits';
import { timeBand, WifiVisits } from './WifiVisits';

export interface WifiCheck {
  incidentId: string;
  generation: number;
  atMs: number;
  warning: boolean;
  status: string;
  score: number;
  reason: string;
  decision: DecisionV1;
}

interface NetworkReading {
  transport: Transport;
  radio: Flag;
  atMs: number;
  source?: string;
}

function monotonicMs(): number {
  try {
    return systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
  } catch {
    return -1;
  }
}

function radioState(): Flag {
  try {
    return wifiManager.isWifiActive() ? 'yes' : 'no';
  } catch {
    return 'unknown';
  }
}

function classify(bearers: connection.NetBearType[]): Transport {
  if (bearers.length === 1 && bearers[0] === connection.NetBearType.BEARER_CELLULAR) return 'cellular';
  if (bearers.length === 1 && bearers[0] === connection.NetBearType.BEARER_WIFI) return 'wifi';
  return 'unknown';
}

async function readNetwork(): Promise<NetworkReading> {
  const started = monotonicMs();
  let transport: Transport = 'unknown';
  let radio: Flag = 'unknown';
  try {
    const network = await connection.getDefaultNet();
    if (network.netId > 0) {
      const capabilities = await connection.getNetCapabilities(network);
      transport = classify(capabilities.bearerTypes);
    }
    radio = radioState();
    const current = await connection.getDefaultNet();
    if (current.netId !== network.netId || radio !== radioState()) {
      transport = 'unknown';
      radio = 'unknown';
    }
  } catch {
    transport = 'unknown';
    radio = radioState();
  }
  const now = monotonicMs();
  if (started < 0 || now < started || now - started > 2000) {
    return { transport: 'unknown', radio: 'unknown', atMs: Math.max(0, now) };
  }
  return { transport: transport, radio: radio, atMs: now };
}

let stopObservation: (() => void) | undefined;

export function cancelWifiObservation(): void {
  if (stopObservation) stopObservation();
}

// The default-network listener is armed only for this owner-initiated check. A cancellation
// or timeout releases it even if registration completes after the foreground session ends.
function observeDefaultNetwork(): Promise<NetworkReading> {
  cancelWifiObservation();
  return new Promise<NetworkReading>((resolve) => {
    let listener: connection.NetConnection | undefined;
    let registered = false;
    let done = false;
    let timer = -1;
    const unregister = (): void => {
      if (!registered || !listener) return;
      registered = false;
      try { listener.unregister(() => {}); } catch { /* Already removed or service unavailable. */ }
    };
    const finish = (source: string, transport: Transport, radio: Flag): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stopObservation = undefined;
      unregister();
      const now = monotonicMs();
      resolve({ transport: now < 0 ? 'unknown' : transport, radio: radio, atMs: Math.max(0, now), source: source });
    };
    const fromEvent = (label: string, handle: connection.NetHandle, capabilities?: connection.NetCapabilities): void => {
      if (done) return;
      try {
        if (handle.netId <= 0 || connection.getDefaultNetSync().netId !== handle.netId) return;
        const current = classify(connection.getNetCapabilitiesSync(handle).bearerTypes);
        const observed = capabilities ? classify(capabilities.bearerTypes) : current;
        finish(label, observed === current ? observed : 'unknown', radioState());
      } catch {
        finish('Network event could not be verified. ', 'unknown', 'unknown');
      }
    };
    stopObservation = (): void => finish('Network check cancelled. ', 'unknown', 'unknown');
    timer = setTimeout(() => finish('No default-network event within two seconds. ', 'unknown', 'unknown'), 2000);
    try {
      listener = connection.createNetConnection();
      listener.on('netAvailable', (handle: connection.NetHandle) => fromEvent('Network available event. ', handle));
      listener.on('netCapabilitiesChange', (info: connection.NetCapabilityInfo) =>
        fromEvent('Network capabilities event. ', info.netHandle, info.netCap));
      listener.on('netLost', () => finish('Network lost event. ', 'unknown', radioState()));
      listener.on('netUnavailable', () => finish('Network unavailable event. ', 'unknown', radioState()));
      listener.register((error) => {
        if (error && error.code !== 0) {
          finish('Network listener unavailable. ', 'unknown', 'unknown');
          return;
        }
        registered = true;
        if (done) unregister();
      });
    } catch {
      finish('Network listener unavailable. ', 'unknown', 'unknown');
    }
  });
}

function store(context: common.UIAbilityContext): preferences.Preferences {
  return preferences.getPreferencesSync(context, { name: 'calmguard_wifi' });
}

function loadVisits(context: common.UIAbilityContext): WifiVisits {
  const db = store(context);
  const raw = db.getSync('place_v1', [0, 0, 0, 0, 0, 0]);
  if (!Array.isArray(raw)) throw new Error('Unreadable saved place.');
  const visits = WifiVisits.decode(raw as number[]);
  const token = db.getSync('token_v1', '');
  visits.saved = typeof token === 'string' && /^ctx-[0-9a-f]{16}$/.test(token);
  return visits;
}

function saveVisits(context: common.UIAbilityContext, visits: WifiVisits): void {
  const db = store(context);
  const previous = db.getSync('place_v1', [0, 0, 0, 0, 0, 0]);
  const oldToken = db.getSync('token_v1', '');
  const token = visits.hasPlace() ?
    (typeof oldToken === 'string' && oldToken.length > 0 ? oldToken : 'ctx-' + util.generateRandomUUID().replace(/-/g, '').slice(0, 16)) : '';
  db.putSync('place_v1', visits.encode());
  db.putSync('token_v1', token);
  try {
    db.flushSync();
  } catch {
    db.putSync('place_v1', previous);
    db.putSync('token_v1', oldToken);
    throw new Error('Could not save Wi-Fi visits.');
  }
}

function result(generation: number, incidentId: string, reading: NetworkReading,
    bucket: string | null, band: string, declined: boolean, uses: number, status: string, fixture: boolean,
    revalidate: boolean = false): WifiCheck {
  // The owner initiated this check. A disabled Wi-Fi radio cannot currently reconnect.
  // An enabled radio without affirmative fresh known-network evidence stays quiet.
  const observation = new ObservationV1();
  observation.generation = generation;
  observation.incidentId = incidentId;
  observation.feature = 'wifi';
  observation.origin = fixture ? 'fixture' : 'native';
  observation.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro';
  observation.atMs = reading.atMs;
  observation.context.bucketId = bucket;
  observation.context.localTimeBand = band;
  observation.facts['transport'] = reading.transport;
  observation.facts['wifiOn'] = reading.radio;
  observation.facts['freshKnownNetwork'] = 'unknown';
  observation.facts['savedPlaceMatch'] = bucket !== null ? 'yes' : 'unknown';
  observation.facts['phoneInUse'] = 'yes';
  observation.facts['osReconnecting'] = reading.radio === 'no' ? 'no' : 'unknown';
  observation.facts['declinedThisVisit'] = declined ? 'yes' : 'no';
  let decision: DecisionV1;
  if (fixture) {
    const profile = new OwnerProfile();
    const row = new RoutineRow();
    row.feature = 'wifi';
    row.bucketId = bucket;
    row.localTimeBand = band;
    row.verifiedUses = uses;
    profile.routines.push(row);
    decision = evaluate(observation, profile, new DecideOptions()).decision;
  } else {
    refreshWifiRoutine(observation, uses);
    decision = ownerDecision(observation, revalidate);
  }
  return {
    generation: generation, incidentId: incidentId, atMs: reading.atMs, warning: decision.kind === 'warning',
    score: decision.score, reason: decision.reasons[0], status: status, decision: decision
  };
}

function networkStatus(reading: NetworkReading): string {
  const radio = reading.radio === 'yes' ? 'on' : reading.radio === 'no' ? 'off' : 'unknown';
  return 'Default network is ' + (reading.transport === 'wifi' ? 'Wi-Fi' : reading.transport) + '. Wi-Fi radio is ' + radio + '. ';
}

export async function recordWifiVisit(context: common.UIAbilityContext, stillCurrent: () => boolean): Promise<string> {
  const reading = await readNetwork();
  if (!stillCurrent()) return 'Visit cancelled.';
  const visits = loadVisits(context);
  const before = visits.counted;
  const band = timeBand(new Date().getHours());
  const message = visits.record(reading.transport, reading.radio, band);
  if (visits.counted !== before) {
    saveVisits(context, visits);
    const token = store(context).getSync('token_v1', '');
    if (typeof token === 'string' && /^ctx-[0-9a-f]{16}$/.test(token)) {
      learnOwnerWifiVisit(token, ['morning', 'afternoon', 'evening', 'night'][band], visits.counts[band]);
    }
  }
  return message;
}

export async function leaveSavedPlace(context: common.UIAbilityContext, stillCurrent: () => boolean): Promise<string> {
  const reading = await readNetwork();
  if (!stillCurrent()) return 'Visit change cancelled.';
  const visits = loadVisits(context);
  const changed = visits.counted || visits.declined;
  const message = visits.leave(reading.transport);
  if (changed && !visits.counted && !visits.declined) saveVisits(context, visits);
  return message;
}

export async function forgetSavedPlace(context: common.UIAbilityContext): Promise<string> {
  saveVisits(context, new WifiVisits());
  forgetWifiRoutine();
  return 'Forgot the saved place and all its Wi-Fi visits.';
}

export function resetWifiLearning(context: common.UIAbilityContext): void {
  const visits = loadVisits(context);
  visits.counts = [0, 0, 0, 0];
  visits.declined = false;
  // Keep the last visit's deduplication flag and the independently stored place token.
  saveVisits(context, visits);
}

export async function declineWifiVisit(context: common.UIAbilityContext): Promise<string> {
  const visits = loadVisits(context);
  if (visits.hasPlace()) {
    visits.declined = true;
    saveVisits(context, visits);
  }
  return 'Kept mobile data for this visit.';
}

export async function readOwnerWifiCheck(context: common.UIAbilityContext, generation: number, incidentId: string,
    revalidate: boolean = false): Promise<WifiCheck> {
  const reading = await observeDefaultNetwork();
  const visits = loadVisits(context);
  const bandIndex = timeBand(new Date().getHours());
  const uses = visits.counts[bandIndex];
  const band = ['morning', 'afternoon', 'evening', 'night'][bandIndex];
  const token = store(context).getSync('token_v1', '');
  const bucket = visits.hasPlace() && typeof token === 'string' && /^ctx-[0-9a-f]{16}$/.test(token) ? token : null;
  let detail = 'You confirmed this place. ' + uses + ' Wi-Fi visits in this time band.';
  if (!visits.hasPlace()) {
    detail = 'Save a Wi-Fi visit at your chosen place first.';
  } else if (visits.declined) {
    detail = 'You chose mobile data for this visit.';
  } else if (uses < 2) {
    detail += ' Two separate visits are needed.';
  }
  return result(generation, incidentId, reading, bucket, band, visits.declined, uses,
    (reading.source ?? '') + networkStatus(reading) + detail, false, revalidate);
}

export function readFixtureWifiCheck(generation: number, incidentId: string): WifiCheck {
  const now = monotonicMs();
  const reading: NetworkReading = { transport: now < 0 ? 'unknown' : 'cellular', radio: 'no', atMs: Math.max(0, now) };
  return result(generation, incidentId, reading, 'ctx-0000000000000001', 'morning', false, 4,
    'Demo only. Cellular, Wi-Fi off, saved place, routine and visit conditions are simulated.', true);
}
