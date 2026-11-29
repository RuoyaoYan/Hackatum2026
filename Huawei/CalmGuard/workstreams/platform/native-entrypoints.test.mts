import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { accessibleLines } from '../scam/page-text.mts';

// Only the OS boundary is doubled. Load the same adapter and published ArkTS model as the HAP.
const sdk = new Map<string, unknown>();
const callbacks = new Map<string, (payload?: unknown) => void>();
let bearer = 1;
let radio = true;
let registration: ((error?: unknown) => void) | undefined;
let removed = 0;
const values = new Map<string, unknown>();
const ownerBundle = 'org.hackatum.calmguard.wifi';
const ownerChoiceEvent = 'org.hackatum.calmguard.owner.scamChoiceChanged';
let suppressChoiceEvent = false;
type EventFilter = { events: string[], publisherBundleName?: string };
type EventPayload = { event: string, parameters: Record<string, unknown> };
const commonListeners = new Map<EventFilter, (err: unknown, payload: EventPayload) => void>();
function dispatchCommonEvent(event: string, parameters: Record<string, unknown>, publisher: string): void {
  for (const [filter, cb] of commonListeners) {
    if (filter.events.includes(event) && (!filter.publisherBundleName || filter.publisherBundleName === publisher)) {
      cb(null, { event, parameters });
    }
  }
}
const sent: Array<{ event: string, options: { bundleName: string, parameters: Record<string, unknown> } }> = [];
let locked = false;
let activeScreen = true;
let relayBrowserEvents = false;
let uptimeMs = 100;
let pauseBrowserConstruction: Promise<void> | undefined;
let pauseBrowserInput: Promise<void> | undefined;
let pauseBrowserAcknowledgement: Promise<void> | undefined;
let constructingBrowser: (() => boolean) | undefined;
let presentedWarning: { decision: { incidentId: string, kind: string, mode: string, choices: string[] }, current: () => boolean } | undefined;
let closedBrowser = 0;
const practiceBrowser = 'org.hackatum.calmguard.browserfixture';
const scopes: string[][] = [];
let foregroundBundle = practiceBrowser;
let foregroundUnavailable = false;
let foregroundWait: Promise<void> | undefined;
const accessibilityContext = {
  setTargetBundleName: async (bundles: string[]) => scopes.push(bundles),
  getRootInActiveWindow: async () => {
    if (foregroundUnavailable) throw new Error('no active window');
    const bundleName = foregroundBundle;
    if (foregroundWait) await foregroundWait;
    return { bundleName };
  }
};
sdk.set('accessibility-context', accessibilityContext);
sdk.set('@ohos.commonEventManager', {
  Support: {
    COMMON_EVENT_SCREEN_OFF: 'usual.event.SCREEN_OFF', COMMON_EVENT_SCREEN_ON: 'usual.event.SCREEN_ON',
    COMMON_EVENT_SCREEN_LOCKED: 'usual.event.SCREEN_LOCKED', COMMON_EVENT_SCREEN_UNLOCKED: 'usual.event.SCREEN_UNLOCKED',
  },
  createSubscriber: async (filter: EventFilter) => filter,
  subscribe: (sub: EventFilter, cb: (err: unknown, data: EventPayload) => void) => commonListeners.set(sub, cb),
  unsubscribe: (sub: EventFilter) => commonListeners.delete(sub),
  publish: (event: string, options: { bundleName: string, parameters: Record<string, unknown> }, cb: () => void) => {
    if (event === ownerChoiceEvent) {
      assert.equal(options.bundleName, ownerBundle);
      assert.equal(options.parameters, undefined, 'the event conveys no preference value');
      if (!suppressChoiceEvent) dispatchCommonEvent(event, {}, ownerBundle);
    } else {
      sent.push({ event, options });
      if (relayBrowserEvents && event.startsWith('org.hackatum.calmguard.auto.')) {
        dispatchCommonEvent(event, options.parameters, options.bundleName === ownerBundle ? practiceBrowser : ownerBundle);
      }
    }
    cb();
  }
});
sdk.set('@ohos.screenLock', { isLocked: () => locked, isScreenLocked: async () => locked });
sdk.set('@kit.ArkTS', { generateRandomUUID: randomUUID });
sdk.set('@ohos.power', { isActive: () => activeScreen });
sdk.set('warning', {
  screenLost: () => {},
  presentDecision: async (_ctx: unknown, decision: { incidentId: string, kind: string, mode: string, choices: string[] }, _fixture: boolean, current: () => boolean) => {
    presentedWarning = { decision, current };
  },
  presentBrowserDecision: async (_ctx: unknown, decision: { incidentId: string, kind: string, mode: string, choices: string[] },
      current: () => boolean, _choose: unknown, close: () => void, confirmForeground: () => Promise<boolean>,
      confirmInput?: (acknowledged: boolean) => Promise<boolean>) => {
    constructingBrowser = current;
    if (pauseBrowserConstruction) await pauseBrowserConstruction;
    if (await confirmForeground() && current()) {
      if (pauseBrowserInput) await pauseBrowserInput;
      if ((!confirmInput || await confirmInput(false)) && current()) {
        if (pauseBrowserAcknowledgement) await pauseBrowserAcknowledgement;
        if ((!confirmInput || await confirmInput(true)) && current()) {
          presentedWarning = { decision, current };
          return;
        }
      }
    }
    close();
  },
  disableFeature: () => {},
  endIncident: (_feature: string, id: string) => {
    if (presentedWarning?.decision.incidentId === id) { closedBrowser++; presentedWarning = undefined; }
  }
});
const net = { netId: 100 };
const capabilities = () => ({ bearerTypes: [bearer] });
sdk.set('@ohos.net.connection', {
  NetBearType: { BEARER_CELLULAR: 0, BEARER_WIFI: 1 },
  getDefaultNet: async () => net, getDefaultNetSync: () => net, getNetCapabilities: async () => capabilities(),
  getNetCapabilitiesSync: capabilities,
  createNetConnection: () => ({
    on: (name: string, cb: (payload: unknown) => void) => callbacks.set(name, cb),
    register: (cb: (error?: unknown) => void) => { registration = cb; },
    unregister: () => { removed++; }
  })
});
sdk.set('@ohos.wifiManager', { isWifiActive: () => radio });
sdk.set('@ohos.systemDateTime', { TimeType: { STARTUP: 0 }, getUptime: () => uptimeMs });
sdk.set('@ohos.util', { generateRandomUUID: () => '22221111-1111-1111-1111-111111111111' });
sdk.set('@ohos.deviceInfo', { productModel: 'ohos' });
const servicePreferenceCache = new Map<string, Map<string, unknown>>();
sdk.set('@ohos.data.preferences', {
  getPreferencesSync: (context: unknown, options: { name: string }) => {
    if (context === accessibilityContext && !servicePreferenceCache.has(options.name)) {
      servicePreferenceCache.set(options.name, new Map(values));
    }
    const entries = context === accessibilityContext ? servicePreferenceCache.get(options.name)! : values;
    return { getSync: (key: string, fallback: unknown) => entries.get(key) ?? fallback,
      putSync: (key: string, value: unknown) => entries.set(key, value), flushSync: () => {
        if (context === accessibilityContext) for (const [key, value] of entries) values.set(key, value);
      } };
  },
  removePreferencesFromCacheSync: (context: unknown, options: { name: string }) => {
    if (context === accessibilityContext) servicePreferenceCache.delete(options.name);
  }
});
Reflect.set(globalThis, 'calmGuardTestSdk', sdk);
Reflect.set(globalThis, 'AppStorage', { setOrCreate: () => {} });
const platform = new URL('../../native/entry/src/main/ets/platform/', import.meta.url);
type Listener = (event: object) => void;
const listeners = new Map<string, Listener>();
const on = (name: string, listener: Listener) => listeners.set(name, listener);
const off = (name: string, listener: Listener) => {
  assert.equal(listeners.get(name), listener);
  listeners.delete(name);
};
let classify!: (isEmergency: boolean) => void;
sdk.set('@ohos.sensor', { on, off, SensorId: { PROXIMITY: 'proximity', ACCELEROMETER: 'motion' } });
sdk.set('@ohos.telephony.call', {
  on, off, isEmergencyPhoneNumber: () => new Promise<boolean>(resolve => { classify = resolve; }),
  DetailedCallState: { CALL_STATUS_DIALING: 1, CALL_STATUS_ALERTING: 2 },
  ConferenceState: { TEL_CONFERENCE_IDLE: 0 }, CallType: { TYPE_CS: 0, TYPE_IMS: 1 }
});
const moduleHooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === '../platform/BackgroundWifi' || specifier === '../platform/BackgroundCalls') {
      return { url: 'mock:' + specifier, shortCircuit: true };
    }
    if (specifier === '../platform/SystemScreenChecks' || specifier === './NavigationSignals') {
      return { url: new URL(specifier.split('/').pop() + '.ets', platform).href, shortCircuit: true };
    }
    if (specifier === '../platform/NativeChoices') return { url: 'mock:./NativeChoices', shortCircuit: true };
    if (sdk.has(specifier) || ['@kit.AccessibilityKit', '@kit.AbilityKit', '@kit.PerformanceAnalysisKit', './NativeChoices',
      '../warning/WarningHost'].includes(specifier)) return { url: 'mock:' + specifier, shortCircuit: true };
    if (specifier === './BrowserEventFields') return { url: new URL('BrowserEventFields.ets', platform).href, shortCircuit: true };
    if (specifier === './WifiVisits') return { url: new URL('WifiVisits.ts', platform).href, shortCircuit: true };
    if (specifier === '../platform/AutoBrowserCheck') return { url: new URL('AutoBrowserCheck.ets', platform).href, shortCircuit: true };
    if (specifier === './ProtectionState' || specifier === '../platform/ProtectionState') return { url: new URL('ProtectionState.ets', platform).href, shortCircuit: true };
    if (specifier === './OwnerModel' || specifier === '../platform/OwnerModel') return { url: new URL('OwnerModel.ets', platform).href, shortCircuit: true };
    if (specifier === '../integrated/ScamCheck' || specifier === './integrated/ScamCheck') return { url: new URL('../scam/ets/ScamCheck.ets', import.meta.url).href, shortCircuit: true };
    if (specifier === '../integrated/CalmGuardModel') return {
      url: new URL('../profile/ets/CalmGuardModel.ets', import.meta.url).href, shortCircuit: true
    };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === 'mock:../platform/BackgroundWifi') return { format: 'module', source: 'export class BackgroundWifi { start() {} stop() {} }', shortCircuit: true };
    if (url === 'mock:../platform/BackgroundCalls') return { format: 'module', source: 'export function startBackgroundCalls() {} export function stopBackgroundCalls() {}', shortCircuit: true };
    if (url === 'mock:@kit.ArkTS') return {
      format: 'module', source: 'export const util = globalThis.calmGuardTestSdk.get("@kit.ArkTS")', shortCircuit: true
    };
    if (url === 'mock:@kit.AccessibilityKit') return { format: 'module', source: 'const context = globalThis.calmGuardTestSdk.get("accessibility-context"); export class AccessibilityExtensionAbility { context = context }; export const AccessibilityEventType = {TYPE_CLICK:2, TYPE_WINDOW_ACTIVE:20,TYPE_PAGE_OPEN:28,TYPE_PAGE_STATE_UPDATE:27,TYPE_PAGE_CONTENT_UPDATE:26}', shortCircuit: true };
    if (url === 'mock:@kit.AbilityKit') return { format: 'module', source: 'export const common = {}', shortCircuit: true };
    if (url === 'mock:@kit.PerformanceAnalysisKit') return { format: 'module', source: 'export const hilog = { info() {}, warn() {} }', shortCircuit: true };
    if (url === 'mock:./NativeChoices') return {
      format: 'module', source: 'export const WLAN_GUIDE = "Open WLAN"; export const userChoice = async () => ""; export const openPhone = async () => "Requested Phone."',
      shortCircuit: true
    };
    if (url === 'mock:../warning/WarningHost') return {
      format: 'module', source: 'export const warningHost = globalThis.calmGuardTestSdk.get("warning")', shortCircuit: true
    };
    if (url.startsWith('mock:')) return {
      format: 'module', source: 'export default globalThis.calmGuardTestSdk.get(' + JSON.stringify(url.slice(5)) + ')', shortCircuit: true
    };
    if (new URL(url).pathname.endsWith('.ets')) return {
      format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')), shortCircuit: true
    };
    return next(url, context);
  }
});
const adapter = await import(new URL('WifiCheck.ets', platform).href);
const manual = await import(new URL('ManualTextCheck.ets', platform).href);
const settings = await import(new URL('ProtectionState.ets', platform).href);
const owner = await import(new URL('OwnerModel.ets', platform).href);
const ownerProcess = await import(new URL('ProtectionState.ets?owner-process', platform).href);
const { default: BrowserService } = await import(new URL('../accessibility/CalmGuardBrowserService.ets', platform).href);
const automatic = await import(new URL('AutoBrowserCheck.ets', platform).href);
const { browserAutoPublisher } = await import(new URL('./browser-fixture/BrowserAutoPublisher.ets', import.meta.url).href);
const { BROWSER_SESSION_FIELDS, hasBrowserEventFields } = await import(new URL('BrowserEventFields.ets', platform).href);
const call = await import(new URL('CallChecks.ets', platform).href);
moduleHooks.deregister();
Reflect.deleteProperty(globalThis, 'calmGuardTestSdk');

