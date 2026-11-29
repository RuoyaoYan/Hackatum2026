// Runs the ArkTS source (ets/ScamCheck.ets) in Node and checks it against cues.mts and screen-check.mts.
// ArkTS is a TypeScript subset, so Node's type stripping can load a copy of the file as .mts.
// This proves behavioural equivalence only. It does not prove the file compiles with the OpenHarmony SDK.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { FakeClock } from '../../contract/fixtures.mts';
import { isObservation } from '../../contract/v1.mts';
import { CheckScheduler, SETTLE_MS } from './check-scheduler.mts';
import { analyze, collectLines } from './cues.mts';
import { buildCases } from './native-cases.mts';
import { ScreenCheck } from './screen-check.mts';
import type { ScreenReader, ScreenState } from './screen-check.mts';

const source = readFileSync(new URL('./ets/ScamCheck.ets', import.meta.url), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'calmguard-scam-ets-'));
writeFileSync(join(dir, 'ScamCheck.mts'), source);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the ArkTS module is loaded from a temporary copy
const ets: any = await import(pathToFileURL(join(dir, 'ScamCheck.mts')).href);
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));
const samples = [
  ...buildCases().map(c => collectLines(c.lines)),
  'We will never ask for your PIN or password.', 'Confirm your PIN now to keep the account.',
  'Do not ignore this notice, pay with Steam cards today.', 'Transfer your savings to a safe account.',
  'Your package will arrive today between 14:00 and 16:00.', 'Sale ends today! Twenty percent off all coats.',
  'Immediately after you sign in you can see your points balance.', 'Zahle sofort 2,99 Euro Zollgebühr über den Link.',
  'Bitte bestätigen Sie Ihre TAN sofort.', 'URGENT! Urgent! Act now. Pay now.', 'Con​firm your P​IN now.', '',
];

test('ArkTS cue analysis matches the TypeScript rules on every sample', () => {
  for (const text of samples) {
    const ts = analyze(text);
    const ark = ets.analyzeText(text);
    assert.deepEqual([ark.urgency, ark.credentialRequest, ark.unusualPayment], [ts.urgency, ts.credentialRequest, ts.unusualPayment], text);
    assert.deepEqual([ark.urgencyEvidence, ark.credentialEvidence, ark.paymentEvidence],
      [ts.evidence.urgency, ts.evidence.credentialRequest, ts.evidence.unusualPayment], text);
  }
  assert.equal(ets.collectLines(['Pay now', 'Pay now', ' pay now ', '', 'Details']), collectLines(['Pay now', 'Pay now', ' pay now ', '', 'Details']));
});

test('ArkTS screen check matches the TypeScript check through the OCR budget and permission cases', () => {
  const base: ScreenState = { target: 'oniro', surface: 'browser', screenOn: true, unlocked: true, protection: 'clear',
    foreground: true, settled: true, nativeWarning: false, enabled: true, automaticOptIn: true, safeLocalOcrAvailable: true,
    generation: 0, revisionId: 'r-0' };
  const scam = collectLines(buildCases()[0].lines);
  const steps: [Partial<ScreenState>, 'manual' | 'automatic', string | null, string | null, number][] = [
    [{ revisionId: 'r-1' }, 'manual', scam, null, 0],
    [{ revisionId: 'r-2' }, 'automatic', '', scam, 0],
    [{ revisionId: 'r-2' }, 'automatic', '', scam, 10],
    [{ revisionId: 'r-3' }, 'automatic', '', scam, 20],
    [{ revisionId: 'r-4' }, 'automatic', '', scam, 30000],
    [{ revisionId: 'r-5', safeLocalOcrAvailable: false }, 'manual', null, scam, 30001],
    [{ revisionId: 'r-6', protection: 'protected' }, 'manual', scam, scam, 30002],
    [{ revisionId: 'r-7', surface: 'whatsapp' }, 'manual', scam, null, 30003],
    [{ revisionId: 'r-8', surface: 'gmail', automaticOptIn: false }, 'automatic', scam, null, 30004],
    [{ revisionId: 'r-9', surface: 'unsupported' }, 'manual', scam, null, 30005],
    [{ revisionId: 'r-10', safeLocalOcrAvailable: false }, 'automatic', '', null, 30006],
    [{ revisionId: 'r-10', safeLocalOcrAvailable: false }, 'automatic', scam, null, 30007],
    [{ revisionId: 'r-10', safeLocalOcrAvailable: false }, 'automatic', scam, null, 30008],
  ];
  const clock = new FakeClock();
  const ts = new ScreenCheck(() => clock.now(), 'native');
  const ark = new ets.ScamScreenCheck('native');
  for (const [change, trigger, text, ocr, atMs] of steps) {
    clock.advance(atMs - clock.now());
    const reader: ScreenReader = { readText: () => text, readOnceWithLocalOcr: () => ocr };
    const state = new ets.ScreenState();
    Object.assign(state, { ...base, ...change });
    const a = ts.check({ ...base, ...change }, trigger, reader);
    const b = ark.check(state, trigger, reader, atMs);
    assert.deepEqual(plain(b), plain(a), JSON.stringify(change));
    if (b.observation) assert.ok(isObservation(plain(b.observation)));
  }
  assert.deepEqual(plain(ark.stats), plain(ts.stats));
});

