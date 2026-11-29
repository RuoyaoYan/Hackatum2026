import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures } from '../../contract/fixtures.mts';
import { featureIds, isDecision, isObservation, sameIncident } from '../../contract/v1.mts';
import { decideSavedPlace, FixtureProfileStore } from './saved-place-replay.mts';
import type { RoutineContextV1 } from '../../contract/v1.mts';

function seededProfile(verifiedUses: number, correction: number) {
  return { wifiRoutines: [{ bucketId: 'ctx-0000000000000001', localTimeBand: 'morning' as const, verifiedUses, correction }] };
}

test('every protection has a valid positive and quiet golden input/output pair', () => {
  const pairs = Object.values(fixtures);
  for (const { version, observation, expected } of pairs) {
    assert.equal(version, 1);
    assert.ok(isObservation(observation)); assert.ok(isDecision(expected)); assert.ok(sameIncident(observation, expected));
  }
  for (const feature of featureIds) {
    const verdicts = pairs.filter(p => p.observation.feature === feature).map(p => p.expected.kind);
    assert.deepEqual(verdicts.sort(), ['quiet', 'warning']);
  }
  const invalid = { ...fixtures.reading.expected, kind: 'warning', mode: 'advisory', choices: ['endCall'] };
  assert.equal(isDecision(invalid), false);
});
test('same saved-place observation under cold, familiar, mobile-preferring and reset profiles', () => {
  const input = fixtures.savedPlace.observation;
  const store = new FixtureProfileStore(seededProfile(4, 0));
  assert.deepEqual(decideSavedPlace(input, store.profile), fixtures.savedPlace.expected);
  const mobile = seededProfile(0, -2);
  assert.equal(decideSavedPlace(input, mobile).predictedIntent, 'keepMobileData');
  assert.equal(decideSavedPlace(fixtures.nativeReconnect.observation, store.profile).kind, 'quiet');
  store.reset();
  assert.equal(decideSavedPlace(input, store.profile).kind, 'quiet');
});
test('only one explicit correction per current warning changes the bounded weight', () => {
  const store = new FixtureProfileStore(seededProfile(2, 0));
  const input = fixtures.savedPlace.observation;
  const warning = decideSavedPlace(input, store.profile);
  for (const event of ['dismissed', 'expired'] as const) store.apply(input, warning, { ...warning, event });
  store.apply(input, warning, { ...warning, event: 'choice', choice: 'keepMobileData' });
  store.apply(input, warning, { ...warning, generation: 1, event: 'correction', predictedCorrectly: false });
  assert.equal(store.profile.wifiRoutines[0].correction, 0);
  const correction = { ...warning, event: 'correction' as const, predictedCorrectly: false };
  store.apply(input, warning, correction); store.apply(input, warning, correction);
  assert.equal(store.profile.wifiRoutines[0].correction, -1);
  assert.equal(decideSavedPlace(input, store.profile).kind, 'quiet');
  for (const id of ['second', 'third', 'fourth']) {
    store.apply({ ...input, incidentId: id }, { ...warning, incidentId: id }, { ...correction, incidentId: id });
  }
  assert.equal(store.profile.wifiRoutines[0].correction, -2);
});
test('a later incident uses the same routine only for the same owner, bucket and local time band', () => {
  const store = new FixtureProfileStore(seededProfile(2, 0));
  const first = fixtures.savedPlace.observation;
  const decision = decideSavedPlace(first, store.profile);
  store.apply(first, decision, { ...decision, event: 'correction', predictedCorrectly: true });
  const later = { ...first, incidentId: 'next-visit', subjectId: 'different-episode', atMs: 1000 };
  assert.equal(decideSavedPlace(later, store.profile).score, 5);
  assert.equal(decideSavedPlace(later, new FixtureProfileStore().profile).score, 2);
  const distinct: RoutineContextV1[] = [
    { ...first.context, bucketId: 'ctx-0000000000000002' },
    { ...first.context, localTimeBand: 'evening' },
    { ...first.context, bucketId: null }, { ...first.context, localTimeBand: 'unknown' },
  ];
  for (const context of distinct) {
    const outcome = decideSavedPlace({ ...later, context }, store.profile);
    assert.equal(outcome.score, 2);
    assert.equal(outcome.kind, 'quiet');
  }
});