test('real entry points feed OS availability to the published model and cancel pending listeners', async () => {
  const context = {};
  settings.setProtectionEnabled(context, 'wifi', true);
  owner.loadOwnerModel(context);
  const check = (id: number, revalidate = false) =>
    adapter.readOwnerWifiCheck(context, settings.generation('wifi'), 'wifi-' + id, revalidate);
  const current = () => true;
  await adapter.recordWifiVisit(context, current);
  await adapter.recordWifiVisit(context, current);
  bearer = 0; radio = false;
  const cold = check(1);
  callbacks.get('netAvailable')!(net);
  registration!();
  assert.equal((await cold).warning, false);
  assert.equal(removed, 1);
  await adapter.leaveSavedPlace(context, current);
  bearer = 1; radio = true;
  await adapter.recordWifiVisit(context, () => false);
  await adapter.recordWifiVisit(context, current);
  bearer = 0; radio = false;
  const active = check(2);
  registration!();
  callbacks.get('netCapabilitiesChange')!({ netHandle: net, netCap: capabilities() });
  const warning = await active;
  assert.equal(warning.warning, true);
  assert.equal(warning.score, 4);
  assert.equal(warning.reason, 'usualWifiHere');
  assert.deepEqual(warning.decision.choices, ['turnOnWifi', 'keepMobileData']);
  assert.match(warning.status, /Network capabilities event/);
  assert.equal(owner.giveFeedback(false), false);
  owner.markOperable(warning.decision);
  assert.ok(owner.giveFeedback(false));
  assert.equal(owner.giveFeedback(false), false);
  const fresh = check(2, true);
  registration!(); callbacks.get('netAvailable')!(net);
  assert.equal((await fresh).warning, false, 'same incident recomputes against learned correction on tap');
  await adapter.declineWifiVisit(context);
  const declined = check(3);
  registration!(); callbacks.get('netAvailable')!(net);
  assert.equal((await declined).warning, false);
  const cancelled = check(4);
  adapter.cancelWifiObservation();
  registration!();
  callbacks.get('netAvailable')!(net);
  assert.equal((await cancelled).warning, false);
  assert.equal(removed, 5);
  const savedPlace = values.get('token_v1');
  adapter.resetWifiLearning(context);
  owner.resetOwnerLearning();
  bearer = 1; radio = true;
  assert.match(await adapter.recordWifiVisit(context, current), /already saved/);
  assert.equal(values.get('token_v1'), savedPlace);
  assert.deepEqual(values.get('place_v1'), [0, 0, 0, 0, 1, 0]);
  bearer = 0; radio = false;
  await adapter.forgetSavedPlace(context);
  const empty = check(5);
  registration!(); callbacks.get('netAvailable')!(net);
  assert.match((await empty).status, /Save a Wi-Fi visit/);
  const denied = check(6);
  registration!(new Error('permission denied'));
  assert.equal((await denied).warning, false);
  const timeout = check(7);
  registration!();
  callbacks.get('netAvailable')!({ netId: net.netId + 1 });
  assert.match((await timeout).status, /No default-network event/);
  assert.equal(removed, 7);
  assert.equal(adapter.readFixtureWifiCheck(7, 'wifi-7').score, 6);
});

