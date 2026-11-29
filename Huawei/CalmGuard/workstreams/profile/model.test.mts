import assert from 'node:assert/strict';
import test from 'node:test';
import { fixtures } from '../../contract/fixtures.mts';
import { isDecision } from '../../contract/v1.mts';
import type { CapabilityV1, ObservationV1 } from '../../contract/v1.mts';
import { CalmGuardModel, COOLDOWN_MS, CORRECTION_LIMIT, evaluate } from './model.mts';
import { explain } from './explain.mts';
import { benignTrace, HOME, morning, observe, owners, replayHistory, wifiVisit } from './synthetic.mts';
import { wifiComparison } from './wifi-demo.mts';
import { benignReport, fullReport } from './replay.mts';

const seeded = (verifiedUses: number, correction = 0) => new CalmGuardModel({
  routines: [{ feature: 'wifi', bucketId: HOME, localTimeBand: 'morning', verifiedUses, correction }],
});
const wrong = (model: CalmGuardModel, o: ObservationV1, predictedCorrectly = false) => {
  const { decision } = model.decide(o);
  return model.applyFeedback(o, decision, { ...decision, event: 'correction', predictedCorrectly });
};

test('every golden fixture is reproduced and every decision is a valid v1 decision', () => {
  for (const f of Object.values(fixtures)) {
    const { decision } = seeded(4).decide(f.observation);
    assert.ok(isDecision(decision), f.name);
    for (const key of ['kind', 'predictedIntent', 'reasons', 'choices', 'mode'] as const) {
      assert.deepEqual(decision[key], f.expected[key], `${f.name}.${key}`);
    }
  }
});

test('Wi-Fi: the same observation gives different, explainable decisions for different histories', () => {
  const [cold, anna, ben, cara] = wifiComparison().map(r => r.evaluation);
  assert.deepEqual([cold, anna, ben, cara].map(e => e.decision.kind), ['quiet', 'warning', 'quiet', 'quiet']);
  assert.deepEqual([cold, anna, ben, cara].map(e => e.decision.score), [2, 6, 1, 3]);
  assert.equal(anna.decision.predictedIntent, 'turnOnWifi');
  assert.equal(cara.decision.reasons[0], 'routinePrefersMobile');
  assert.ok(explain(anna).some(l => l.includes('+4  verified routine')));
  assert.ok(explain(ben).some(l => l.includes('-1  owner')));
  assert.ok(explain(cara).some(l => l.includes('said "wrong" twice')));
  // The model, not a stored table, produced these aggregates.
  assert.deepEqual(owners.anna().profile.routines, [{ feature: 'wifi', bucketId: HOME, localTimeBand: 'morning', verifiedUses: 4, correction: 0 }]);
});

test('Wi-Fi: routine is keyed by owner, place token and time band, and needs both', () => {
  const model = owners.anna();
  const base = wifiVisit('v', 5_000_000);
  assert.equal(model.decide(base).decision.score, 6);
  assert.equal(model.decide({ ...base, incidentId: 'v2', atMs: 9_000_000, context: { ...morning, localTimeBand: 'evening' } }).decision.score, 2);
  assert.equal(model.decide({ ...base, incidentId: 'v3', atMs: 12_000_000, context: { bucketId: 'ctx-00000000000000ff', localTimeBand: 'morning' } }).decision.score, 2);
  assert.equal(model.decide({ ...base, incidentId: 'v4', atMs: 15_000_000, context: { bucketId: null, localTimeBand: 'morning' } }).decision.score, 2);
  assert.equal(new CalmGuardModel().decide(base).decision.score, 2);
});

