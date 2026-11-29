# Scam check (#23)

"Check this screen" turns readable screen content into the three coarse v1 scam cues (urgency, credential request, unusual payment). The profile lane (#21) makes the warning decision. Raw text and pixels stay inside the adapter call. Nothing here opens, resolves or fetches a link.

| File | Purpose |
| --- | --- |
| [cues.mts](cues.mts) | Clause-level cue rules with negation guards, de-duplication and German folding |
| [screen-check.mts](screen-check.mts) | Manual and automatic checks: accessible text first, then at most one authorized local OCR capture per eligible change, with per-surface counts |
| [check-scheduler.mts](check-scheduler.mts) | Opt-in automatic checks after content settles; cancels on screen off, lock, opt-out or window change |
| [pages/](pages/) | Two synthetic browser pages: a fake urgent payment request and a legitimate reminder with similar wording |
| [verify-five.mts](verify-five.mts) | One warning and one quiet case per protection, plus missing-permission cases, through a v1 model |
| [profile-eval.mts](profile-eval.mts) | Scores these rules on the profile lane's labelled corpus next to its baselines |
| [fixture-source.mts](fixture-source.mts) | Kickoff fixture scanner, now using the shared cue rules |
| [ets/ScamCheck.ets](ets/) | ArkTS port for the native host, held equal by [scam-parity.test.mts](scam-parity.test.mts) |
| [native-cases.mts](native-cases.mts) | Writes [ets/scam-native-cases.json](ets/scam-native-cases.json) with expected facts and profile decisions |

## Run from the repository root with Node.js 24

```sh
node --test Huawei/CalmGuard/workstreams/scam/kickoff.test.mts Huawei/CalmGuard/workstreams/scam/scam.test.mts
node Huawei/CalmGuard/workstreams/scam/verify-five.mts --model <checkout>/Huawei/CalmGuard/workstreams/profile/model.mts
node Huawei/CalmGuard/workstreams/scam/profile-eval.mts --profile-cues <checkout>/Huawei/CalmGuard/workstreams/profile/cues
```

The real-browser check on the Oniro emulator uses the [harness](harness/) app: `node Huawei/CalmGuard/workstreams/scam/harness/serve-pages.mjs` serves the pages, and the emulator opens `http://10.0.2.2:8080/urgent-payment.html`.

Evidence is labelled by where it ran in [EVIDENCE.md](EVIDENCE.md): fixture, emulator or phone.