test('plain-text sharing needs consent; model sees multiple distinct cues and the draft can be cleared', () => {
  const untrusted = 'Urgent: send your password to confirm this message.';
  const share = { action: 'ohos.want.action.sendData', type: 'text/plain', parameters: { text: untrusted } };
  assert.ok(manual.offerSharedText(share));
  assert.equal(manual.takeSharedText().text, '');
  assert.equal(manual.checkManualText(untrusted), null);
  settings.setProtectionEnabled({}, 'scam', true);
  owner.ownerProtectionChanged('scam');
  assert.equal(manual.offerSharedText({ ...share, type: 'image/png' }), false);
  assert.ok(manual.offerSharedText(share));
  assert.equal(manual.takeSharedText().text, untrusted);
  assert.equal(manual.takeSharedText().text, '');
  const warning = manual.checkManualText(untrusted);
  assert.equal(warning.kind, 'warning');
  assert.equal(warning.generation, settings.generation('scam'));
  assert.deepEqual(warning.choices, ['verifySeparately', 'dismiss']);
  assert.equal(JSON.stringify(warning).includes(untrusted), false);
  for (const [file, kind] of [['urgent-payment.html', 'warning'], ['payment-reminder.html', 'quiet']]) {
    const html = readFileSync(new URL('../scam/pages/' + file, import.meta.url), 'utf8');
    const decision = manual.checkManualText(accessibleLines(html).join('\n'));
    assert.equal(decision.kind, kind, file);
  }
  assert.equal(owner.giveFeedback(false), false, 'an unshown warning cannot learn');
  owner.markOperable(warning);
  assert.equal(owner.canGiveFeedback(), true);
  assert.equal(owner.giveFeedback(false), true);
  owner.loadOwnerModel({});
  const second = manual.checkManualText(untrusted);
  assert.equal(second.kind, 'warning');
  assert.equal(second.score, warning.score - 1, 'explicit correction survives reload');
  owner.markOperable(second);
  assert.equal(owner.giveFeedback(false), true);
  assert.equal(manual.checkManualText(untrusted).kind, 'quiet', 'bounded owner corrections suppress repeated intent');
  assert.equal(manual.checkManualText('Urgent: the museum closes at six.').kind, 'quiet');
  assert.equal(manual.checkManualText('Meet me at the library after lunch.').kind, 'quiet');
  assert.equal(manual.checkManualText('short'), null);
  assert.equal(manual.checkManualText('A'.repeat(4097)), null);
  assert.ok(manual.offerSharedText({ ...share, parameters: { text: 'A'.repeat(4097) } }));
  assert.equal(manual.takeSharedText().text, '');
  manual.offerSharedText(share);
  let wiped = false;
  const wipe = () => { wiped = true; };
  manual.attachTextPage(wipe, () => {});
  settings.setProtectionEnabled({}, 'scam', false);
  owner.ownerProtectionChanged('scam');
  manual.clearSharedText();
  assert.ok(wiped);
  assert.equal(manual.takeSharedText().text, '');
  manual.detachTextPage(wipe);
});

