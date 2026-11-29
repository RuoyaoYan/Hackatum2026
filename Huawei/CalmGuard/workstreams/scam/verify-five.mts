// Runs one warning case and one quiet case per protection, plus missing-permission cases, through a
// prediction model with the v1 interface. Every row is labelled with where it ran.
//   node Huawei/CalmGuard/workstreams/scam/verify-five.mts --model <path to profile/model.mts> [--json]
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { fixtures } from '../../contract/fixtures.mts';
import type { CapabilityV1, DecisionV1, Feature, ObservationV1, RoutineContextV1 } from '../../contract/v1.mts';

export interface DecideOptionsLike { capabilities?: readonly CapabilityV1[]; build?: string }
export interface ModelLike {
  decide(observation: ObservationV1, options?: DecideOptionsLike): { decision: DecisionV1 } | DecisionV1;
  setEnabled?(feature: Feature, enabled: boolean): void;
  // The owner clearly turned Wi-Fi on themselves at this saved place and time band before.
  learnIntended?(feature: 'wifi', context: RoutineContextV1): void;
}
/** Earlier intended Wi-Fi uses at the saved place before the warning case, as a habit would build up. */
export const WIFI_HABIT_USES = 3;
export type ResultOrigin = 'fixture' | 'emulator' | 'phone';
export interface Row {
  origin: ResultOrigin;
  feature: Feature;
  case: string;
  expect: string;
  actual: string;
  pass: boolean;
}

export const pairs = [
  { feature: 'outgoingCall', warn: 'pocketCall', quiet: 'emergencyCall' },
  { feature: 'wifi', warn: 'savedPlace', quiet: 'nativeReconnect' },
  { feature: 'stuck', warn: 'navigationLoop', quiet: 'reading' },
  { feature: 'scam', warn: 'scamRequest', quiet: 'benignNotice' },
  { feature: 'familyCallback', warn: 'familyDecline', quiet: 'remoteHangup' },
] as const satisfies readonly { feature: Feature; warn: keyof typeof fixtures; quiet: keyof typeof fixtures }[];

function decisionOf(result: { decision: DecisionV1 } | DecisionV1): DecisionV1 {
  return 'decision' in result ? result.decision : result;
}
function summary(d: DecisionV1): string {
  return `${d.kind}/${d.mode} ${d.reasons.join('+')}`;
}

export function verifyFive(createModel: () => ModelLike, origin: ResultOrigin = 'fixture'): Row[] {
  const rows: Row[] = [];
  const run = (feature: Feature, name: string, expect: string, observation: ObservationV1,
    check: (d: DecisionV1) => boolean, prepare?: (m: ModelLike) => boolean, options?: DecideOptionsLike) => {
    const model = createModel(); // a fresh owner per case, so cooldowns and duplicates cannot leak
    if (prepare && !prepare(model)) {
      rows.push({ origin, feature, case: name, expect, actual: 'model has no toggle', pass: false });
      return;
    }
    const d = decisionOf(model.decide(structuredClone(observation), options));
    rows.push({ origin, feature, case: name, expect, actual: summary(d), pass: check(d) });
  };
  for (const pair of pairs) {
    if (pair.feature === 'wifi') {
      // The saved-place warning depends on the owner's routine, so the owner first builds one.
      const observation = fixtures[pair.warn].observation;
      run(pair.feature, `${pair.warn} after ${WIFI_HABIT_USES} intended uses`, 'warning', observation, d => d.kind === 'warning',
        m => {
          if (!m.learnIntended) return true; // a model without routines must warn on the fixture alone
          for (let i = 0; i < WIFI_HABIT_USES; i++) m.learnIntended('wifi', observation.context);
          return true;
        });
      run(pair.feature, `${pair.warn} for a new owner`, 'quiet or warning', observation, () => true);
    } else {
      run(pair.feature, pair.warn, 'warning', fixtures[pair.warn].observation, d => d.kind === 'warning');
    }
    run(pair.feature, pair.quiet, 'quiet', fixtures[pair.quiet].observation, d => d.kind === 'quiet');
    // Missing permission: the owner turned the protection off, or the OS revoked its access.
    run(pair.feature, `${pair.warn} with protection off`, 'quiet disabled', fixtures[pair.warn].observation,
      d => d.kind === 'quiet' && d.reasons.includes('disabled'),
      m => { if (!m.setEnabled) return false; m.setEnabled(pair.feature, false); return true; });
  }
  // No conditional-end, call-details and overlay proofs for this build: never a guarded timeout.
  run('outgoingCall', 'pocketCall without call capabilities', 'not guardedTimeout',
    fixtures.pocketCall.observation, d => d.mode !== 'guardedTimeout', undefined, { capabilities: [], build: 'unverified' });
  // No accessibility text and no OCR grant: the scam check reports an unreadable screen.
  const unreadable = structuredClone(fixtures.scamRequest.observation);
  if (unreadable.feature === 'scam') {
    unreadable.incidentId = 'scam-unreadable';
    unreadable.facts = { method: 'unreadable', urgency: 'unknown', credentialRequest: 'unknown',
      unusualPayment: 'unknown', nativeWarning: 'no' };
  }
  run('scam', 'unreadable screen without OCR grant', 'quiet', unreadable, d => d.kind === 'quiet');
  return rows;
}

export function formatRows(rows: readonly Row[]): string {
  const lines = rows.map(r => `${r.pass ? 'PASS' : 'FAIL'}  [${r.origin}] ${r.feature.padEnd(14)} ${r.case.padEnd(40)} expect ${r.expect.padEnd(18)} got ${r.actual}`);
  const passed = rows.filter(r => r.pass).length;
  return [...lines, `${passed}/${rows.length} rows passed`].join('\n');
}

async function main(argv: string[]): Promise<number> {
  const at = argv.indexOf('--model');
  if (at < 0 || !argv[at + 1]) {
    console.error('Usage: node verify-five.mts --model <path to a module exporting CalmGuardModel> [--json]');
    return 2;
  }
  const module = await import(pathToFileURL(resolve(argv[at + 1])).href) as { CalmGuardModel?: new () => ModelLike };
  if (typeof module.CalmGuardModel !== 'function') {
    console.error('The module does not export a CalmGuardModel class.');
    return 2;
  }
  const Model = module.CalmGuardModel;
  const rows = verifyFive(() => new Model());
  console.log(argv.includes('--json') ? JSON.stringify(rows, null, 2) : formatRows(rows));
  return rows.every(r => r.pass) ? 0 : 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
