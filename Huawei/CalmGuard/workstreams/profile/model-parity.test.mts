// Runs the ArkTS source (ets/CalmGuardModel.ets) in Node and checks it against model.mts.
// ArkTS is a TypeScript subset, so Node's type stripping can load a copy of the file as .mts.
// This proves behavioural equivalence only. It does not prove the file compiles with the OpenHarmony SDK.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { fixtures } from '../../contract/fixtures.mts';
import { factValues, featureIds } from '../../contract/v1.mts';
import type { CapabilityV1, ObservationV1, RoutineContextV1 } from '../../contract/v1.mts';
import { CalmGuardModel, evaluate } from './model.mts';
import { benignTrace, seededRandom } from './synthetic.mts';
import { sharedCases, wifiCases } from './replay.mts';

const source = readFileSync(new URL('./ets/CalmGuardModel.ets', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'calmguard-ets-'));
writeFileSync(join(dir, 'CalmGuardModel.mts'), source);
const ets: any = await import(pathToFileURL(join(dir, 'CalmGuardModel.mts')).href);

const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const buckets = [null, 'ctx-0000000000000001', 'ctx-0000000000000002'];
const bands = ['morning', 'afternoon', 'evening', 'night', 'unknown'] as const;

function randomObservation(random: () => number, n: number, atMs: number): ObservationV1 {
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)];
  const feature = pick(featureIds);
  const facts: Record<string, string> = {};
  for (const [key, values] of Object.entries(factValues[feature])) {
    // Bias toward the values that make warnings possible so both sides are exercised.
    facts[key] = random() < 0.55 ? (values as readonly string[]).includes('yes') ? 'yes' : pick(values as readonly string[]) : pick(values as readonly string[]);
  }
  if (feature === 'wifi') { facts.transport = random() < 0.8 ? 'cellular' : 'wifi'; facts.phoneInUse = random() < 0.9 ? 'yes' : 'no'; }
  if (feature === 'outgoingCall') { facts.direction = random() < 0.9 ? 'outgoing' : 'incoming'; facts.callState = random() < 0.85 ? 'dialing' : 'connected'; }
  if (feature === 'familyCallback') { facts.direction = random() < 0.9 ? 'incoming' : 'outgoing'; facts.disconnectCause = random() < 0.7 ? 'localReject' : 'remoteEnd'; }
  const context: RoutineContextV1 = { bucketId: pick(buckets), localTimeBand: pick(bands) };
  return {
    version: 1, feature, incidentId: `fz-${n}`, generation: random() < 0.1 ? 1 : 0, origin: 'fixture',
    target: random() < 0.5 ? 'oniro' : 'pura70', atMs, subjectId: random() < 0.8 ? `s-${n}` : null, context, facts,
  } as unknown as ObservationV1;
}

test('ArkTS port matches the TypeScript model on every fixture, replay case and benign observation', () => {
  const observations = [
    ...Object.values(fixtures).map(f => f.observation),
    ...[...sharedCases(), ...wifiCases(true)].map(c => c.observation),
    ...benignTrace(200),
  ];
  for (const profileRows of [[], [{ feature: 'wifi', bucketId: 'ctx-0000000000000001', localTimeBand: 'morning', verifiedUses: 4, correction: 0 }]]) {
    const ts = new CalmGuardModel({ routines: profileRows as never });
    const arkts = new ets.CalmGuardModel({ routines: profileRows });
    for (const o of observations) assert.deepEqual(plain(arkts.decide(o)), plain(ts.decide(o)), o.incidentId);
  }
});