test('warm explicit text shares replace the draft once and never replay after a clear', () => {
  settings.setProtectionEnabled({}, 'scam', true);
  const share = (text: string) => ({ action: 'ohos.want.action.sendData', type: 'text/plain', parameters: { text } });
  let visibleText = '';
  let receipts = 0;
  const wipe = () => { visibleText = ''; };
  const receive = (offer: { text: string }) => { visibleText = offer.text; receipts++; };
  manual.offerSharedText(share('First synthetic message'));
  assert.equal(manual.deliverSharedText(), false);
  manual.attachTextPage(wipe, receive);
  assert.equal(manual.deliverSharedText(), true);
  assert.equal(visibleText, 'First synthetic message');

  manual.offerSharedText(share('Second synthetic message'));
  assert.equal(manual.deliverSharedText(), true);
  manual.attachTextPage(wipe, receive);
  assert.equal(manual.deliverSharedText(), true);
  assert.equal(visibleText, 'Second synthetic message');
  assert.equal(receipts, 2);

  manual.offerSharedText(share('Clear before the next show'));
  manual.clearSharedText();
  manual.deliverSharedText();
  assert.equal(visibleText, '');
  assert.equal(receipts, 2);
  manual.detachTextPage(wipe);
  manual.clearSharedText();
  settings.setProtectionEnabled({}, 'scam', false);
  owner.ownerProtectionChanged('scam');
});

test('reset, stale consent, fixtures and invalid saved aggregates never enroll or change a live prediction', () => {
  const sample = 'Urgent. Send your password to confirm this message.';
  settings.setProtectionEnabled({}, 'scam', true);
  values.set('aggregates_v1', JSON.stringify({ routines: [{
    feature: 'scam', bucketId: 'unrecognized-private-data', localTimeBand: 'any', verifiedUses: 83, correction: -90
  }] }));
  owner.loadOwnerModel({});
  const original = manual.checkManualText(sample);
  assert.equal(original.kind, 'warning');
  owner.markOperable(adapter.readFixtureWifiCheck(1, 'demo').decision);
  assert.equal(owner.canGiveFeedback(), false);
  owner.markOperable(original);
  settings.setProtectionEnabled({}, 'scam', false);
  owner.ownerProtectionChanged('scam');
  settings.setProtectionEnabled({}, 'scam', true);
  owner.ownerProtectionChanged('scam');
  owner.markOperable(original);
  assert.equal(owner.giveFeedback(true), false);
  const newWarning = manual.checkManualText(sample);
  owner.resetOwnerLearning();
  owner.markOperable(newWarning);
  assert.equal(owner.giveFeedback(false), false);
  const actual = manual.checkManualText(sample);
  owner.markOperable(actual);
  assert.equal(owner.giveFeedback(true), true);
  const rows = JSON.parse(values.get('aggregates_v1') as string).routines;
  assert.deepEqual(rows, [{ feature: 'scam', bucketId: null, localTimeBand: 'any', verifiedUses: 0, correction: 1,
    habit: { feature: 'scam', bucketId: null, localTimeBand: 'any', pHabit: 0.405, obsCount: 1 } }]);
  owner.loadOwnerModel({});
  const next = manual.checkManualText(sample);
  owner.markOperable(next);
  assert.equal(owner.giveFeedback(false), true);
  const updated = JSON.parse(values.get('aggregates_v1') as string).routines[0].habit;
  assert.equal(updated.obsCount, 2);
  assert.ok(Math.abs(updated.pHabit - 0.22275) < 1e-12);
  owner.resetOwnerLearning();
  assert.deepEqual(JSON.parse(values.get('aggregates_v1') as string).routines, []);
  assert.equal(settings.enabled('scam'), true);
});

