import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures } from '../../contract/fixtures.mts';
import { capabilityAllows, isObservation } from '../../contract/v1.mts';
import type { CapabilityV1, ConditionalEndV1 } from '../../contract/v1.mts';
import { FixtureCallSink } from './fixture-adapter.mts';

const call = fixtures.pocketCall.observation;
const host = { target: 'oniro', build: 'fixture-a', generation: 0, enabled: true } as const;
const cap: CapabilityV1 = { version: 1, target: host.target, build: host.build, operation: 'conditionalEnd',
  status: 'available', permission: 'granted', evidence: 'fixture' };
const request: ConditionalEndV1 = { version: 1, feature: 'outgoingCall', incidentId: call.incidentId,
  generation: 0, subjectId: 'subject-a', target: host.target, build: host.build, action: 'endIfStillDialingOrRinging' };

test('a fixture capability authorizes only its own operation, target, build, permission and source', () => {
  assert.ok(capabilityAllows(cap, 'oniro', 'fixture-a', 'conditionalEnd', 'fixture'));
  assert.equal(capabilityAllows(cap, 'pura70', 'fixture-a', 'conditionalEnd', 'fixture'), false);
  assert.equal(capabilityAllows(cap, 'oniro', 'fixture-b', 'conditionalEnd', 'fixture'), false);
  assert.equal(capabilityAllows(cap, 'oniro', 'fixture-a', 'overlay', 'fixture'), false);
  assert.equal(capabilityAllows(cap, 'oniro', 'fixture-a', 'conditionalEnd', 'native'), false);
  for (const status of ['unverified', 'denied', 'unsupported'] as const) {
    assert.equal(capabilityAllows({ ...cap, status }, 'oniro', 'fixture-a', 'conditionalEnd', 'fixture'), false);
  }
  assert.equal(capabilityAllows({ ...cap, permission: 'denied' }, 'oniro', 'fixture-a', 'conditionalEnd', 'fixture'), false);
});
test('only the same eligible synthetic call at commit time can end, once', () => {
  const sink = new FixtureCallSink();
  assert.equal(sink.commit(request, call, cap, host).outcome, 'completed');
  assert.equal(sink.commit(request, call, cap, host).outcome, 'noLongerApplicable');
  for (const changed of [
    { subjectId: 'subject-b' }, { subjectId: null }, { generation: 1 }, { target: 'pura70' }, { origin: 'native' },
    ...[{ callState: 'connected' }, { callState: 'unknown' }, { direction: 'incoming' }, { emergency: 'service' },
      { emergency: 'personalEmergencyContact' }, { emergency: 'unknown' }].map(fields => ({ facts: { ...call.facts, ...fields } })),
  ]) {
    assert.equal(new FixtureCallSink().commit(request, { ...call, ...changed }, cap, host).outcome, 'noLongerApplicable');
  }
  assert.equal(new FixtureCallSink().commit(request, call, undefined, host).outcome, 'unavailable');
  assert.equal(new FixtureCallSink().commit(request, call, cap, { ...host, enabled: false }).outcome, 'unavailable');
  assert.equal(new FixtureCallSink().commit(request, call, cap, { ...host, generation: 1 }).outcome, 'unavailable');
});
test('wire decoder rejects old versions, missing facts and unexpected private data', () => {
  assert.ok(isObservation(call));
  for (const bad of [{ ...call, version: 2 }, { ...call, facts: {} }, { ...call, phoneNumber: 'synthetic' },
    { ...call, facts: { ...call.facts, rawText: 'synthetic' } }, { ...call, context: null },
    { ...call, context: { ...call.context, bucketId: 'a-contact-name' } },
    { ...call, context: { ...call.context, localTimeBand: '08:12' } },
    { ...call, context: { ...call.context, latitude: 0 } }]) assert.equal(isObservation(bad), false);
});
