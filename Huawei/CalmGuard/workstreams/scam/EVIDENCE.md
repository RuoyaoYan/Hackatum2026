# Scam lane evidence (#23)

Every result names where it ran. **Fixture** means in-memory Node.js tests with synthetic input and no device. **Emulator** means the Oniro OEM emulator. **Phone** means the USB Pura 70. **Blocked** means it could not run yet, with the reason.

## Fixture results (Windows laptop, Node.js 24.22.1, 2026-11-29)

| Check | Result | Origin |
| --- | --- | --- |
| Lane starter check `kickoff.test.mts` | 3/3 pass | fixture |
| All lanes `node --test "Huawei/CalmGuard/**/*.test.mts"` | 29 pass, 0 fail, 1 skipped (profile model not on this branch) | fixture |
| Fake urgent payment page through Check this screen | urgency, credential request and unusual payment all yes; text read once, OCR 0 | fixture |
| Legitimate reminder with similar wording | all three cues no; text read once, OCR 0 | fixture |
| Both pages through the profile model at `a77c24c` with these rules | fake page warns (multipleScamCues), reminder stays quiet | fixture |
| Both pages through the profile lane's own lexicon baseline | both warn: the reminder's "urgent questions" and "pay … reminder fee" count as two cues | fixture |
| Five protections, warning and quiet case each, plus protection-off and missing-permission cases, through profile model `a77c24c` | 18/18 rows pass | fixture |
| Profile corpus, 40 messages | 100% precision and recall per cue; 15/15 multi-cue scams warn, 0/22 benign warn | fixture |
| ArkTS port `ets/ScamCheck.ets` run in Node against the TypeScript rules | identical facts, evidence IDs, OCR budget and per-surface counts | fixture (not SDK-compiled) |
| Nine native cases (pages, kickoff, WhatsApp pair, Gmail pair, unreadable) through profile model `a77c24c` | every scam case warns, every lookalike and the unreadable screen stay quiet | fixture |

Scheduler trace (`node Huawei/CalmGuard/workstreams/scam/scheduler-trace.mts`, fake clock, fixture): three renders while loading produce one settled read at 2.7 s; an unchanged re-render is skipped as a duplicate before any read; a window change at 4.7 s and a lock at 7.9 s cancel pending work; a protected banking window and an active native warning are ignored; ten idle minutes cause no work. Totals: 3 checks, 2 accessible reads, 0 OCR captures.

Caveat on the corpus score: the rules were adjusted after inspecting misses across the whole corpus, including its test split, so the test split is no longer a held-out measurement.

## Emulator and phone

| Check | Origin | Status |
| --- | --- | --- |
| Manual Check this screen on both pages in the emulator browser | emulator | Blocked: native harness needs Huawei command-line tools 6.1.1.280 and Full SDK 6.0.0.47 on this laptop |
| Five pairs and missing-permission cases on target | emulator / phone | Pending native staging; Pura 70 slot requested on #1 |
| Enabled/disabled interval comparison (latency, CPU, energy proxy, capture counts) | phone | Pending Pura 70 slot |

The Wi-Fi saved-place warning needs the owner's routine: with a brand-new owner the profile model stays quiet, after three intended uses at that place it warns. The runner records both rows.