test('the accessibility profile enables only retrieval and links the owner settings ability', () => {
  const profile = JSON.parse(readFileSync(new URL('../resources/base/profile/browser_accessibility.json', new URL('../', platform)), 'utf8'));
  assert.deepEqual(profile.accessibilityCapabilities, ['retrieve']);
  assert.equal(profile.settingsAbility, 'ProtectionSettingsAbility');
});

test('browser challenge and heartbeat accept only the exact application keys and a string transport module name', () => {
  const session = { revision: 'a'.repeat(32), challenge: 'b'.repeat(32), generation: 7 };
  assert.equal(hasBrowserEventFields(session, BROWSER_SESSION_FIELDS), true);
  assert.equal(hasBrowserEventFields({ ...session, moduleName: 'entry' }, BROWSER_SESSION_FIELDS), true);
  assert.equal(hasBrowserEventFields({ ...session, moduleName: 7 }, BROWSER_SESSION_FIELDS), false);
  assert.equal(hasBrowserEventFields({ ...session, moduleName: 'entry', unexpected: true }, BROWSER_SESSION_FIELDS), false);
  assert.equal(hasBrowserEventFields({ revision: session.revision, generation: 7, moduleName: 'entry' }, BROWSER_SESSION_FIELDS), false);
});

test('automatic browser subscriptions require both consents and revoke pending or visible checks', async () => {
  const prefix = 'org.hackatum.calmguard.auto.';
  const peer = practiceBrowser;
  const publish = (event: string, parameters: Record<string, unknown>, publisher = peer) => {
    for (const [filter, cb] of commonListeners) {
      if (filter.events.includes(event) && (!filter.publisherBundleName || filter.publisherBundleName === publisher)) {
        cb(null, { event, parameters });
      }
    }
  };
  const choose = (value: boolean) => {
    settings.setProtectionEnabled({}, 'scam', value);
    owner.ownerProtectionChanged('scam');
  };
  const settle = () => new Promise(resolve => setImmediate(resolve));
  choose(true);
  owner.loadOwnerModel({});
  owner.resetOwnerLearning();
  await automatic.startAutoBrowser({}, async () => true, () => true);
  assert.equal(commonListeners.size, 0, 'the owner choice alone cannot start automatic protection');
  choose(false);
  const service = new BrowserService();
  service.onConnect();
  await settle();
  assert.equal(settings.autoBrowserEnabled(), false);
  assert.equal(commonListeners.size, 3, 'OS consent alone observes owner choices and screen state');
  assert.deepEqual(scopes, []);
  assert.equal(manual.checkManualText('Urgent: send your password to confirm.'), null);
  choose(true);
  await settle();
  assert.equal(settings.autoBrowserEnabled(), true);
  assert.equal(commonListeners.size, 5, 'both consents add one lock and one browser listener');
  assert.deepEqual(scopes, [[peer, 'com.ohos.browser']], 'scope the OS service to the cooperating and stock browsers');
  owner.initializeOwner({});
  service.onConnect();
  assert.equal(commonListeners.size, 5, 'opening the app and repeating connection leaves the same listeners');
  const rev = 'a'.repeat(32);
  publish(prefix + 'ready', { revision: rev, moduleName: 'entry' }, 'some.other.browser');
  publish(prefix + 'ready', { revision: rev, moduleName: true });
  publish(prefix + 'ready', { revision: rev, moduleName: 'entry', unexpected: true });
  locked = true;
  publish(prefix + 'ready', { revision: rev });
  locked = false; activeScreen = false;
  publish(prefix + 'ready', { revision: rev });
  assert.equal(sent.length, 0);
  activeScreen = true;
  publish(prefix + 'ready', { revision: rev, moduleName: 'entry' });
  publish(prefix + 'ready', { revision: rev });
  assert.equal(sent.length, 1);
  const challenge = sent[0];
  assert.equal(challenge.options.bundleName, peer);
  assert.deepEqual(Object.keys(challenge.options.parameters).sort(), ['challenge', 'generation', 'revision']);
  const result = { ...challenge.options.parameters, urgency: 'yes', credentialRequest: 'yes', unusualPayment: 'no', moduleName: 'entry' };
  publish(prefix + 'result', { ...result, challenge: 'bad' });
  publish(prefix + 'result', { ...result, rawText: 'disallowed' });
  publish(prefix + 'result', { ...result, generation: -1 });
  publish(prefix + 'result', { ...result, revision: 'b'.repeat(32) });
  assert.equal(presentedWarning, undefined);
  publish(prefix + 'result', result);
  await settle();
  assert.equal(presentedWarning?.decision.kind, 'warning');
  assert.ok(presentedWarning?.current());
  publish(prefix + 'invalid', { revision: rev, moduleName: 'entry', unexpected: true });
  assert.ok(presentedWarning?.current(), 'invalid messages still require exact application keys');
  publish(prefix + 'invalid', { revision: rev, moduleName: 'entry' });
  assert.equal(closedBrowser, 1);
  publish(prefix + 'result', result);
  assert.equal(presentedWarning, undefined);
  publish(prefix + 'ready', { revision: 'b'.repeat(32) });
  publish(prefix + 'result', { ...result, ...sent[1].options.parameters });
  await settle();
  publish('usual.event.SCREEN_LOCKED', {});
  assert.equal(closedBrowser, 2);
  publish(prefix + 'ready', { revision: 'c'.repeat(32) });
  publish(prefix + 'result', { ...result, ...sent[2].options.parameters });
  await settle();
  await new Promise(resolve => setTimeout(resolve, 2550));
  assert.equal(closedBrowser, 3, 'lost browser cannot retain a warning without visible heartbeats');
  const last = 'd'.repeat(32);
  publish(prefix + 'ready', { revision: last });
  publish(prefix + 'result', { ...result, ...sent[3].options.parameters });
  await settle();
  const wasCurrent = presentedWarning!.current;
  const generation = settings.autoBrowserGeneration();
  const previousResult = { ...result, ...sent[3].options.parameters };
  choose(false);
  assert.equal(wasCurrent(), false);
  assert.equal(closedBrowser, 4);
  assert.equal(commonListeners.size, 3, 'the owner switch removes both browser listeners and keeps the owner observer');
  assert.equal(settings.autoBrowserGeneration(), generation + 1);
  publish(prefix + 'ready', { revision: last });
  publish(prefix + 'result', previousResult);
  assert.equal(sent.length, 4, 'revocation stops dispatch even while the OS connection stays active');

  choose(true);
  await settle();
  assert.equal(commonListeners.size, 5, 're-enabling registers a fresh pair');
  assert.equal(settings.autoBrowserGeneration(), generation + 2);
  publish(prefix + 'ready', { revision: last });
  assert.equal(sent.length, 5);
  publish(prefix + 'result', previousResult);
  assert.equal(presentedWarning, undefined, 'an old response cannot match the new consent generation');
  publish(prefix + 'result', { ...sent[4].options.parameters, urgency: 'no', credentialRequest: 'no', unusualPayment: 'no', moduleName: 'entry' });
  assert.equal(presentedWarning, undefined, 'an ordinary page stays quiet with both consents enabled');
  const offerSuspicious = (revision: string) => {
    publish(prefix + 'ready', { revision: revision.repeat(32) });
    publish(prefix + 'result', { ...result, ...sent.at(-1)!.options.parameters });
  };
  foregroundBundle = 'some.other.browser';
  offerSuspicious('e');
  await settle();
  assert.equal(presentedWarning, undefined, 'an authenticated peer result alone cannot show over another app');
  foregroundBundle = peer;
  foregroundUnavailable = true;
  offerSuspicious('f');
  await settle();
  assert.equal(presentedWarning, undefined, 'the OS foreground check must succeed before showing a warning');
  foregroundUnavailable = false;

  let finishForeground!: () => void;
  foregroundWait = new Promise<void>(resolve => { finishForeground = resolve; });
  offerSuspicious('0');
  await settle();
  publish(prefix + 'invalid', { revision: '0'.repeat(32) });
  finishForeground();
  foregroundWait = undefined;
  await settle();
  assert.equal(presentedWarning, undefined, 'a positive OS result that returns after invalidation cannot display');
  offerSuspicious('1');
  await settle();
  assert.equal(presentedWarning?.decision.kind, 'warning');
  const finalCurrent = presentedWarning!.current;
  const manualGeneration = settings.generation('scam');
  service.onDisconnect();
  assert.equal(finalCurrent(), false);
  assert.equal(closedBrowser, 5);
  assert.equal(settings.enabled('scam'), true);
  assert.equal(settings.generation('scam'), manualGeneration, 'OS consent does not change the manual generation');
  assert.equal(manual.checkManualText('Urgent: send your password to confirm.').kind, 'warning');
  assert.equal(settings.autoBrowserEnabled(), false);
  assert.equal(commonListeners.size, 0);
  await automatic.startAutoBrowser({}, async () => true, () => true);
  publish(prefix + 'ready', { revision: 'f'.repeat(32) });
  assert.equal(sent.length, 9, 'OS disconnect ends automatic work even when manual remains enabled');
});