test('Wi-Fi: gates and the three Wi-Fi paths', () => {
  const m = owners.anna();
  const ask = (facts: object, id: string) => m.decide(wifiVisit(id, 100_000_000 * Number(id.slice(1)), facts as never)).decision;
  assert.equal(ask({ osReconnecting: 'yes' }, 'g1').reasons[0], 'nativeHandled');
  assert.equal(ask({ declinedThisVisit: 'yes' }, 'g2').kind, 'quiet');
  assert.equal(ask({ transport: 'wifi' }, 'g3').kind, 'quiet');
  assert.equal(ask({ phoneInUse: 'no' }, 'g4').kind, 'quiet');
  assert.equal(ask({ savedPlaceMatch: 'no' }, 'g5').kind, 'quiet');
  // Fresh network evidence alone does not make a cold owner a warning, but with the saved place it does.
  const cold = new CalmGuardModel();
  assert.equal(cold.decide(wifiVisit('f1', 1, { savedPlaceMatch: 'no', freshKnownNetwork: 'yes' })).decision.kind, 'quiet');
  const fresh = cold.decide(wifiVisit('f2', 1, { freshKnownNetwork: 'yes' })).decision;
  assert.deepEqual([fresh.kind, fresh.reasons[0]], ['warning', 'knownNetworkAvailable']);
  // Wi-Fi already on: only fresh known-network evidence can ask the owner to connect.
  const on = new CalmGuardModel().decide(wifiVisit('f3', 1, { wifiOn: 'yes', savedPlaceMatch: 'no', freshKnownNetwork: 'yes', }));
  assert.equal(on.decision.kind, 'quiet'); // 2 points, below the threshold
  const onSaved = new CalmGuardModel().decide(wifiVisit('f4', 1, { wifiOn: 'yes', freshKnownNetwork: 'yes' }));
  assert.equal(onSaved.decision.predictedIntent, 'useKnownWifi');
  assert.equal(new CalmGuardModel().decide(wifiVisit('f5', 1, { wifiOn: 'yes', savedPlaceMatch: 'yes' })).decision.kind, 'quiet');
});

test('feedback: only an explicit right/wrong answer to the current warning moves a bounded weight', () => {
  const model = seeded(2);
  const o = wifiVisit('w', 1);
  const { decision } = model.decide(o);
  assert.equal(decision.kind, 'warning');
  for (const event of ['dismissed', 'expired'] as const) assert.equal(model.applyFeedback(o, decision, { ...decision, event }), false);
  assert.equal(model.applyFeedback(o, decision, { ...decision, event: 'choice', choice: 'keepMobileData' }), false);
  assert.equal(model.applyFeedback(o, decision, { ...decision, generation: 9, event: 'correction', predictedCorrectly: false }), false);
  assert.equal(model.profile.routines[0].correction, 0);
  assert.equal(model.applyFeedback(o, decision, { ...decision, event: 'correction', predictedCorrectly: false }), true);
  assert.equal(model.applyFeedback(o, decision, { ...decision, event: 'correction', predictedCorrectly: false }), false); // once only
  assert.equal(model.profile.routines[0].correction, -1);
  // A decision this model never issued, or an unrelated warning, changes nothing.
  const foreign = { ...decision, incidentId: 'never-issued' };
  assert.equal(model.applyFeedback({ ...o, incidentId: 'never-issued' }, foreign, { ...foreign, event: 'correction', predictedCorrectly: false }), false);
  // Corrections stay inside +-2 over many answers.
  const m2 = seeded(4);
  for (let i = 0; i < 6; i++) wrong(m2, wifiVisit(`b${i}`, (i + 1) * 2 * COOLDOWN_MS));
  assert.ok(m2.profile.routines[0].correction >= -CORRECTION_LIMIT);
  const m3 = seeded(2, 0);
  for (let i = 0; i < 6; i++) wrong(m3, wifiVisit(`c${i}`, (i + 1) * 2 * COOLDOWN_MS), true);
  assert.ok(m3.profile.routines[0].correction <= CORRECTION_LIMIT);
});

test('a deliberate repeat eventually stays quiet, and a new intended use brings it back', () => {
  const model = seeded(3);
  const kinds: string[] = [];
  for (let i = 1; i <= 4; i++) {
    const o = wifiVisit(`rep${i}`, i * 2 * COOLDOWN_MS);
    kinds.push(model.decide(o).decision.kind);
    wrong(model, o);
  }
  assert.deepEqual(kinds, ['warning', 'warning', 'quiet', 'quiet']);
  model.learnIntended('wifi', morning);
  assert.equal(model.decide(wifiVisit('rep9', 20 * COOLDOWN_MS)).decision.kind, 'warning');
});

test('every other protection learns only from explicit corrections and respects its evidence rule', () => {
  const cases = [
    ['outgoingCall', fixtures.pocketCall.observation],
    ['stuck', fixtures.navigationLoop.observation],
    ['scam', fixtures.scamRequest.observation],
    ['familyCallback', fixtures.familyDecline.observation],
  ] as const;
  for (const [feature, base] of cases) {
    const model = new CalmGuardModel();
    const first = observe(base as never, `${feature}-1`, 1 * 2 * COOLDOWN_MS) as ObservationV1;
    const warned = model.decide(first).decision;
    assert.equal(warned.kind, 'warning', feature);
    assert.equal(model.applyFeedback(first, warned, { ...warned, event: 'dismissed' }), false);
    assert.equal(model.profile.routines.length, 0, `${feature} dismissal must not learn`);
    assert.equal(wrong(model, first), true);
    // Same strength evidence now falls under the threshold or learned-quiet rule after a "wrong" answer.
    const again = observe(base as never, `${feature}-2`, 2 * 2 * COOLDOWN_MS) as ObservationV1;
    const after = model.decide(again).decision;
    assert.ok(after.score < warned.score, feature);
  }
});

