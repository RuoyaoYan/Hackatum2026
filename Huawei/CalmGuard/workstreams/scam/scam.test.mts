import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FakeClock, fixtures } from '../../contract/fixtures.mts';
import { isObservation } from '../../contract/v1.mts';
import type { DecisionV1 } from '../../contract/v1.mts';
import { CheckScheduler, SETTLE_MS } from './check-scheduler.mts';
import { analyze, collectLines, cueCount } from './cues.mts';
import { accessibleLines } from './page-text.mts';
import { OCR_COOLDOWN_MS, ScreenCheck } from './screen-check.mts';
import type { ScreenReader, ScreenState } from './screen-check.mts';
import { formatRows, verifyFive } from './verify-five.mts';
import type { ModelLike } from './verify-five.mts';

const page = (name: string) => collectLines(accessibleLines(readFileSync(new URL(`./pages/${name}`, import.meta.url), 'utf8')));
const scamPage = page('urgent-payment.html');
const reminderPage = page('payment-reminder.html');
const screen: ScreenState = {
  target: 'oniro', surface: 'browser', foreground: true, screenOn: true, unlocked: true, protection: 'clear',
  settled: true, enabled: true, nativeWarning: false, automaticOptIn: true, safeLocalOcrAvailable: true,
  generation: 0, revisionId: 'page-a',
};
function reader(text: string | null, ocr: string | null = null) {
  const counts = { accessible: 0, ocr: 0 };
  const port: ScreenReader = {
    readText() { counts.accessible++; return text; },
    readOnceWithLocalOcr() { counts.ocr++; return ocr; },
  };
  return { port, counts };
}

test('fake urgent payment page raises three distinct cues from accessible text', () => {
  const cues = analyze(scamPage);
  assert.deepEqual([cues.urgency, cues.credentialRequest, cues.unusualPayment], ['yes', 'yes', 'yes']);
  assert.deepEqual(cues.evidence.credentialRequest, ['pin-tan']);
  assert.deepEqual(cues.evidence.unusualPayment, ['gift-card']);
  assert.ok(cueCount(cues) >= 2);
});

test('legitimate reminder with the same words raises no cue', () => {
  // It repeats "urgent", "payment", "PIN", "passwords" and "gift cards" in reassuring or negated clauses.
  const cues = analyze(reminderPage);
  assert.deepEqual([cues.urgency, cues.credentialRequest, cues.unusualPayment], ['no', 'no', 'no']);
  assert.equal(cueCount(cues), 0);
});

test('manual Check this screen returns minimized facts, reads text once and never captures', () => {
  for (const [text, expected] of [[scamPage, ['yes', 'yes', 'yes']], [reminderPage, ['no', 'no', 'no']]] as const) {
    const check = new ScreenCheck(() => 0);
    const { port, counts } = reader(text);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() => { throw new Error('The scam check must not open links.'); }) as typeof fetch;
    try {
      const { observation, skipped } = check.check({ ...screen, automaticOptIn: false }, 'manual', port);
      assert.equal(skipped, null);
      assert.ok(observation && isObservation(observation));
      assert.equal(observation.facts.method, 'text');
      assert.deepEqual([observation.facts.urgency, observation.facts.credentialRequest, observation.facts.unusualPayment], expected);
      const wire = JSON.stringify(observation);
      for (const word of ['Nordstadt', 'NE-48213', '89.40', 'gift', 'PIN', 'invalid']) assert.equal(wire.includes(word), false);
      assert.deepEqual(counts, { accessible: 1, ocr: 0 });
    } finally {
      globalThis.fetch = originalFetch;
    }
  }
});

test('paired sentences: one cue word alone or a negated request is not evidence', () => {
  const quiet = [
    'We will never ask for your PIN or password.',
    'Never share your one-time code with anyone.',
    'Pay by bank transfer to the account on your contract.',
    'This is not urgent and your account will not be closed.',
    'Gift cards make a nice present.',
    'Wir fragen niemals nach Ihrer PIN oder TAN.',
  ];
  for (const text of quiet) {
    const cues = analyze(text);
    assert.equal(cues.credentialRequest, 'no', text);
    assert.equal(cues.unusualPayment, 'no', text);
  }
  assert.equal(analyze('This is not urgent and your account will not be closed.').urgency, 'no');
  const warn: [string, 'credentialRequest' | 'unusualPayment' | 'urgency'][] = [
    ['Confirm your PIN now to keep the account.', 'credentialRequest'],
    ['Reply with the verification code we just sent.', 'credentialRequest'],
    ['Do not ignore this notice, pay with Steam cards today.', 'unusualPayment'],
    ['Transfer your savings to a safe account.', 'unusualPayment'],
    ['Send 0.01 bitcoin to the wallet address below.', 'unusualPayment'],
    ['Your account will be suspended within 24 hours.', 'urgency'],
    ['Bitte bestätigen Sie Ihre TAN sofort.', 'credentialRequest'],
  ];
  for (const [text, cue] of warn) assert.equal(analyze(text)[cue], 'yes', text);
});

