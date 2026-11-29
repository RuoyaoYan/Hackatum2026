import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeClock, fixtures } from '../../contract/fixtures.mts';
import type { CapabilityV1, DecisionV1 } from '../../contract/v1.mts';
import { FixturePresenter } from './fixture-presenter.mts';

const { observation, expected } = fixtures.pocketCall;
const guarded: DecisionV1 = { ...expected, mode: 'guardedTimeout', choices: ['keepCall', 'endCall'] };
const cap: CapabilityV1 = { version: 1, target: 'oniro', build: 'fixture-a', operation: 'conditionalEnd',
  status: 'available', permission: 'granted', evidence: 'fixture' };
function setup(proof?: CapabilityV1) {
  const clock = new FakeClock();
  const host = new FixturePresenter(() => clock.now(), 'fixture-a');
  host.show(guarded, observation, proof);
  const ready = () => host.presentation({ ...expected, event: 'operable', atMs: clock.now() });
  return { clock, host, ready };
}
test('five seconds start only at operable acknowledgement, emitting at most one scoped request', () => {
  const { host, clock, ready } = setup(cap);
  clock.advance(8000);
  assert.equal(host.tick(cap), null);
  ready();
  clock.advance(4999);
  ready();
  assert.equal(host.tick(cap), null);
  clock.advance(1);
  const request = host.tick(cap);
  assert.equal(request?.action, 'endIfStillDialingOrRinging');
  assert.equal(request.subjectId, observation.subjectId);
  assert.equal(host.tick(cap), null);
});
test('answer at the boundary disarms and extends scheduled display once by three seconds', () => {
  assert.ok(observation.feature === 'outgoingCall');
  const answer = { ...observation, facts: { ...observation.facts, callState: 'connected' as const } };
  const { host, clock, ready } = setup(cap);
  ready(); clock.advance(5000); host.callChanged(answer); host.callChanged(answer);
  assert.equal(host.tick(cap), null);
  assert.equal(host.active?.deadline, 8000);
  clock.advance(2999); assert.ok(host.active);
  clock.advance(1); assert.equal(host.tick(cap), null); assert.equal(host.active, null);
});
test('stale responses are ignored and a current keep choice, host loss, or disable cancels', () => {
  for (const reason of ['keep', 'lost', 'disable']) {
    const { host, clock, ready } = setup(cap);
    ready();
    host.feedback({ ...expected, generation: 3, event: 'choice', choice: 'keepCall' });
    assert.ok(host.active);
    if (reason === 'keep') host.feedback({ ...expected, event: 'choice', choice: 'keepCall' });
    if (reason === 'lost') host.presentation({ ...expected, event: 'lost', atMs: clock.now() });
    if (reason === 'disable') host.invalidate(expected);
    clock.advance(5000);
    assert.equal(host.active, null); assert.equal(host.tick(cap), null);
  }
});
test('missing proof defaults to advisory, revoked permission cannot dispatch, and emergency is quiet', () => {
  const advisory = setup();
  assert.equal(advisory.host.active?.decision.mode, 'advisory');
  advisory.ready(); advisory.clock.advance(5000);
  assert.equal(advisory.host.tick(cap), null);
  const revoked = setup(cap);
  revoked.ready(); revoked.clock.advance(5000);
  assert.equal(revoked.host.tick({ ...cap, permission: 'denied' }), null);
  const { host } = setup(cap);
  assert.ok(observation.feature === 'outgoingCall');
  for (const emergency of ['service', 'unknown'] as const) {
    host.show(guarded, { ...observation, facts: { ...observation.facts, emergency } }, cap);
    assert.equal(host.active, null);
  }
  const contactHost = new FixturePresenter(() => 0, cap.build);
  contactHost.show(guarded, { ...observation, facts: { ...observation.facts, emergency: 'personalEmergencyContact' } }, cap);
  assert.equal(contactHost.active?.decision.mode, 'advisory');
});
test('a duplicate decision cannot restart the deadline or reopen a resolved incident', () => {
  const { host, clock, ready } = setup(cap);
  ready();
  clock.advance(4000);
  host.show(guarded, observation, cap);
  ready();
  assert.equal(host.active?.deadline, 5000);
  host.feedback({ ...expected, event: 'choice', choice: 'keepCall' });
  host.show(guarded, observation, cap);
  assert.equal(host.active, null);
  clock.advance(1000);
  assert.equal(host.tick(cap), null);
});
test('one presenter accepts injected choices for each warning and keeps quiet cases hidden', () => {
  for (const fixture of Object.values(fixtures)) {
    const host = new FixturePresenter(() => 0, cap.build);
    host.show(fixture.expected, fixture.observation);
    assert.deepEqual(host.active?.decision.choices ?? [], fixture.expected.choices);
  }
});