test('ArkTS port matches under random operation sequences (decide, feedback, learn, toggle, reset)', () => {
  const caps = (build: string): CapabilityV1[] => (['conditionalEnd', 'callDetails', 'overlay'] as const).map(operation => ({
    version: 1, target: 'oniro', build, operation, status: 'available', permission: 'granted', evidence: 'native',
  }));
  let decisions = 0, warnings = 0, learned = 0;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const random = seededRandom(seed);
    const ts = new CalmGuardModel();
    const arkts = new ets.CalmGuardModel();
    const recent: { o: ObservationV1; d: any }[] = [];
    let clock = 0;
    for (let n = 0; n < 700; n++) {
      const roll = random();
      clock += random() < 0.3 ? 1000 : 400_000;
      if (roll < 0.62) {
        const o = randomObservation(random, n, clock);
        const options = random() < 0.4 ? { capabilities: caps('b1'), build: random() < 0.8 ? 'b1' : 'b2' } : { capabilities: [], build: '' };
        const a = ts.decide(o, options);
        const b = arkts.decide(o, options);
        assert.deepEqual(plain(b), plain(a), `seed ${seed} step ${n}`);
        decisions++;
        if (a.decision.kind === 'warning') { warnings++; recent.push({ o, d: a.decision }); if (recent.length > 6) recent.shift(); }
      } else if (roll < 0.82 && recent.length) {
        const { o, d } = recent[Math.floor(random() * recent.length)];
        const event = random() < 0.7 ? 'correction' : (random() < 0.5 ? 'dismissed' : 'expired');
        const feedback = event === 'correction' ? { ...d, event, predictedCorrectly: random() < 0.5 } : { ...d, event };
        assert.equal(arkts.applyFeedback(o, d, feedback), ts.applyFeedback(o, d, feedback), `feedback seed ${seed} step ${n}`);
      } else if (roll < 0.92) {
        const context: RoutineContextV1 = { bucketId: buckets[Math.floor(random() * 3)], localTimeBand: bands[Math.floor(random() * 5)] };
        ts.learnIntended('wifi', context); arkts.learnIntended('wifi', context); learned++;
      } else if (roll < 0.97) {
        const feature = featureIds[Math.floor(random() * 5)];
        const enabled = random() < 0.5;
        ts.setEnabled(feature, enabled); arkts.setEnabled(feature, enabled);
      } else {
        ts.reset(); arkts.reset(); recent.length = 0;
      }
      assert.deepEqual(plain(arkts.profile), plain(ts.profile), `profile seed ${seed} step ${n}`);
    }
  }
  assert.ok(decisions > 2000 && warnings > 200 && learned > 100, `exercised ${decisions} decisions, ${warnings} warnings, ${learned} learns`);
});

test('offline familiar Wi-Fi has its own reason and requires every offline gate in both scorers', () => {
  const start = fixtures.savedPlace.observation;
  const facts = { ...start.facts, transport: 'offline', wifiOn: 'yes', freshKnownNetwork: 'yes',
    savedPlaceMatch: 'yes', osReconnecting: 'no', declinedThisVisit: 'no', phoneInUse: 'yes' } as const;
  const cases = [facts, {...facts, transport:'unknown'}, {...facts, wifiOn:'no'}, {...facts, freshKnownNetwork:'no'},
    {...facts, savedPlaceMatch:'no'}, {...facts, osReconnecting:'unknown'}, {...facts, declinedThisVisit:'yes'}] as const;
  for (const candidate of cases) {
    const o = { ...start, target:'oniro', facts:candidate } as ObservationV1;
    const ts = evaluate(o, {routines:[]}).decision;
    const ark = new ets.CalmGuardModel().decide(o).decision;
    assert.deepEqual(plain(ark), plain(ts));
    if (candidate === facts) {
      assert.deepEqual(ts.reasons, ['familiarWifiWhileOffline']);
      assert.deepEqual(ts.choices, ['useKnownWifi','stayOffline']);
    } else assert.equal(ts.kind,'quiet');
  }
});

test('ArkTS port rejects invalid observations the same way', () => {
  const bad: unknown[] = [
    { ...fixtures.savedPlace.observation, facts: { transport: 'cellular' } },
    { ...fixtures.savedPlace.observation, incidentId: '9 bad id' },
    { ...fixtures.savedPlace.observation, context: { bucketId: 'x', localTimeBand: 'morning' } },
    { ...fixtures.savedPlace.observation, extra: 1 },
  ];
  for (const o of bad) {
    assert.throws(() => evaluate(o as never, { routines: [] }), TypeError);
    assert.throws(() => new ets.CalmGuardModel().decide(o), /valid v1 observation/);
  }
});

