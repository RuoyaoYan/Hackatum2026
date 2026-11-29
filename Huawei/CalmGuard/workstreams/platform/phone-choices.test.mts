import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

// Load the HAP's NativeChoices.ets with only the OS boundary doubled.
const platform = new URL('../../native/entry/src/main/ets/platform/', import.meta.url);
const stubs: Record<string, string> = {
  '@kit.AbilityKit': 'export const common = {}',
  '@kit.BasicServicesKit': 'export const settings = { openNetworkManagerSettings: async () => false }',
  '@kit.PerformanceAnalysisKit': 'export const hilog = { info() {}, warn() {} }',
  '@ohos.deviceInfo': 'export default { productModel: "ohos" }',
  '@ohos.power': 'export default { isActive: () => true }',
  '@ohos.screenLock': 'export default { isLocked: () => false }',
  './ProtectionState': 'export const enabled = () => true; export const generation = () => 0',
};
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier in stubs) return { url: 'mock:' + specifier, shortCircuit: true };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith('mock:')) return { format: 'module', source: stubs[url.slice(5)], shortCircuit: true };
    if (new URL(url).pathname.endsWith('.ets')) {
      return { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8')), shortCircuit: true };
    }
    return next(url, context);
  }
});
const choices = await import(new URL('NativeChoices.ets', platform).href);
const { default: device } = await import('@ohos.deviceInfo');
hooks.deregister();

type Want = Record<string, unknown>;
function phoneContext(accepts: (want: Want) => boolean) {
  const wants: Want[] = [];
  return {
    wants,
    startAbility: async (want: Want) => {
      wants.push(want);
      if (!accepts(want)) throw Object.assign(new Error('denied'), { code: 16000053 });
    }
  };
}

test('Accessibility Settings opens the verified target route and carries refusals to the UI', async () => {
  const action = 'ohos.want.action.viewData';
  const uri = 'accessibility_feature';
  try {
    const oniro = phoneContext(() => true);
    await choices.openAccessibilitySettings(oniro);
    assert.deepEqual(oniro.wants, [{
      bundleName: 'com.ohos.settings', moduleName: 'phone', abilityName: 'com.ohos.settings.MainAbility', action, uri
    }]);

    device.productModel = 'ADY-AL00';
    const puraWant = {
      bundleName: 'com.huawei.hmos.settings', abilityName: 'com.huawei.hmos.settings.MainAbility', action, uri
    };
    const pura = phoneContext(() => true);
    await choices.openAccessibilitySettings(pura);
    assert.deepEqual(pura.wants, [puraWant]);

    const denied = phoneContext(() => false);
    await assert.rejects(choices.openAccessibilitySettings(denied), { code: 16000053 });
    assert.deepEqual(denied.wants, [puraWant], 'a refusal is reported without a second start request');
  } finally {
    device.productModel = 'ohos';
  }
});

test('a Phone choice never throws, never dials a number and always carries the manual step', async () => {
  for (const choice of ['callBack', 'openCallControls']) {
    const guide = choices.phoneGuide(choice);
    const refused = phoneContext(() => false);
    const failed: string = await choices.userChoice(refused, choice);
    assert.equal(failed, 'CalmGuard could not open Phone here. ' + guide);
    assert.equal(refused.wants.length, 2);

    const accepted = phoneContext(want => want.action === 'ohos.want.action.dial');
    const requested: string = await choices.userChoice(accepted, choice);
    // A resolved request is not proof Phone reached the front, so success is never claimed.
    assert.equal(requested, 'Phone was requested. If you do not see it: ' + guide);
    assert.ok(!/opened|calling/i.test(requested));
    for (const want of [...refused.wants, ...accepted.wants]) {
      assert.equal(want.uri, undefined);
      assert.equal(want.parameters, undefined);
    }
  }
  assert.match(choices.PHONE_CALLBACK_GUIDE, /Recents/);
  assert.match(choices.PHONE_CONTROLS_GUIDE, /End/);
});

for (const choice of ['callBack', 'openCallControls']) {
  test(choice + ' handles a missing dial route and an accepted fallback', async () => {
    const context = phoneContext(want => want.bundleName === 'com.ohos.contacts');
    const result = await choices.userChoice(context, choice);
    assert.deepEqual(context.wants, [
      { action: 'ohos.want.action.dial' },
      { bundleName: 'com.ohos.contacts', abilityName: 'com.ohos.contacts.MainAbility' }
    ]);
    assert.equal(result, 'Phone was requested. If you do not see it: ' + choices.phoneGuide(choice));
  });

  test(choice + ' shows the manual steps when neither route supplies an error object', async () => {
    const context = { startAbility: () => Promise.reject(undefined) };
    const result = await choices.userChoice(context, choice);
    assert.equal(result, 'CalmGuard could not open Phone here. ' + choices.phoneGuide(choice));
  });
}
