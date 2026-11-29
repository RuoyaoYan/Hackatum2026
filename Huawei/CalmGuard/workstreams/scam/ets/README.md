# CalmGuard scam check (ArkTS)

Entry point: [`ScamCheck.ets`](ScamCheck.ets). One self-contained file, no imports, no permissions, no network. It never opens a link.

```ts
import { ScamScreenCheck, ScreenState, ScreenReader, SAFE_NEXT_STEP, collectLines } from './ScamCheck';

const check = new ScamScreenCheck('native');           // one per device; keeps the OCR budget and per-surface counts
const state = new ScreenState();                       // fill from the platform adapter
state.target = 'oniro';                                // or 'pura70'
state.surface = 'browser';                             // 'browser' | 'whatsapp' | 'gmail' | 'unsupported'
state.revisionId = 'win-12';                           // opaque token per foreground content change, never content
const reader: ScreenReader = {
  readText: (): string | null => collectLines(linesFromAccessibilityTree()), // null without accessibility access
  readOnceWithLocalOcr: (): string | null => null,     // no on-device OCR engine on either target yet
};
const result = check.check(state, 'manual', reader, monotonicNowMs);
// result.observation: v1 scam observation for CalmGuardModel.decide(); null with result.skipped when not allowed
// check.stats['browser'].accessibleReads / .ocrCaptures: capture counts for the energy comparison
```

Automatic checks (opt-in) go through the settle scheduler:

```ts
const scheduler = new CheckScheduler(SETTLE_MS);
scheduler.contentChanged(state, nowMs);                // on each foreground content change
scheduler.cancel('windowChange', nowMs);               // also 'screenOff' | 'locked' | 'optOut'
const due: ScreenState | null = scheduler.due(nowMs);  // poll on a timer; null until the content settles
if (due !== null) check.check(due, 'automatic', reader, nowMs);
// scheduler.trace: shareable timing evidence, reason codes only
```

`linesFromAccessibilityTree()` is the platform adapter: the visible text, content descriptions and labels of the foreground window's elements, in tree order. Pass the strings unchanged; `collectLines` drops empties and repeats.

## Automatic scheduling

The [issue #23 Accessibility harness at 503d79b](https://github.com/RuoyaoYan/Hackatum2026/blob/503d79b/Huawei/CalmGuard/workstreams/scam/harness/entry/src/main/ets/a11y/ScamA11yExtension.ets) uses the ArkTS **CheckScheduler**. It waits for eligible content to settle and returns a due screen state. The Node parity test compares its cancellation and settle behavior with the TypeScript scheduler.

The platform ArkWeb companion uses its own consent and challenge handshake. If an automatic text read is unreadable, a later eligible page-end or foreground event can request another check for that page. Idle pages have no retry timer.

## What is and is not verified

- Behaviour: `../scam-parity.test.mts` loads this exact source in Node and compares it with `../cues.mts` and `../screen-check.mts` on the page text, paired sentences and an OCR-budget/permission sequence.
- Not verified: compilation with the OpenHarmony SDK (API 20), install, or a run on Oniro or the Pura 70.
- [`scam-native-cases.json`](scam-native-cases.json) holds nine cases (two pages, kickoff strings, WhatsApp and Gmail pairs, an unreadable screen) with expected facts and the decision of profile model `a77c24c`.
