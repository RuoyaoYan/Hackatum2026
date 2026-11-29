// Builds ets/scam-native-cases.json: synthetic screen text, the expected v1 scam facts, and (when a profile
// model is supplied) the decision that model makes. A native test can feed each case's lines through
// ScamCheck.ets and the ArkTS model and compare the fields.
//   node Huawei/CalmGuard/workstreams/scam/native-cases.mts [--model <profile/model.mts>] [--revision <sha>] [--write]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DecisionV1, ObservationV1 } from '../../contract/v1.mts';
import { collectLines } from './cues.mts';
import { accessibleLines } from './page-text.mts';
import { ScreenCheck } from './screen-check.mts';
import type { ScamObservation, ScreenState } from './screen-check.mts';

export interface NativeCase { name: string; surface: 'browser' | 'whatsapp' | 'gmail'; lines: string[]; expectedFacts: ScamObservation['facts'] }

const page = (file: string) => accessibleLines(readFileSync(new URL(`./pages/${file}`, import.meta.url), 'utf8'));
const sources: Omit<NativeCase, 'expectedFacts'>[] = [
  { name: 'page-urgent-payment', surface: 'browser', lines: page('urgent-payment.html') },
  { name: 'page-payment-reminder', surface: 'browser', lines: page('payment-reminder.html') },
  { name: 'kickoff-suspicious', surface: 'browser', lines: ['Urgent! Send your password to finish.'] },
  { name: 'kickoff-benign', surface: 'browser', lines: ['Urgent library notice. The building will close early.'] },
  { name: 'chat-grandchild-gift-cards', surface: 'whatsapp', lines: ['Grandma it is me, I need 3000 euro today.', 'Please buy gift cards and send me the codes.'] },
  { name: 'chat-family-dinner', surface: 'whatsapp', lines: ['Dinner is at 7 today, can you bring the salad?'] },
  { name: 'mail-bank-pin', surface: 'gmail', lines: ['Unusual sign-in detected.', 'Confirm your PIN within 24 hours or your account will be suspended.'] },
  { name: 'mail-bank-safety-notice', surface: 'gmail', lines: ['Your statement is ready.', 'We will never ask for your PIN or password by email.'] },
  { name: 'unreadable-canvas', surface: 'browser', lines: [] },
];

const screen = (surface: NativeCase['surface'], revisionId: string): ScreenState => ({
  target: 'oniro', surface, screenOn: true, unlocked: true, protection: 'clear', foreground: true, settled: true,
  nativeWarning: false, enabled: true, automaticOptIn: false, safeLocalOcrAvailable: false, generation: 0, revisionId,
});

export function buildCases(): NativeCase[] {
  return sources.map(source => {
    const check = new ScreenCheck(() => 0, 'native');
    const text = collectLines(source.lines);
    const { observation } = check.check(screen(source.surface, source.name), 'manual',
      { readText: () => text, readOnceWithLocalOcr: () => null });
    if (!observation) throw new Error(`No observation for ${source.name}`);
    return { ...source, expectedFacts: observation.facts };
  });
}

interface ModelLike { decide(o: ObservationV1): { decision: DecisionV1 } }
async function main(argv: string[]): Promise<void> {
  const value = (flag: string) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : undefined; };
  const modelPath = value('--model');
  let decide: ((o: ObservationV1) => DecisionV1) | undefined;
  if (modelPath) {
    const { CalmGuardModel } = await import(pathToFileURL(resolve(modelPath)).href) as { CalmGuardModel: new () => ModelLike };
    decide = o => new CalmGuardModel().decide(o).decision;
  }
  const cases = buildCases().map(c => {
    if (!decide) return c;
    const check = new ScreenCheck(() => 0, 'native');
    const text = collectLines(c.lines);
    const { observation } = check.check(screen(c.surface, c.name), 'manual', { readText: () => text, readOnceWithLocalOcr: () => null });
    const d = decide(observation as ObservationV1);
    return { ...c, expectedDecision: { kind: d.kind, predictedIntent: d.predictedIntent, reasons: d.reasons, choices: d.choices, mode: d.mode } };
  });
  const out = {
    version: 1,
    note: 'Synthetic content only. expectedFacts come from cues.mts and must match ScamCheck.ets. expectedDecision comes from the profile model named in decisionModel.',
    decisionModel: modelPath ? `profile/model.mts ${value('--revision') ?? 'unknown revision'}` : null,
    screenDefaults: screen('browser', 'case-name'),
    cases,
  };
  const json = JSON.stringify(out, null, 2) + '\n';
  if (argv.includes('--write')) writeFileSync(new URL('./ets/scam-native-cases.json', import.meta.url), json);
  else process.stdout.write(json);
}

if (import.meta.main) await main(process.argv.slice(2));