import { CallPreview } from './ets/CallPreview.ts';

test('native preview requires visible controls and an input-ready host and keeps an answered call', () => {
  const call = new CallPreview();
  call.show();
  const id = call.incident;
  call.readiness(id, true, false, 0);
  call.expire(id, 10000);
  assert.equal(call.remaining(10000), -1);
  call.readiness(id, true, true, 12000);
  call.readiness(id, true, true, 13000);
  call.answer(id);
  call.answer(id);
  assert.equal(call.remaining(17000), 3000);
  call.expire(id, 20000);
  assert.equal(call.result, 'Simulated call remains connected.');
});

test('native preview rejects stale buttons, cancels on host loss, and ends only an active simulation', () => {
  const call = new CallPreview();
  call.show();
  const stale = call.incident;
  call.show();
  const id = call.incident;
  call.readiness(id, true, true, 0);
  call.choose(stale, false);
  call.expire(stale, 5000);
  assert.ok(call.visible);
  call.readiness(id, true, false, 4999);
  call.expire(id, 5000);
  assert.equal(call.result, 'Warning closed.');
  for (const keep of [true, false]) {
    call.show();
    call.readiness(call.incident, true, true, 0);
    call.choose(call.incident, keep);
    call.expire(call.incident, 5100);
    assert.equal(call.result, keep ? 'Simulated call kept.' : 'Simulated call ended by you.');
  }
  call.show();
  call.readiness(call.incident, true, true, 250);
  call.expire(call.incident, 5249);
  assert.ok(call.visible);
  call.expire(call.incident, 5250);
  assert.equal(call.result, 'Simulated unanswered call ended.');
});

import { cardTitle, cardMessage, choiceLabel } from './ets/CardCopy.ts';

test('all five injected warnings have readable copy and both ordered native actions', () => {
  for (const { expected } of Object.values(fixtures)) {
    if (expected.kind === 'quiet') continue;
    assert.ok(cardTitle(expected.feature));
    assert.ok(cardMessage(expected.feature));
    assert.equal(expected.choices.length, 2);
    assert.ok(expected.choices.every(choice => choiceLabel(choice).length > 0));
  }
  assert.deepEqual(guarded.choices.map(choiceLabel), ['Keep call', 'End call']);
  assert.deepEqual(fixtures.savedPlace.expected.choices.map(choiceLabel), ['Open Wi-Fi settings', 'Keep mobile data']);
});

import { choiceTone, suggestedIndex } from './ets/CardCopy.ts';

test('V6 emphasis suggests one choice without removing the other, and is neutral without a matching choice', () => {
  for (const { expected } of Object.values(fixtures)) {
    if (expected.kind === 'quiet') continue;
    const index = suggestedIndex(expected.feature, expected.choices);
    assert.ok(index >= 0 && index < expected.choices.length);
    assert.equal(expected.choices.length, 2);
  }
  assert.equal(suggestedIndex('outgoingCall', ['keepCall', 'endCall']), 1);
  // Advisory calls only open the native controls; that is the suggestion, never an automatic end.
  assert.equal(suggestedIndex('outgoingCall', ['keepCall', 'openCallControls']), 1);
  assert.equal(choiceTone('openCallControls'), 'blue');
  assert.equal(suggestedIndex('stuck', []), -1);
  assert.equal(suggestedIndex('wifi', ['turnOnWifi', 'keepMobileData']), 0);
  assert.equal(suggestedIndex('familyCallback', ['callBack', 'dismiss']), 0);
  assert.deepEqual(['callBack', 'endCall', 'verifySeparately', 'goHome', 'keepMobileData', 'dismiss'].map(choiceTone),
    ['green', 'red', 'red', 'blue', 'secondary', 'secondary']);
  assert.equal(cardTitle('familyCallback'), 'This may have been an accidental decline.');
});

import { guidedLabels } from './ets/CardCopy.ts';

test('platform guidance may relabel either choice without changing the choice IDs', () => {
  const choices = ['keepCall', 'openCallControls'];
  assert.deepEqual(guidedLabels(choices), ['Keep call', 'Open call controls']);
  assert.deepEqual(guidedLabels(choices, { message: 'm', firstLabel: 'Keep call' }), ['Keep call', 'Open call controls']);
  assert.deepEqual(guidedLabels(choices, { message: 'm', firstLabel: 'Keep call', secondLabel: "I'll end it in Phone" }),
    ['Keep call', "I'll end it in Phone"]);
  assert.deepEqual(choices, ['keepCall', 'openCallControls']);
});