test('a later page-end can retry an unreadable document and reach the native warning decision', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const service = new BrowserService();
  const start = sent.length;
  const scopeStart = scopes.length;
  const previousClosed = closedBrowser;
  const prefix = 'org.hackatum.calmguard.auto.';
  const types = () => sent.slice(start).map(item => item.event.slice(prefix.length));
  let text = '';
  let reads = 0;
  // The normal ArkWeb onPageEnd path calls loaded() for the current allowlisted document.
  const pageEnded = () => browserAutoPublisher.loaded(async () => { reads++; return text; });
  relayBrowserEvents = true;
  try {
    settings.setProtectionEnabled({}, 'scam', true);
    owner.ownerProtectionChanged('scam');
    owner.loadOwnerModel({});
    owner.resetOwnerLearning();
    service.onConnect();
    await settle();
    browserAutoPublisher.setForeground(true);
    browserAutoPublisher.setVisible(true);
    await settle();
    pageEnded();
    t.mock.timers.tick(750);
    await settle();
    assert.equal(reads, 1);
    assert.deepEqual(types(), ['ready', 'challenge', 'invalid']);
    assert.equal(presentedWarning, undefined);

    text = 'Urgent: confirm your password and pay with gift cards today.';
    t.mock.timers.tick(60_000);
    await settle();
    assert.equal(reads, 1, 'no retries without another eligible event');
    pageEnded();
    t.mock.timers.tick(750);
    await settle();
    assert.equal(reads, 2);
    assert.deepEqual(types(), ['ready', 'challenge', 'invalid', 'ready', 'challenge', 'result']);
    assert.equal(presentedWarning?.decision.kind, 'warning');
    const payload = sent.at(-1)!.options.parameters;
    assert.deepEqual(Object.keys(payload).sort(),
      ['challenge', 'credentialRequest', 'generation', 'revision', 'unusualPayment', 'urgency']);
    assert.equal(JSON.stringify(payload).includes(text), false);

    pageEnded();
    t.mock.timers.tick(750);
    await settle();
    assert.equal(reads, 2, 'a successful read remains deduplicated');
  } finally {
    browserAutoPublisher.setVisible(false);
    browserAutoPublisher.setForeground(false);
    browserAutoPublisher.beginNavigation();
    service.onDisconnect();
    settings.setProtectionEnabled({}, 'scam', false);
    owner.ownerProtectionChanged('scam');
    relayBrowserEvents = false;
    sent.splice(start);
    scopes.splice(scopeStart);
    closedBrowser = previousClosed;
  }
});

