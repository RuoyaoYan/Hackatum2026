# CalmGuard prediction model (ArkTS)

Entry point: [`CalmGuardModel.ets`](CalmGuardModel.ets). One self-contained file, no imports, no permissions, no network.

```ts
import { CalmGuardModel, ObservationV1, DecideOptions } from './CalmGuardModel';

const model = new CalmGuardModel();                    // one per phone owner; keep it for the app's lifetime
const result = model.decide(observation, options);     // observation: ObservationV1 built from the v1 contract fields
// result.decision: DecisionV1 (kind, predictedIntent, score, reasons, choices, mode)
// result.trace:    why, for logs and the demo explanation
model.applyFeedback(observation, result.decision, feedback); // FeedbackV1 event 'correction' only
model.learnIntended('wifi', observation.context);      // the owner clearly turned Wi-Fi on themselves
model.setEnabled('wifi', false);                       // owner settings toggle
model.reset();                                         // clears aggregates, keeps toggles
```

`options` is a `DecideOptions` carrying the per-build `CapabilityV1[]` and the build id. Without native `conditionalEnd`, `callDetails` and `overlay` records for the target and build, an outgoing-call warning stays advisory.

## What is and is not verified

- Behaviour: `model-parity.test.mts` loads this exact source in Node and compares it with `../model.mts` on every fixture, the replay cases and thousands of random operation sequences.
- Not verified: compilation with the OpenHarmony SDK (API 20), install, or a run on Oniro or the Pura 70. The file uses the ArkTS subset (typed class instances, no object spread, no destructuring, no `#` fields), but treat any compiler error as a bug in this file and report it on #21.
- `native-cases.json` holds ten per-protection cases and the same Wi-Fi observation under four owner profiles, each with its expected decision. Native tests can load it and compare `kind`, `predictedIntent`, `score`, `reasons`, `choices` and `mode`.

Run from the repository root with Node 24: `node --test Huawei/CalmGuard/workstreams/profile/*.test.mts`