test('native habit fusion can promote only a borderline advisory and skips fixed gates', async () => {
  const options = new ets.DecideOptions();
  const base = fixtures.pocketCall.observation;
  const ambiguous = { ...base, facts: { ...base.facts, unusualAction: 'no' } };
  const opinion = { available: true, pIntervene: 1, anticipatedIntent: 'endCall', dangerScore: 5 };
  const habit = ets.createHabitRow('outgoingCall', null, 'any');
  assert.equal(ets.fuseDecision(habit, true, null).score, 1);
  ets.recordIntendedAction(habit);
  ets.recordExplicitFeedback(habit, true);
  assert.ok(Math.abs(habit.pHabit - 0.5835) < 1e-12);
  assert.equal(habit.obsCount, 2);
  const learned = { routines: [{ feature: 'outgoingCall', bucketId: null, localTimeBand: 'any',
    verifiedUses: 0, correction: 0, habit }] };
  assert.equal(new ets.CalmGuardModel(learned).decide(ambiguous).decision.mode, 'advisory');
  ets.recordExplicitFeedback(habit, false);
  assert.ok(Math.abs(habit.pHabit - 0.320925) < 1e-12);
  assert.equal(new ets.CalmGuardModel(learned).decide(ambiguous).decision.kind, 'quiet');
  ets.resetHabitRow(habit);
  assert.equal(habit.pHabit, 0.15);
  assert.equal(habit.obsCount, 0);

  let calls = 0;
  const run = async () => { calls++; return opinion; };
  const model = new ets.CalmGuardModel();
  assert.equal((await model.decideWithStage2(ambiguous, options, () => 0, run)).decision.mode, 'advisory');
  assert.equal(calls, 1);
  const cooling = { ...ambiguous, incidentId: 'cooling', atMs: ambiguous.atMs + 1 };
  assert.equal((await model.decideWithStage2(cooling, options, () => 0, run)).decision.kind, 'quiet');
  for (const emergency of ['service', 'unknown', 'personalEmergencyContact']) {
    const o = { ...ambiguous, facts: { ...ambiguous.facts, emergency } };
    const m = new ets.CalmGuardModel();
    assert.deepEqual(await m.decideWithStage2(o, options, () => 0, run), new ets.CalmGuardModel().decide(o));
  }
  const nativeHandled = { ...fixtures.savedPlace.observation,
    facts: { ...fixtures.savedPlace.observation.facts, osReconnecting: 'yes' } };
  assert.equal((await new ets.CalmGuardModel().decideWithStage2(nativeHandled, options, () => 0, run)).decision.reasons[0], 'nativeHandled');
  model.setEnabled('outgoingCall', false);
  assert.equal((await model.decideWithStage2(cooling, options, () => 0, run)).decision.reasons[0], 'disabled');
  assert.equal(calls, 1);
});

test('native Stage 2 missing, rejected, malformed and late opinions return the exact Stage 1 result', async () => {
  const base = fixtures.pocketCall.observation;
  const observation = { ...base, facts: { ...base.facts, unusualAction: 'no' } };
  const options = new ets.DecideOptions();
  const baseline = new ets.CalmGuardModel().decide(observation);
  const opinion = { available: true, pIntervene: 1, anticipatedIntent: 'endCall', dangerScore: 5 };
  for (const run of [null, () => { throw new Error('load failed'); }, async () => { throw new Error('inference failed'); },
    async () => ({ ...opinion, pIntervene: NaN }), () => new Promise(() => {})]) {
    assert.deepEqual(await new ets.CalmGuardModel().decideWithStage2(observation, options, () => 0, run), baseline);
  }
  let clock = 0;
  const late = async () => { clock = 301; return opinion; };
  assert.deepEqual(await new ets.CalmGuardModel().decideWithStage2(observation, options, () => clock, late), baseline);
});

// Serialized cases for the native test harness (ets/native-cases.json). Regenerate with UPDATE_NATIVE_CASES=1.
test('ets/native-cases.json holds the current expected decisions for native testing', async () => {
  const { owners, wifiVisit } = await import('./synthetic.mts');
  const { writeFileSync: write, readFileSync: read } = await import('node:fs');
  const seededWifi = { routines: [{ feature: 'wifi', bucketId: 'ctx-0000000000000001', localTimeBand: 'morning', verifiedUses: 4, correction: 0 }] };
  const pick = (e: { decision: any; trace: any }) => ({ kind: e.decision.kind, predictedIntent: e.decision.predictedIntent,
    score: e.decision.score, reasons: e.decision.reasons, choices: e.decision.choices, mode: e.decision.mode });
  const perProtection = Object.values(fixtures).map(f => ({
    name: f.name, profile: f.observation.feature === 'wifi' ? seededWifi : { routines: [] }, observation: f.observation,
    expected: pick(new CalmGuardModel(f.observation.feature === 'wifi' ? seededWifi : { routines: [] }).decide(f.observation)),
  }));
  const shared = wifiVisit('shared-visit', 10_000_000);
  const twoOwners = Object.entries({ cold: new CalmGuardModel(), anna: owners.anna(), ben: owners.ben(), cara: owners.cara() })
    .map(([owner, model]) => ({ owner, profile: model.profile, observation: shared, expected: pick(new CalmGuardModel(model.profile).decide(shared)) }));
  const text = JSON.stringify({ version: 1, note: 'Synthetic. Aggregates and categorical facts only.', perProtection, twoOwners }, null, 2) + '\n';
  const path = new URL('./ets/native-cases.json', import.meta.url);
  if (process.env.UPDATE_NATIVE_CASES) write(path, text);
  assert.equal(read(path, 'utf8').replace(/\r\n/g, '\n'), text);
  const parsed = JSON.parse(text);
  for (const c of [...parsed.perProtection, ...parsed.twoOwners]) {
    assert.deepEqual(pick(new ets.CalmGuardModel(c.profile).decide(c.observation)), c.expected, c.name ?? c.owner);
  }
});