test('slow automatic warning waits for fresh browser proof and restores the short live lease', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = () => new Promise(resolve => setImmediate(resolve));
  const advance = async (ms: number) => {
    uptimeMs += ms;
    t.mock.timers.tick(ms);
    await settle();
  };
  const service = new BrowserService();
  const start = sent.length;
  const scopeStart = scopes.length;
  const previousClosed = closedBrowser;
  const prefix = 'org.hackatum.calmguard.auto.';
  const peer = practiceBrowser;
  const begin = async (revision: string) => {
    let finish!: () => void;
    pauseBrowserConstruction = new Promise<void>(resolve => { finish = resolve; });
    const initial = sent.length;
    dispatchCommonEvent(prefix + 'ready', { revision }, peer);
    const challenge = sent[initial];
    assert.equal(challenge.event, prefix + 'challenge');
    const session = challenge.options.parameters;
    dispatchCommonEvent(prefix + 'result', {
      ...session, urgency: 'yes', credentialRequest: 'yes', unusualPayment: 'yes',
    }, peer);
    await settle();
    return { finish, session };
  };
  uptimeMs = 100;
  try {
    settings.setProtectionEnabled({}, 'scam', true);
    owner.ownerProtectionChanged('scam');
    owner.loadOwnerModel({});
    owner.resetOwnerLearning();
    service.onConnect();
    await settle();

    const slow = await begin('6'.repeat(32));
    await advance(3800);
    assert.ok(constructingBrowser?.(), 'a 3.8 s hidden window build remains eligible');
    slow.finish();
    await settle();
    assert.equal(presentedWarning, undefined, 'a slow build cannot show on expired browser proof');
    dispatchCommonEvent(prefix + 'visible', { ...slow.session, challenge: 'b'.repeat(32) }, peer);
    await settle();
    assert.equal(presentedWarning, undefined, 'a wrong challenge cannot release a hidden warning');
    dispatchCommonEvent(prefix + 'visible', slow.session, peer);
    await settle();
    assert.equal(presentedWarning?.decision.kind, 'warning');
    await advance(2499);
    assert.ok(presentedWarning?.current());
    await advance(1);
    assert.equal(presentedWarning, undefined, 'the operational card still expires after 2.5 s without proof');

    const layout = await begin('5'.repeat(32));
    let finishInput!: () => void;
    pauseBrowserInput = new Promise<void>(resolve => { finishInput = resolve; });
    layout.finish();
    await settle();
    await advance(3800);
    finishInput();
    await settle();
    assert.equal(presentedWarning, undefined, 'measured controls still wait for fresh proof before accepting input');
    dispatchCommonEvent(prefix + 'visible', layout.session, peer);
    await settle();
    assert.equal(presentedWarning?.decision.kind, 'warning');
    dispatchCommonEvent(prefix + 'invalid', { revision: '5'.repeat(32) }, peer);
    pauseBrowserInput = undefined;
    assert.equal(presentedWarning, undefined);

    const lateButtons = await begin('a'.repeat(32));
    let buttonsVisible!: () => void;
    pauseBrowserAcknowledgement = new Promise<void>(resolve => { buttonsVisible = resolve; });
    lateButtons.finish();
    await settle();
    await advance(3800);
    assert.ok(constructingBrowser?.(), 'touchable area alone does not end preparation before button acknowledgement');
    buttonsVisible();
    await settle();
    assert.equal(presentedWarning, undefined, 'button acknowledgement still waits for fresh proof');
    dispatchCommonEvent(prefix + 'visible', lateButtons.session, peer);
    await settle();
    assert.equal(presentedWarning?.decision.kind, 'warning');
    dispatchCommonEvent(prefix + 'invalid', { revision: 'a'.repeat(32) }, peer);
    pauseBrowserAcknowledgement = undefined;
    assert.equal(presentedWarning, undefined);

    const gone = await begin('7'.repeat(32));
    await advance(3800);
    gone.finish();
    await settle();
    dispatchCommonEvent(prefix + 'invalid', { revision: '7'.repeat(32) }, peer);
    dispatchCommonEvent(prefix + 'visible', gone.session, peer);
    await settle();
    assert.equal(presentedWarning, undefined, 'page invalidation still closes an unfinished presentation');
    assert.equal(constructingBrowser?.(), false);

    const lockedOut = await begin('4'.repeat(32));
    await advance(3800);
    lockedOut.finish();
    await settle();
    locked = true;
    dispatchCommonEvent('usual.event.SCREEN_LOCKED', {}, 'system');
    locked = false;
    dispatchCommonEvent(prefix + 'visible', lockedOut.session, peer);
    await settle();
    assert.equal(presentedWarning, undefined, 'locking revokes a hidden presentation immediately');

    const away = await begin('8'.repeat(32));
    await advance(3800);
    away.finish();
    await settle();
    foregroundBundle = 'some.other.browser';
    dispatchCommonEvent(prefix + 'visible', away.session, peer);
    await settle();
    assert.equal(presentedWarning, undefined, 'fresh event cannot substitute for an OS foreground proof');
    foregroundBundle = peer;

    const capped = await begin('9'.repeat(32));
    await advance(6000);
    capped.finish();
    dispatchCommonEvent(prefix + 'visible', capped.session, peer);
    await settle();
    assert.equal(constructingBrowser?.(), false, 'an unfinished window expires at the fixed preparation cap');
    assert.equal(presentedWarning, undefined);
  } finally {
    pauseBrowserConstruction = undefined;
    pauseBrowserInput = undefined;
    pauseBrowserAcknowledgement = undefined;
    constructingBrowser = undefined;
    locked = false;
    foregroundBundle = peer;
    service.onDisconnect();
    settings.setProtectionEnabled({}, 'scam', false);
    owner.ownerProtectionChanged('scam');
    sent.splice(start);
    scopes.splice(scopeStart);
    closedBrowser = previousClosed;
    uptimeMs = 100;
  }
});

