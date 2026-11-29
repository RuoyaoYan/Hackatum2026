import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('./senior-mode-calmguard.patch', import.meta.url), 'utf8')
  .split('+++ b/product/phone/src/main/ets/Setting/Accessibility/eldercare/view/CalmGuardSettingsLink.ets')[1]
  .split('diff --git ')[0].split(/\r?\n/).filter(line => line.startsWith('+'))
  .map(line => line.slice(1)).join('\n');
const body = source.slice(source.indexOf('@State'), source.indexOf('  @Builder\n  protectionRow'))
  .replaceAll('@State ', '');
const ids = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];

test('Senior mode commits only complete matched snapshots from its product-filtered subscription', async () => {
  const outbound: Array<{ event: string, options: { bundleName: string, parameters: Record<string,unknown> } }> = [];
  const timers = new Map<number, () => void>();
  let timer = 0, nonce = 0, serviceOn = true;
  let receive: (data: object) => void = () => {};
  let filter: { events: string[], publisherBundleName: string } | undefined;
  const features = Object.fromEntries(ids.map(id => [id, false]));
  const bundle = 'org.hackatum.calmguard.wifi', state = 'org.hackatum.calmguard.settings.state';
  const req = 'org.hackatum.calmguard.settings.request';
  const context = vm.createContext({
    FEATURES: ids, BUNDLE: bundle, SERVICE: bundle + '/CalmGuardBrowserService', REQUEST: req, STATE: state,
    util: { generateRandomUUID: () => 'nonce-' + ++nonce }, LogUtil: { warn() {}, error() {} },
    events: {
      createSubscriber: async (spec: typeof filter) => { filter = spec; return {}; },
      subscribeToEvent: async (_sub: object, cb: typeof receive) => { receive = cb; }, unsubscribe() {},
      publish: (event: string, options: typeof outbound[number]['options']) => outbound.push({event, options})
    },
    accessibility: { getAccessibilityExtensionList: async (_all: string, kind: string) =>
      serviceOn || kind === 'install' ? [{id: bundle + '/CalmGuardBrowserService', needHide: false}] : [] },
    setTimeout: (cb: () => void) => { timers.set(++timer, cb); return timer; },
    clearTimeout: (id: number) => timers.delete(id)
  });
  const page = vm.runInContext(stripTypeScriptTypes('class Page { ' + body + '} new Page();'), context);
  page.mounted = true;
  await page.listen(0);
  await page.refresh();
  assert.equal(filter?.publisherBundleName, bundle);
  assert.equal(filter?.events[0], state);
  assert.equal(outbound.length, 1);
  assert.equal(outbound[0].event, req);
  assert.equal(outbound[0].options.bundleName, bundle);
  const first = outbound[0].options.parameters.request;
  receive({event: state, parameters: {...features, request: 'out-of-order'}});
  receive({event: state, parameters: {...features, wifi: 'false', request: first}});
  assert.equal(page.flags.length, 0);
  receive({event: state, parameters: {...features, request: first}});
  assert.deepEqual(Array.from(page.flags), ids.map(() => false));
  assert.equal(timers.size, 0);
  for (const id of ids) {
    page.request(id, true);
    const sent = outbound.at(-1)!.options.parameters;
    assert.equal(sent.feature, id);
    assert.equal(sent.enabled, true);
    assert.equal(page.flags[ids.indexOf(id)], false);
    assert.equal(timers.size, 1, 'mutations never retry');
    features[id] = true;
    receive({event: state, parameters: {...features, request: sent.request}});
    assert.equal(page.flags[ids.indexOf(id)], true);
  }
  page.request('wifi', false);
  const missed = page.pending;
  for (const expire of [...timers.values()]) expire();
  assert.equal(page.unavailable, true);
  assert.equal(page.flags[1], true);
  receive({event: state, parameters: {...features, wifi: false, request: missed}});
  assert.equal(page.flags[1], true);
  serviceOn = false;
  await page.refresh();
  assert.equal(page.flags.length, 0);
  page.request('wifi', true);
  assert.equal(page.pending, '');
  serviceOn = true;
  await page.refresh();
  assert.ok(page.pending);
  assert.deepEqual(Object.keys(outbound.at(-1)!.options.parameters), ['request']);
  assert.match(source, /if \(this.ready && this.installed && this.serviceEnabled\)/);
  assert.match(source, /Toggle\(\{ type: ToggleType.Switch, isOn: this.flags\[index\] \}\)/);
  assert.match(source, /abilityName: 'ProtectionSettingsAbility'/);
});