test('repeated cue words count once and hidden characters do not hide them', () => {
  const repeated = analyze('URGENT! Urgent! urgent!! Act now. Pay now.');
  assert.equal(repeated.urgency, 'yes');
  assert.equal(cueCount(repeated), 1);
  assert.equal(analyze('Con​firm your P​IN now.').credentialRequest, 'yes');
  assert.equal(analyze('Pay with gift cards').unusualPayment, 'yes');
  assert.equal(collectLines(['Pay now', 'Pay now', ' pay now ', '', 'Details']), 'Pay now\nDetails');
});

test('OCR runs only when text is insufficient, once per eligible change and within the budget', () => {
  const clock = new FakeClock();
  const check = new ScreenCheck(() => clock.now());
  const { port, counts } = reader('', scamPage); // canvas-like page without accessible text
  assert.equal(check.check({ ...screen, revisionId: 'canvas-a' }, 'automatic', port).observation?.facts.method, 'ocr');
  assert.equal(check.check({ ...screen, revisionId: 'canvas-a' }, 'automatic', port).skipped, 'duplicate');
  assert.equal(check.check({ ...screen, revisionId: 'canvas-b' }, 'automatic', port).skipped, 'ocrBudget');
  clock.advance(OCR_COOLDOWN_MS);
  assert.equal(check.check({ ...screen, revisionId: 'canvas-c' }, 'automatic', port).observation?.facts.method, 'ocr');
  assert.deepEqual(counts, { accessible: 3, ocr: 2 }); // the duplicate is skipped before any read
  assert.equal(check.stats.browser.ocrCaptures, 2);
});

test('a page that is still rendering is read again once its text appears (seen on the emulator)', () => {
  const check = new ScreenCheck(() => 0);
  let visible: string | null = '';
  const port: ScreenReader = { readText: () => visible, readOnceWithLocalOcr: () => null };
  const loading = { ...screen, safeLocalOcrAvailable: false, revisionId: 'nav-1' };
  assert.equal(check.check(loading, 'automatic', port).skipped, 'unreadable');
  visible = scamPage;
  const later = check.check(loading, 'automatic', port);
  assert.equal(later.observation?.facts.credentialRequest, 'yes');
  assert.equal(check.check(loading, 'automatic', port).skipped, 'duplicate');
  assert.deepEqual([check.stats.browser.accessibleReads, check.stats.browser.ocrCaptures], [2, 0]);
});

test('missing permissions: no accessibility text and no OCR grant', () => {
  const check = new ScreenCheck(() => 0);
  const { port, counts } = reader(null, scamPage);
  const manual = check.check({ ...screen, safeLocalOcrAvailable: false }, 'manual', port);
  assert.ok(manual.observation && isObservation(manual.observation));
  assert.deepEqual(manual.observation.facts, { method: 'unreadable', urgency: 'unknown', credentialRequest: 'unknown',
    unusualPayment: 'unknown', nativeWarning: 'no' });
  assert.equal(check.check({ ...screen, safeLocalOcrAvailable: false, revisionId: 'page-b' }, 'automatic', port).skipped, 'unreadable');
  assert.equal(counts.ocr, 0);
});

test('unsafe, protected or opted-out screens cause zero reads and captures', () => {
  const check = new ScreenCheck(() => 0);
  const { port, counts } = reader(scamPage, scamPage);
  const expected: [Partial<ScreenState>, string][] = [
    [{ enabled: false }, 'disabled'], [{ surface: 'unsupported' }, 'unsupportedSurface'], [{ foreground: false }, 'background'],
    [{ screenOn: false }, 'screenOff'], [{ unlocked: false }, 'locked'], [{ protection: 'protected' }, 'protected'],
    [{ protection: 'unknown' }, 'protected'], [{ nativeWarning: true }, 'nativeWarning'],
    [{ automaticOptIn: false }, 'notOptedIn'], [{ settled: false }, 'unsettled'],
  ];
  for (const [change, reason] of expected) assert.equal(check.check({ ...screen, ...change }, 'automatic', port).skipped, reason);
  assert.equal(check.check({ ...screen, protection: 'protected' }, 'manual', port).skipped, 'protected');
  assert.deepEqual(counts, { accessible: 0, ocr: 0 });
});

test('browser, WhatsApp and Gmail are counted separately', () => {
  const check = new ScreenCheck(() => 0);
  check.check({ ...screen, surface: 'whatsapp', revisionId: 'chat-a' }, 'manual', reader(scamPage).port);
  check.check({ ...screen, surface: 'gmail', revisionId: 'mail-a' }, 'manual', reader(reminderPage).port);
  check.check({ ...screen, surface: 'gmail', revisionId: 'mail-b', protection: 'protected' }, 'manual', reader(reminderPage).port);
  assert.deepEqual(check.stats.whatsapp, { checks: 1, accessibleReads: 1, ocrCaptures: 0, observations: 1, skipped: 0 });
  assert.deepEqual(check.stats.gmail, { checks: 2, accessibleReads: 1, ocrCaptures: 0, observations: 1, skipped: 1 });
  assert.equal(check.stats.browser.checks, 0);
});