test('emergency and unclassified calls are fixed rules that no weight or feedback can change', () => {
  const pocket = fixtures.pocketCall.observation;
  const model = new CalmGuardModel();
  const service = observe(pocket as never, 'svc', 1, { emergency: 'service' } as never) as ObservationV1;
  const unknown = observe(pocket as never, 'unk', 1, { emergency: 'unknown' } as never) as ObservationV1;
  for (const o of [service, unknown]) {
    const { decision, trace } = model.decide(o);
    assert.equal(decision.kind, 'quiet');
    assert.equal(decision.predictedIntent, 'keepCall');
    assert.ok(trace.fixedRule);
  }
  const ice = observe(pocket as never, 'ice', 1, { emergency: 'personalEmergencyContact' } as never) as ObservationV1;
  const advisory = model.decide(ice).decision;
  assert.deepEqual([advisory.kind, advisory.mode], ['warning', 'advisory']);
  assert.ok(!advisory.choices.includes('endCall'));
  assert.equal(model.applyFeedback(ice, advisory, { ...advisory, event: 'correction', predictedCorrectly: false }), false);
  assert.equal(model.profile.routines.length, 0);
  const quietIce = observe(pocket as never, 'ice2', 1, { emergency: 'personalEmergencyContact', pocketEvidence: 'no' } as never) as ObservationV1;
  assert.equal(model.decide(quietIce).decision.kind, 'quiet');
  // Even after the owner says "wrong" to every ordinary pocket call, the emergency answers do not move.
  const ordinary = observe(pocket as never, 'ord', 2 * COOLDOWN_MS) as ObservationV1;
  wrong(model, ordinary); wrong(model, observe(pocket as never, 'ord2', 4 * COOLDOWN_MS) as ObservationV1);
  assert.equal(model.decide(observe(pocket as never, 'svc2', 9, { emergency: 'service' } as never) as ObservationV1).decision.kind, 'quiet');
  assert.equal(model.decide(observe(pocket as never, 'ice3', 9, { emergency: 'personalEmergencyContact' } as never) as ObservationV1).decision.kind, 'warning');
  // The call must still be dialing or ringing out.
  for (const facts of [{ callState: 'connected' }, { direction: 'incoming' }, { callState: 'unknown' }]) {
    assert.equal(new CalmGuardModel().decide(observe(pocket as never, 'x', 1, facts as never) as ObservationV1).decision.kind, 'quiet');
  }
});

test('guarded timeout needs native capability records for this target and build, otherwise advisory', () => {
  const o = fixtures.pocketCall.observation;
  const cap = (operation: CapabilityV1['operation'], over: Partial<CapabilityV1> = {}): CapabilityV1 =>
    ({ version: 1, target: 'oniro', build: 'b1', operation, status: 'available', permission: 'granted', evidence: 'native', ...over });
  const all = (['conditionalEnd', 'callDetails', 'overlay'] as const).map(op => cap(op));
  const guarded = evaluate(o, { routines: [] }, { capabilities: all, build: 'b1' }).decision;
  assert.deepEqual([guarded.mode, isDecision(guarded)], ['guardedTimeout', true]);
  assert.ok(guarded.choices.includes('keepCall') && guarded.choices.includes('endCall'));
  const variants: [string, Parameters<typeof evaluate>[2]][] = [
    ['none', {}], ['wrong build', { capabilities: all, build: 'b2' }],
    ['missing overlay', { capabilities: all.slice(0, 2), build: 'b1' }],
    ['denied', { capabilities: [...all.slice(0, 2), cap('overlay', { permission: 'denied', status: 'denied' })], build: 'b1' }],
    ['fixture evidence', { capabilities: all.map(c => ({ ...c, evidence: 'fixture' as const })), build: 'b1' }],
    ['other target', { capabilities: all.map(c => ({ ...c, target: 'pura70' as const })), build: 'b1' }],
  ];
  for (const [name, options] of variants) assert.equal(evaluate(o, { routines: [] }, options).decision.mode, 'advisory', name);
  // Weak evidence never gets a guarded end, even with every capability.
  const weak = observe(o as never, 'weak', 1, { unusualAction: 'no' } as never) as ObservationV1;
  assert.equal(evaluate(weak, { routines: [] }, { capabilities: all, build: 'b1' }).decision.kind, 'quiet');
});