test('ArkTS scheduler produces the same settle, cancel and ignore trace as the TypeScript scheduler', () => {
  const base: ScreenState = { target: 'oniro', surface: 'browser', screenOn: true, unlocked: true, protection: 'clear',
    foreground: true, settled: true, nativeWarning: false, enabled: true, automaticOptIn: true, safeLocalOcrAvailable: true,
    generation: 0, revisionId: 'p-0' };
  const clock = new FakeClock();
  const ts = new CheckScheduler(() => clock.now());
  const ark = new ets.CheckScheduler(SETTLE_MS);
  const arkState = (change: Partial<ScreenState>) => Object.assign(new ets.ScreenState(), { ...base, ...change });
  const steps: [number, string, Partial<ScreenState> | string][] = [
    [0, 'change', { revisionId: 'p-1' }], [1000, 'change', { revisionId: 'p-2' }], [2499, 'due', ''], [2500, 'due', ''],
    [2500, 'change', { revisionId: 'p-3' }], [2600, 'cancel', 'screenOff'], [4100, 'due', ''],
    [4100, 'change', { revisionId: 'p-4' }], [4200, 'cancel', 'windowChange'], [4200, 'change', { protection: 'protected' }],
    [4300, 'change', { nativeWarning: true }], [4400, 'change', { automaticOptIn: false }], [4500, 'change', { surface: 'whatsapp' }],
    [4600, 'change', { unlocked: false }], [6000, 'due', ''],
  ];
  for (const [atMs, action, arg] of steps) {
    clock.advance(atMs - clock.now());
    if (action === 'change' && typeof arg !== 'string') { ts.contentChanged({ ...base, ...arg }); ark.contentChanged(arkState(arg), atMs); }
    if (action === 'cancel' && typeof arg === 'string') { ts.cancel(arg as 'screenOff'); ark.cancel(arg, atMs); }
    if (action === 'due') assert.deepEqual(plain(ark.due(atMs)), plain(ts.due()), `due at ${atMs}`);
    assert.equal(ark.hasPending(), ts.pending, `pending after ${action} at ${atMs}`);
  }
  assert.deepEqual(plain(ark.trace), plain(ts.trace));
});

test('the emulator harness carries an identical copy of ScamCheck.ets', () => {
  const copy = readFileSync(new URL('./harness/entry/src/main/ets/scam/ScamCheck.ets', import.meta.url), 'utf8');
  assert.equal(copy.replace(/\r\n/g, '\n'), source.replace(/\r\n/g, '\n'), 'Copy ets/ScamCheck.ets into the harness after changing it.');
});

test('native cases file matches the current rules', () => {
  const file = JSON.parse(readFileSync(new URL('./ets/scam-native-cases.json', import.meta.url), 'utf8'));
  const current = buildCases();
  assert.deepEqual(file.cases.map((c: { name: string; lines: string[]; expectedFacts: unknown }) => [c.name, c.lines, c.expectedFacts]),
    current.map(c => [c.name, c.lines, c.expectedFacts]));
  for (const c of file.cases) assert.deepEqual(plain(ets.analyzeText(ets.collectLines(c.lines))).urgency, analyze(collectLines(c.lines)).urgency);
});