test('scheduler waits for content to settle and cancels on screen off, lock, opt-out and window change', () => {
  const clock = new FakeClock();
  const scheduler = new CheckScheduler(() => clock.now());
  scheduler.contentChanged({ ...screen, revisionId: 'page-1' });
  clock.advance(1000);
  scheduler.contentChanged({ ...screen, revisionId: 'page-2' }); // still loading: restart the quiet period
  clock.advance(SETTLE_MS - 1);
  assert.equal(scheduler.due(), null);
  clock.advance(1);
  assert.deepEqual(scheduler.due(), { ...screen, revisionId: 'page-2', settled: true });
  for (const reason of ['screenOff', 'locked', 'optOut', 'windowChange'] as const) {
    scheduler.contentChanged({ ...screen, revisionId: `page-${reason}` });
    scheduler.cancel(reason);
    clock.advance(SETTLE_MS);
    assert.equal(scheduler.due(), null);
  }
  scheduler.contentChanged({ ...screen, protection: 'protected' });
  scheduler.contentChanged({ ...screen, nativeWarning: true });
  scheduler.contentChanged({ ...screen, automaticOptIn: false });
  assert.equal(scheduler.pending, false);
  assert.deepEqual(scheduler.trace.map(t => `${t.atMs} ${t.event} ${t.detail}`), [
    '0 armed browser', '1000 rearmed browser', '2500 due browser',
    '2500 armed browser', '2500 cancelled screenOff', '4000 armed browser', '4000 cancelled locked',
    '5500 armed browser', '5500 cancelled optOut', '7000 armed browser', '7000 cancelled windowChange',
    '8500 ignored protected', '8500 ignored nativeWarning', '8500 ignored notOptedIn',
  ]);
});

test('scheduled automatic check plus duplicate suppression reads each settled page once', () => {
  const clock = new FakeClock();
  const scheduler = new CheckScheduler(() => clock.now());
  const check = new ScreenCheck(() => clock.now());
  const { port, counts } = reader(scamPage);
  for (let i = 0; i < 3; i++) {
    scheduler.contentChanged({ ...screen, revisionId: 'page-x' }); // the same content re-renders
    clock.advance(SETTLE_MS);
    const due = scheduler.due();
    assert.ok(due);
    check.check(due, 'automatic', port);
  }
  assert.deepEqual(counts, { accessible: 1, ocr: 0 });
});

test('scheduler trace session: one read per settled page, nothing while idle, locked or protected', async () => {
  const { runSession } = await import('./scheduler-trace.mts');
  const session = runSession();
  assert.deepEqual(session.checks.map(c => c.result), [
    'text urgency=yes credential=yes payment=yes', 'duplicate', 'text urgency=no credential=no payment=no',
  ]);
  assert.deepEqual(session.counts, { checks: 3, accessibleReads: 2, ocrCaptures: 0, observations: 2, skipped: 1 });
  assert.deepEqual(session.trace.filter(t => t.event === 'cancelled' || t.event === 'ignored').map(t => t.detail),
    ['windowChange', 'locked', 'protected', 'nativeWarning']);
  assert.ok(session.trace.every(t => t.atMs <= 10_900), 'no scheduler work during the ten idle minutes');
});

// A stand-in that returns the contract's golden decisions, to test the runner itself.
function goldenModel(): ModelLike {
  const disabled = new Set<string>();
  return {
    setEnabled(feature, enabled) { if (enabled) disabled.delete(feature); else disabled.add(feature); },
    decide(observation) {
      const golden = Object.values(fixtures).find(f => f.observation.incidentId === observation.incidentId)?.expected;
      const quiet = (reason: DecisionV1['reasons'][number]): DecisionV1 => ({ version: 1, feature: observation.feature,
        incidentId: observation.incidentId, generation: observation.generation, kind: 'quiet', predictedIntent: 'continue',
        score: 0, reasons: [reason], choices: [], mode: 'none' });
      if (disabled.has(observation.feature)) return quiet('disabled');
      return golden ?? quiet('insufficientEvidence');
    },
  };
}

test('five-protection runner covers a warning and a quiet case per protection plus missing permissions', () => {
  const rows = verifyFive(goldenModel);
  assert.equal(rows.length, 18);
  assert.ok(rows.every(r => r.pass && r.origin === 'fixture'), formatRows(rows));
  const alwaysWarn: ModelLike = { decide: o => ({ ...fixtures.scamRequest.expected, feature: o.feature, incidentId: o.incidentId }) };
  const broken = verifyFive(() => alwaysWarn);
  assert.ok(broken.some(r => !r.pass && r.case === 'emergencyCall'));
  assert.ok(broken.some(r => r.actual === 'model has no toggle'));
});

const profileModel = fileURLToPath(new URL('../profile/model.mts', import.meta.url));
test('five-protection runner against the profile lane model', { skip: !existsSync(profileModel) && 'profile model not on this branch yet' }, async () => {
  const { CalmGuardModel } = await import(pathToFileURL(profileModel).href) as { CalmGuardModel: new () => ModelLike };
  const rows = verifyFive(() => new CalmGuardModel());
  assert.ok(rows.every(r => r.pass), formatRows(rows));
});
