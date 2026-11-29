// Prints a shareable scheduler trace for one synthetic automatic-check session on a fake clock:
// a page that re-renders while loading, a settled check, an unchanged page, a window change, a lock,
// a protected surface and a native warning. Output contains reason codes, times and counts only.
//   node Huawei/CalmGuard/workstreams/scam/scheduler-trace.mts
import { readFileSync } from 'node:fs';
import { FakeClock } from '../../contract/fixtures.mts';
import { CheckScheduler, SETTLE_MS } from './check-scheduler.mts';
import { collectLines } from './cues.mts';
import { accessibleLines } from './page-text.mts';
import { ScreenCheck } from './screen-check.mts';
import type { ScreenReader, ScreenState } from './screen-check.mts';

export function runSession() {
  const clock = new FakeClock();
  const scheduler = new CheckScheduler(() => clock.now());
  const check = new ScreenCheck(() => clock.now());
  const page = (file: string) => collectLines(accessibleLines(readFileSync(new URL(`./pages/${file}`, import.meta.url), 'utf8')));
  let visible = page('urgent-payment.html');
  const reader: ScreenReader = { readText: () => visible, readOnceWithLocalOcr: () => null };
  const base: ScreenState = { target: 'oniro', surface: 'browser', screenOn: true, unlocked: true, protection: 'clear',
    foreground: true, settled: false, nativeWarning: false, enabled: true, automaticOptIn: true,
    safeLocalOcrAvailable: false, generation: 0, revisionId: 'tab-1' };
  const checks: { atMs: number; result: string }[] = [];
  const tick = (ms: number) => {
    clock.advance(ms);
    const due = scheduler.due();
    if (!due) return;
    const { observation, skipped } = check.check(due, 'automatic', reader);
    const facts = observation?.facts;
    checks.push({ atMs: clock.now(), result: skipped ?? `${facts?.method} urgency=${facts?.urgency} credential=${facts?.credentialRequest} payment=${facts?.unusualPayment}` });
  };
  // Loading: three renders 400 ms apart, then quiet.
  for (let i = 0; i < 3; i++) { scheduler.contentChanged(base); tick(400); }
  tick(SETTLE_MS);
  // The same content re-renders: a second settled check is suppressed as a duplicate.
  scheduler.contentChanged(base); tick(SETTLE_MS);
  // The owner opens the reminder, then switches app before it settles.
  visible = page('payment-reminder.html');
  scheduler.contentChanged({ ...base, revisionId: 'tab-2' }); tick(500); scheduler.cancel('windowChange'); tick(SETTLE_MS);
  // Back on the reminder; it settles and is checked once.
  scheduler.contentChanged({ ...base, revisionId: 'tab-3' }); tick(SETTLE_MS);
  // Screen locks while new content is pending.
  scheduler.contentChanged({ ...base, revisionId: 'tab-4' }); tick(200); scheduler.cancel('locked'); tick(SETTLE_MS);
  // A banking app marks its window protected; a native scam warning is already showing elsewhere.
  scheduler.contentChanged({ ...base, protection: 'protected', revisionId: 'bank-1' }); tick(SETTLE_MS);
  scheduler.contentChanged({ ...base, nativeWarning: true, revisionId: 'tab-5' }); tick(SETTLE_MS);
  // Idle for ten minutes: no events, so no work.
  tick(600_000);
  return { settleMs: SETTLE_MS, trace: scheduler.trace, checks, counts: check.stats.browser };
}

if (import.meta.main) console.log(JSON.stringify(runSession(), null, 2));