test('disable, reset, duplicates and cooldown', () => {
  const model = seeded(4);
  const o = wifiVisit('d1', 2 * COOLDOWN_MS);
  const first = model.decide(o);
  assert.deepEqual(model.decide(o), first); // duplicate delivery, same answer
  const repeat = model.decide(wifiVisit('d2', 2 * COOLDOWN_MS + 1000));
  assert.equal(repeat.decision.kind, 'quiet');
  assert.ok(repeat.trace.suppressed);
  assert.equal(model.decide(wifiVisit('d3', 4 * COOLDOWN_MS)).decision.kind, 'warning');
  // Disabling the protection stops decisions, voids pending feedback and learning.
  const pending = model.decide(wifiVisit('d4', 8 * COOLDOWN_MS));
  model.setEnabled('wifi', false);
  assert.equal(model.applyFeedback(wifiVisit('d4', 8 * COOLDOWN_MS), pending.decision, { ...pending.decision, event: 'correction', predictedCorrectly: false }), false);
  assert.equal(model.decide(wifiVisit('d5', 12 * COOLDOWN_MS)).decision.reasons[0], 'disabled');
  model.learnIntended('wifi', morning);
  assert.equal(model.profile.routines[0].verifiedUses, 4);
  // Reset clears aggregates but keeps the toggle exactly as the owner left it.
  model.reset();
  assert.deepEqual(model.profile.routines, []);
  assert.equal(model.isEnabled('wifi'), false);
  model.setEnabled('wifi', true);
  assert.equal(model.decide(wifiVisit('d6', 16 * COOLDOWN_MS)).decision.score, 2);
  // Other protections are untouched by the Wi-Fi toggle.
  assert.equal(new CalmGuardModel().decide(fixtures.scamRequest.observation).decision.kind, 'warning');
});

test('invalid input fails closed and unknown facts never warn', () => {
  assert.throws(() => new CalmGuardModel().decide({ ...fixtures.savedPlace.observation, facts: { transport: 'cellular' } } as never), TypeError);
  assert.throws(() => evaluate(null as never, { routines: [] }), TypeError);
  const unknownScam = observe(fixtures.scamRequest.observation as never, 'u', 1, { method: 'unreadable' } as never) as ObservationV1;
  assert.equal(new CalmGuardModel().decide(unknownScam).decision.kind, 'quiet');
  const unknownWifi = wifiVisit('u2', 1, { wifiOn: 'unknown', transport: 'unknown' });
  assert.equal(new CalmGuardModel().decide(unknownWifi).decision.kind, 'quiet');
});

test('replay is deterministic, and reports priors vs learned decisions', () => {
  assert.deepEqual(fullReport(), fullReport());
  assert.deepEqual(benignTrace(50), benignTrace(50));
  const { owners: rows, benign } = fullReport();
  const anna = rows.find(r => r.owner === 'anna')!;
  assert.deepEqual(anna.changed.map(c => [c.name, c.priors, c.learned]), [['saved place, usual morning', 'quiet', 'warning']]);
  assert.equal(anna.learned.unnecessary, 0);
  assert.ok(anna.learned.misses < anna.priors.misses);
  for (const r of rows) assert.equal(r.learned.unnecessary, 0, r.owner);
  assert.equal(benign.unnecessaryWarnings, 0);
  assert.equal(benignReport(new CalmGuardModel(), 300).observations, 300);
  // Public fixtures carry only categorical words and opaque tokens: no string value looks like a number or contact.
  const strings = [...JSON.stringify([fullReport(), benignTrace(20), wifiVisit('p', 1)]).matchAll(/"([^"]*)"/g)].map(m => m[1]);
  for (const value of strings.filter(v => !/^ctx-[0-9a-f]{16}$/.test(v))) assert.ok(!/\d{5,}|@|\+\d/.test(value), value);
});

test('history replay refuses to answer a warning the model would not have shown', () => {
  assert.throws(() => replayHistory([{ kind: 'answered', observation: fixtures.reading.observation, predictedCorrectly: false }]), /did not warn/);
});