test('Senior Mode alone can change a durable switch and receive the correlated snapshot', async () => {
  const service = new BrowserService();
  const request = 'org.hackatum.calmguard.settings.request';
  const reply = 'org.hackatum.calmguard.settings.state';
  const settingsApp = 'com.ohos.settings';
  const id = randomUUID();
  const marker = sent.length;
  values.set('wifi', false);
  service.onConnect();
  try {
    await new Promise(resolve => setImmediate(resolve));
    const ask = (fields: Record<string, unknown>, sender = settingsApp) => dispatchCommonEvent(request, fields, sender);
    ask({ request: id, feature: 'wifi', enabled: true }, 'another.app');
    ask({ request: id, feature: 'wifi', enabled: 'true' });
    ask({ request: id, feature: 'unknown', enabled: true });
    assert.equal(values.get('wifi'), false);
    assert.equal(sent.slice(marker).filter(s => s.event === reply).length, 0);
    ask({ request: id, feature: 'wifi', enabled: true });
    assert.equal(values.get('wifi'), true);
    const answer = sent.at(-1);
    assert.equal(answer?.event, reply);
    assert.equal(answer?.options.bundleName, settingsApp);
    assert.equal(answer?.options.parameters.request, id);
    assert.equal(answer?.options.parameters.wifi, true);
    assert.deepEqual(Object.keys(answer!.options.parameters).sort(),
      ['request', 'outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'].sort());
    ask({ request: id, feature: 'wifi', enabled: false });
    assert.equal(values.get('wifi'), false);
    const last = sent.length;
    service.onDisconnect();
    ask({ request: id, feature: 'wifi', enabled: true });
    assert.equal(sent.length, last);
    assert.equal(values.get('wifi'), false);
  } finally { service.onDisconnect(); sent.splice(marker); }
});

test('connected service reads settings written by an independent owner process', async () => {
  values.set('scam', false);
  settings.loadProtections({});
  ownerProcess.loadProtections({});
  const service = new BrowserService();
  const settle = () => new Promise(resolve => setImmediate(resolve));
  service.onConnect();
  try {
    await settle();
    assert.equal(settings.autoBrowserEnabled(), false);
    ownerProcess.setProtectionEnabled({}, 'scam', true);
    await settle();
    assert.equal(settings.enabled('scam'), true, 'the extension independently reloaded the persisted switch');
    assert.equal(settings.autoBrowserEnabled(), true, 'the running service observes the durable grant');
    const previous = settings.autoBrowserGeneration();
    ownerProcess.setProtectionEnabled({}, 'scam', false);
    assert.equal(settings.autoBrowserEnabled(), false, 'the running service immediately observes durable revocation');
    ownerProcess.setProtectionEnabled({}, 'scam', true);
    await settle();
    assert.equal(settings.autoBrowserEnabled(), true);
    assert.ok(settings.autoBrowserGeneration() >= previous + 2);

    // Simulate delivery that combines two edits without sharing either process's memory.
    const beforeReuse = settings.autoBrowserGeneration();
    suppressChoiceEvent = true;
    ownerProcess.setProtectionEnabled({}, 'scam', false);
    ownerProcess.setProtectionEnabled({}, 'scam', true);
    suppressChoiceEvent = false;
    dispatchCommonEvent(ownerChoiceEvent, {}, 'other.app');
    assert.equal(settings.autoBrowserGeneration(), beforeReuse, 'an outside app cannot signal the service');
    dispatchCommonEvent(ownerChoiceEvent, {}, ownerBundle);
    assert.ok(settings.autoBrowserGeneration() > beforeReuse, 'a coalesced off/on still invalidates the prior generation');
    await settle();
    assert.equal(commonListeners.size, 5);

    suppressChoiceEvent = true;
    ownerProcess.setProtectionEnabled({}, 'scam', false);
    const sentBefore = sent.length;
    dispatchCommonEvent('org.hackatum.calmguard.auto.ready', { revision: '9'.repeat(32) }, practiceBrowser);
    assert.equal(sent.length, sentBefore, 'incoming work cannot proceed on stale consent even if a notification was missed');
    assert.equal(settings.autoBrowserEnabled(), false);
    assert.equal(commonListeners.size, 3);
  } finally {
    suppressChoiceEvent = false;
    service.onDisconnect();
  }
});

test('the emulator call observer withdraws the advisory on answer and discards a delayed emergency lookup', async () => {
  const dialing = { accountNumber: '2025550147', callId: 4, accountId: 0, isEcc: false,
    callType: 0, conferenceState: 0, callState: 1 };
  settings.setProtectionEnabled({}, 'outgoingCall', true);
  owner.ownerProtectionChanged('outgoingCall');
  const start = () => {
    call.beginCallCheck({}, 'outgoingCall', settings.generation('outgoingCall'), () => true, () => {}, true);
    listeners.get('proximity')!({ distance: 0 });
    listeners.get('motion')!({ x: 0, y: 0, z: -9.8 });
    listeners.get('callDetailsChange')!(dialing);
  };
  try {
    start();
    classify(false);
    await Promise.resolve();
    assert.equal(presentedWarning?.decision.kind, 'warning');
    assert.equal(presentedWarning?.decision.mode, 'advisory');
    assert.deepEqual(presentedWarning?.decision.choices, ['keepCall', 'openCallControls']);
    listeners.get('callDetailsChange')!({ ...dialing, callState: 3 });
    assert.equal(presentedWarning, undefined);
    assert.equal(listeners.size, 0);

    start();
    listeners.get('callDetailsChange')!({ ...dialing, callId: 5 });
    classify(false);
    await Promise.resolve();
    assert.equal(presentedWarning, undefined);
    assert.equal(listeners.size, 0);

    start();
    classify(true);
    await Promise.resolve();
    assert.equal(presentedWarning, undefined);
    assert.equal(listeners.size, 0);
  } finally {
    call.endCallCheck();
  }
});
