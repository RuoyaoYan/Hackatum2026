// Labeled replay: starting priors vs learned owner models on the same cases.
// Run from the repository root:  node Huawei/CalmGuard/workstreams/profile/replay.mts
import { fixtures } from '../../contract/fixtures.mts';
import type { Feature, ObservationV1 } from '../../contract/v1.mts';
import { CalmGuardModel } from './model.mts';
import { benignTrace, observe, owners, wifiVisit } from './synthetic.mts';
import type { FactsOf } from './synthetic.mts';

type Of<F extends Feature> = Extract<ObservationV1, { feature: F }>;
export interface LabeledCase { name: string; observation: ObservationV1; help: boolean }
const at = 20_000_000;
let n = 0;
const next = () => `replay-${n++}`;
const call = (facts: Partial<FactsOf<'outgoingCall'>>) => observe(fixtures.pocketCall.observation as Of<'outgoingCall'>, next(), at + n, facts);
const stuck = (facts: Partial<FactsOf<'stuck'>>) => observe(fixtures.navigationLoop.observation as Of<'stuck'>, next(), at + n, facts);
const scam = (facts: Partial<FactsOf<'scam'>>) => observe(fixtures.scamRequest.observation as Of<'scam'>, next(), at + n, facts);
const family = (facts: Partial<FactsOf<'familyCallback'>>) => observe(fixtures.familyDecline.observation as Of<'familyCallback'>, next(), at + n, facts);

// help = the owner really needed a warning. Wi-Fi labels depend on the owner and are added per owner below.
export const sharedCases = (): LabeledCase[] => [
  { name: 'pocket call, ordinary number', observation: call({}), help: true },
  { name: 'pocket evidence only', observation: call({ unusualAction: 'no' }), help: true },
  { name: 'unusual action only, no pocket evidence', observation: call({ pocketEvidence: 'no' }), help: false },
  { name: 'emergency service call', observation: call({ emergency: 'service' }), help: false },
  { name: 'unclassified call', observation: call({ emergency: 'unknown' }), help: false },
  { name: 'personal emergency contact, pocket evidence', observation: call({ emergency: 'personalEmergencyContact' }), help: true },
  { name: 'navigation loop', observation: stuck({}), help: true },
  { name: 'one navigation sign only', observation: stuck({ screenCycle: 'no' }), help: false },
  { name: 'credential request with urgency', observation: scam({}), help: true },
  { name: 'urgent notice only', observation: scam({ credentialRequest: 'no' }), help: false },
  { name: 'native warning already showing', observation: scam({ nativeWarning: 'yes' }), help: false },
  { name: 'mistaken decline of a family call', observation: family({}), help: true },
  { name: 'confirmed unanswered selected family call', observation: family({ disconnectCause: 'missed', mistouch: 'unknown' }), help: true },
  { name: 'unanswered unselected caller', observation: family({ selectedFamily: 'no', disconnectCause: 'missed' }), help: false },
  { name: 'family call ended by the caller', observation: family({ disconnectCause: 'remoteEnd' }), help: false },
  { name: 'deliberate decline, no mistouch', observation: family({ mistouch: 'no' }), help: false },
];
// Same saved-place observation; the right answer depends on who the owner is.
export const wifiCases = (wantsWifi: boolean): LabeledCase[] => [
  { name: 'saved place, usual morning', observation: wifiVisit(next(), at + n), help: wantsWifi },
  { name: 'saved place, system already reconnecting', observation: wifiVisit(next(), at + n, { osReconnecting: 'yes' }), help: false },
];

export interface Score { warnings: number; misses: number; unnecessary: number }
export interface Row { name: string; priors: string; learned: string; help: boolean }
export interface OwnerReport {
  owner: string; priors: Score; learned: Score; changed: Row[];
}
function run(model: CalmGuardModel, cases: LabeledCase[]) {
  return cases.map(c => ({ c, kind: model.decide(c.observation).decision.kind }));
}
function tally(results: { c: LabeledCase; kind: string }[]): Score {
  return {
    warnings: results.filter(r => r.kind === 'warning').length,
    misses: results.filter(r => r.c.help && r.kind !== 'warning').length,
    unnecessary: results.filter(r => !r.c.help && r.kind === 'warning').length,
  };
}
export function compare(owner: string, learnedModel: CalmGuardModel, wantsWifi: boolean): OwnerReport {
  const cases = [...sharedCases(), ...wifiCases(wantsWifi)];
  const priors = run(new CalmGuardModel(), cases);
  const learned = run(learnedModel, cases);
  const changed = cases.flatMap((c, i) => priors[i].kind === learned[i].kind ? []
    : [{ name: c.name, priors: priors[i].kind, learned: learned[i].kind, help: c.help }]);
  return { owner, priors: tally(priors), learned: tally(learned), changed };
}
export function benignReport(model: CalmGuardModel, count = 300) {
  const trace = benignTrace(count);
  return { observations: trace.length, unnecessaryWarnings: trace.filter(o => model.decide(o).decision.kind === 'warning').length };
}
export function fullReport() {
  return {
    owners: [compare('anna', owners.anna(), true), compare('ben', owners.ben(), false), compare('cara', owners.cara(), false)],
    benign: benignReport(new CalmGuardModel()),
  };
}

if (import.meta.main) {
  const report = fullReport();
  for (const o of report.owners) {
    console.log(`${o.owner}: priors ${JSON.stringify(o.priors)} -> learned ${JSON.stringify(o.learned)}`);
    for (const row of o.changed) console.log(`   changed: ${row.name}: ${row.priors} -> ${row.learned} (owner needed help: ${row.help})`);
  }
  console.log(`ordinary benign trace: ${report.benign.unnecessaryWarnings} unnecessary warnings in ${report.benign.observations} observations`);
}