test('hard evidence gates cannot be bypassed even by maximum positive feedback (+2)', () => {
  const maxBoost = (feature: ObservationV1['feature']) => new CalmGuardModel({
    routines: [{ feature, bucketId: feature === 'wifi' ? HOME : null, localTimeBand: feature === 'wifi' ? 'morning' : 'any', verifiedUses: 4, correction: CORRECTION_LIMIT }],
  });
  // Outgoing call: unusualAction alone (without pocketEvidence) never warns.
  const noPocket = observe(fixtures.pocketCall.observation as never, 'hg-call', 1, { pocketEvidence: 'no', unusualAction: 'yes' } as never) as ObservationV1;
  assert.equal(maxBoost('outgoingCall').decide(noPocket).decision.kind, 'quiet');
  // Stuck: one navigation signal alone never warns, and madeProgress overrides all three signals.
  const oneStuck = observe(fixtures.navigationLoop.observation as never, 'hg-stuck1', 1, { repeatedBack: 'yes', screenCycle: 'no', retryWithoutProgress: 'no' } as never) as ObservationV1;
  assert.equal(maxBoost('stuck').decide(oneStuck).decision.kind, 'quiet');
  const progressing = observe(fixtures.navigationLoop.observation as never, 'hg-stuck2', 1, { repeatedBack: 'yes', screenCycle: 'yes', retryWithoutProgress: 'yes', madeProgress: 'yes' } as never) as ObservationV1;
  assert.equal(maxBoost('stuck').decide(progressing).decision.kind, 'quiet');
  // Scam: single cue never warns, and nativeWarning overrides all three cues.
  const oneScam = observe(fixtures.scamRequest.observation as never, 'hg-scam1', 1, { urgency: 'no', credentialRequest: 'yes', unusualPayment: 'no' } as never) as ObservationV1;
  assert.equal(maxBoost('scam').decide(oneScam).decision.kind, 'quiet');
  const nativeScam = observe(fixtures.scamRequest.observation as never, 'hg-scam2', 1, { urgency: 'yes', credentialRequest: 'yes', unusualPayment: 'yes', nativeWarning: 'yes' } as never) as ObservationV1;
  assert.deepEqual([maxBoost('scam').decide(nativeScam).decision.kind, maxBoost('scam').decide(nativeScam).decision.reasons[0]], ['quiet', 'nativeHandled']);
  // Family callback: localReject + unusualAction without mistouch stays quiet despite prior score 4.
  const noMistouch = observe(fixtures.familyDecline.observation as never, 'hg-fam', 1, { mistouch: 'no', unusualAction: 'yes' } as never) as ObservationV1;
  assert.equal(maxBoost('familyCallback').decide(noMistouch).decision.kind, 'quiet');
  // Wi-Fi: when Wi-Fi is already on, savedPlaceMatch without freshKnownNetwork stays quiet even with strong routine + boost.
  const wifiOnNoFresh = wifiVisit('hg-wifi', 1, { wifiOn: 'yes', savedPlaceMatch: 'yes', freshKnownNetwork: 'no' });
  assert.equal(maxBoost('wifi').decide(wifiOnNoFresh).decision.kind, 'quiet');
});

test('outgoingCall guardedTimeout downgrades to advisory after explicit negative feedback and never guards ICE', () => {
  const caps: CapabilityV1[] = (['conditionalEnd', 'callDetails', 'overlay'] as const).map(operation => ({
    version: 1, target: 'oniro', build: 'b1', operation, status: 'available', permission: 'granted', evidence: 'native',
  }));
  const model = new CalmGuardModel();
  const first = observe(fixtures.pocketCall.observation as never, 'gt1', 1 * COOLDOWN_MS) as ObservationV1;
  const d1 = model.decide(first, { capabilities: caps, build: 'b1' }).decision;
  assert.deepEqual([d1.kind, d1.mode, d1.score], ['warning', 'guardedTimeout', 5]);
  assert.equal(model.applyFeedback(first, d1, { ...d1, event: 'correction', predictedCorrectly: false }), true);
  // Correction -1 drops score from 5 to 4: still warns, but below GUARD_AT so it downgrades to advisory.
  const second = observe(fixtures.pocketCall.observation as never, 'gt2', 3 * COOLDOWN_MS) as ObservationV1;
  const d2 = model.decide(second, { capabilities: caps, build: 'b1' }).decision;
  assert.deepEqual([d2.kind, d2.mode, d2.score], ['warning', 'advisory', 4]);
  assert.ok(!d2.choices.includes('endCall'));
  // ICE with pocket evidence is always advisory even with full native capabilities.
  const ice = observe(fixtures.pocketCall.observation as never, 'gt-ice', 5 * COOLDOWN_MS, { emergency: 'personalEmergencyContact' } as never) as ObservationV1;
  const dIce = model.decide(ice, { capabilities: caps, build: 'b1' }).decision;
  assert.deepEqual([dIce.kind, dIce.mode], ['warning', 'advisory']);
  assert.ok(!dIce.choices.includes('endCall'));
});

