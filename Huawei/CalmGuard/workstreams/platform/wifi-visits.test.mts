import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluate } from '../profile/model.mts';
import { fixtures } from '../../contract/fixtures.mts';
import type { Flag, Transport } from '../../native/entry/src/main/ets/platform/WifiVisits.ts';
import { timeBand, WifiVisits } from '../../native/entry/src/main/ets/platform/WifiVisits.ts';

function ownerCheck(visits: WifiVisits, transport: Transport, radio: Flag, hour: number) {
  const sample = fixtures.savedPlace.observation;
  assert.ok(sample.feature === 'wifi');
  const facts: typeof sample.facts = {
    transport, wifiOn: radio, osReconnecting: radio === 'no' ? 'no' : 'unknown',
    freshKnownNetwork: 'unknown', phoneInUse: 'yes', savedPlaceMatch: visits.hasPlace() ? 'yes' : 'unknown',
    declinedThisVisit: visits.declined ? 'yes' : 'no'
  };
  return evaluate({ ...sample, facts }, { routines: [{
    bucketId: sample.context.bucketId, localTimeBand: 'morning', feature: 'wifi', verifiedUses: visits.counts[timeBand(hour)], correction: 0
  }] }).decision.kind;
}

test('two deliberate Wi-Fi visits with a confirmed cellular departure can enable an advisory independently of demo data', () => {
  const visits = new WifiVisits();
  const band = timeBand(9);
  assert.equal(ownerCheck(visits, 'cellular', 'no', 9), 'quiet');
  visits.record('unknown', 'yes', band);
  visits.record('cellular', 'unknown', band);
  visits.record('wifi', 'no', band);
  assert.equal(visits.hasPlace(), false);
  visits.record('wifi', 'yes', band);
  visits.record('wifi', 'yes', band);
  visits.leave('wifi');
  visits.leave('unknown');
  visits.record('wifi', 'yes', band);
  assert.equal(visits.counts[band], 1);
  assert.equal(ownerCheck(visits, 'cellular', 'no', 9), 'quiet');
  const restored = WifiVisits.decode(visits.encode());
  restored.record('wifi', 'yes', band);
  assert.equal(restored.counts[band], 1);
  restored.leave('cellular');
  restored.record('wifi', 'yes', band);
  assert.equal(ownerCheck(restored, 'cellular', 'no', 9), 'warning');
  assert.equal(ownerCheck(restored, 'wifi', 'yes', 9), 'quiet');
  assert.equal(ownerCheck(restored, 'cellular', 'yes', 9), 'quiet');
  assert.equal(ownerCheck(restored, 'unknown', 'no', 9), 'quiet');
  assert.equal(ownerCheck(restored, 'cellular', 'unknown', 9), 'quiet');
  assert.equal(ownerCheck(restored, 'cellular', 'no', 16), 'quiet');
  restored.declined = true;
  const afterDecline = WifiVisits.decode(restored.encode());
  assert.equal(ownerCheck(afterDecline, 'cellular', 'no', 9), 'quiet');
  afterDecline.leave('cellular');
  assert.equal(ownerCheck(afterDecline, 'cellular', 'no', 9), 'warning');
  assert.equal(ownerCheck(WifiVisits.decode(new WifiVisits().encode()), 'cellular', 'no', 9), 'quiet');
});

test('visit storage bounds each time-band counter and rejects invalid stored values', () => {
  const visits = new WifiVisits();
  assert.deepEqual([0, 5, 6, 11, 12, 17, 18, 21, 22, 23].map(timeBand), [3, 3, 0, 0, 1, 1, 2, 2, 3, 3]);
  for (let i = 0; i < 20; i++) {
    visits.record('wifi', 'yes', timeBand(12));
    visits.leave('cellular');
  }
  assert.deepEqual(visits.encode(), [0, 8, 0, 0, 0, 0]);
  for (const bad of [[], [9, 0, 0, 0, 0, 0], [0.5, 0, 0, 0, 0, 0], [0, 0, 0, 0, 2, 0]]) {
    assert.throws(() => WifiVisits.decode(bad));
  }
});