test('scam OCR penalty (-1) and explicit feedback boundary', () => {
  const model = new CalmGuardModel();
  const ocr1 = observe(fixtures.scamRequest.observation as never, 'ocr1', 1 * COOLDOWN_MS, {
    method: 'ocr', urgency: 'yes', credentialRequest: 'no', unusualPayment: 'yes',
  } as never) as ObservationV1;
  // +2 urgency +3 unusualPayment -1 ocr = 4 -> warns.
  const first = model.decide(ocr1).decision;
  assert.deepEqual([first.kind, first.score], ['warning', 4]);
  assert.equal(model.applyFeedback(ocr1, first, { ...first, event: 'correction', predictedCorrectly: false }), true);
  // Correction -1 drops score to 3 -> stays quiet on the same OCR strength.
  const ocr2 = observe(fixtures.scamRequest.observation as never, 'ocr2', 3 * COOLDOWN_MS, {
    method: 'ocr', urgency: 'yes', credentialRequest: 'no', unusualPayment: 'yes',
  } as never) as ObservationV1;
  assert.deepEqual([model.decide(ocr2).decision.kind, model.decide(ocr2).decision.score], ['quiet', 3]);
});

test('cooldown exact boundary and isolation across places and protections', () => {
  const otherPlace = 'ctx-0000000000000002';
  const model = new CalmGuardModel({
    routines: [
      { feature: 'wifi', bucketId: HOME, localTimeBand: 'morning', verifiedUses: 4, correction: 0 },
      { feature: 'wifi', bucketId: otherPlace, localTimeBand: 'morning', verifiedUses: 4, correction: 0 },
    ],
  });
  const t0 = 1_000_000;
  assert.equal(model.decide(wifiVisit('cd1', t0)).decision.kind, 'warning');
  // 1 ms before cooldown expires -> suppressed.
  assert.equal(model.decide(wifiVisit('cd2', t0 + COOLDOWN_MS - 1)).decision.kind, 'quiet');
  // Different saved place at the same time is NOT suppressed by HOME cooldown.
  const other = { ...wifiVisit('cd-other', t0 + 1000), context: { bucketId: otherPlace, localTimeBand: 'morning' as const } };
  assert.equal(model.decide(other).decision.kind, 'warning');
  // Different protection at the same time is NOT suppressed by Wi-Fi cooldown.
  const scam = observe(fixtures.scamRequest.observation as never, 'cd-scam', t0 + 2000) as ObservationV1;
  assert.equal(model.decide(scam).decision.kind, 'warning');
  // At exact COOLDOWN_MS -> allowed again.
  assert.equal(model.decide(wifiVisit('cd3', t0 + COOLDOWN_MS)).decision.kind, 'warning');
});

test('learnIntended caps stored uses, lifts negative correction toward zero only, and tampered feedback is ignored', () => {
  const model = seeded(6, -2);
  for (let i = 0; i < 5; i++) model.learnIntended('wifi', morning);
  assert.equal(model.profile.routines[0].verifiedUses, 8); // MAX_STORED_USES
  assert.equal(model.profile.routines[0].correction, 0); // never lifted above 0 by learnIntended
  const o = wifiVisit('tamper1', 1 * COOLDOWN_MS);
  const { decision } = model.decide(o);
  assert.equal(decision.kind, 'warning');
  assert.equal(model.applyFeedback(o, { ...decision, score: decision.score + 1 }, { ...decision, event: 'correction', predictedCorrectly: false }), false);
  assert.equal(model.applyFeedback(o, { ...decision, predictedIntent: 'useKnownWifi' }, { ...decision, event: 'correction', predictedCorrectly: false }), false);
  assert.equal(model.profile.routines[0].correction, 0);
  // Disabling and re-enabling preserves learned profile while clearing cooldown.
  model.setEnabled('wifi', false);
  model.setEnabled('wifi', true);
  assert.equal(model.profile.routines[0].verifiedUses, 8);
  assert.equal(model.decide(wifiVisit('tamper2', 1 * COOLDOWN_MS + 100)).decision.kind, 'warning');
});
