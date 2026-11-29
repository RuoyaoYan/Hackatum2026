# AI workflow and on-device intelligence

This file covers both parts of the Huawei challenge's `AI_WORKFLOW.md` requirement: the AI tools we used to build CalmGuard (part 1) and the on-device intelligence inside it (part 2). The milestone-by-milestone log is in [Huawei/AI_WORKFLOW.md](Huawei/AI_WORKFLOW.md). Credentials, signing material, private links and personal data are kept out of this public repository.

---

## Part 1: AI-assisted development

### Tools, models, agents and skills

| Tool / model | Role in the project |
| --- | --- |
| **OpenAI Codex** (coordinating **GPT-6.2 Astra** and **GPT-6.2 Sol** subagents) | Contract design (`contract/v1.mts`), the platform, profile and warnings lanes, ArkTS porting, the Oniro Settings patch, and native build and device verification. |
| **Claude Code (Claude Opus 5.5)** | The scam lane (#23): clause-aware cue checks, the ArkTS ports of the scam check and scheduler, the five-protection matrix, the stock-browser emulator harness, the Oniro emulator and Full SDK setup, and the independent emulator reviews of the integrated 692ca86 and dae1fc3 builds. Also used for the initial HarmonyOS feature-idea gallery and the final edit of these two documents. |
| **Antigravity (Gemini 4 Neon)** | Early concept evaluation against the challenge themes, research synthesis on older-adult risks and HCI (CHI, SOUPS, ACM TACCESS), false-positive and false-negative rule design, the final rubric check, and consolidation of the root `README.md` and `AI_WORKFLOW.md`. |
| **Agent Reach and the hackathon Agent Skills** (`ohos-app-dev`, `ohos-system-app-dev`, `hmos-arkts-knowledge-retriever`, `hmos-arkui-develop-skill`) | HarmonyOS/OpenHarmony API 20+ lookups, privilege preflight, and the offline system-app signing workflow (`system-app-sign.mjs`). |
| **Local tools run by the agents** | Node.js `24.22.1` (`node --test` with TypeScript stripping), Git, GitHub CLI (`gh`), PowerShell, Oniro App Builder `0.23.0`, OpenHarmony Full SDK `6.0.0.47` (API 20) and `26.0.0.39` (API 26), Huawei CLI `6.1.1.280` (`hvigor 6.24.2`), `hap-sign-tool.jar`, `hdc` and the Oniro emulator. |

### Reusable instructions and main prompts
1. **Repository and lane rules (`AGENTS.md`, `Huawei/AGENTS.md`):** separate edit paths for the four parallel workstreams (`platform`, `profile`, `warnings`, `scam`), claims and handoffs on the team board, API 20 compatibility, no secrets in the public repository, and `Native / Advisory / Fixture / Blocked` labels on every result.
2. **Kickoff and specification prompt:** five protections for older adults backed by one private on-device profile, hand-set conservative priors, bounded explicit-feedback learning, one accessible floating card, reuse of native system features, and paired positive and quiet fixtures ([Issue #19](https://github.com/RuoyaoYan/Hackatum2026/issues/19)).
3. **Platform integration prompt:** connect real OS signals (Accessibility, Wi-Fi, telephony, call log, Settings IPC) to the ArkTS model and V6 warning card, stage clean builds outside the checkout (`stage-native.mjs`), sign per target, and verify that the card works over another app on both Oniro API 26 and the physical Pura 70 API 23 ([PR #24](https://github.com/RuoyaoYan/Hackatum2026/pull/24)).
4. **Scam lane and parity prompts:** start with two browser pages with similar wording, a fake urgent payment request and a legitimate reminder. Build "Check this screen" so the model gets enough evidence to tell them apart, read accessible text first, keep it on the device and use OCR only when needed. Test one warning case and one quiet case for each protection and label every result as fixture, emulator or phone. The resulting rules check each clause, so negated safety notices like *"We will never ask for your PIN"* stay quiet. Follow-up prompts asked for strict ArkTS ports of the profile model and scam analyzer with parity under randomized test sequences.
5. **Final submission check prompt:** review all branches, tests, deliverables and rubric criteria against `huawei-challenge.md` and write the judge-facing documentation without overstating results.

### Workflow from idea to verification
1. **Ideation and research:** we compared candidate concepts against the **Intelligence** theme and the HCI and usable-security literature. The goals were to avoid paternalistic lockdowns, keep false positives on family and emergency calls low, and keep personal data on the device.
2. **Contract-first architecture:** we fixed a versioned TypeScript contract (`Huawei/CalmGuard/contract/v1.mts`) and ten golden positive and quiet fixtures (`contract/fixtures.mts`) before splitting the work into four independent branches.
3. **Parallel implementation:**
   * **Profile lane (`codex/calmguard-profile`):** `model.mts`, its ArkTS port `CalmGuardModel.ets`, the synthetic multi-owner replay (`replay.mts`) and parity tests (`model-parity.test.mts`).
   * **Scam lane (`codex/calmguard-scam`):** clause-aware `cues.mts`, the settle scheduler (`check-scheduler.mts`), the ArkTS port `ScamCheck.ets`, the offline HTML test pages and the emulator harness.
   * **Warnings lane (`codex/calmguard-warnings`):** the accessible V6 `WarningCard.ets`, fixed plain-language copy (`CardCopy.ts`) and the protection settings UI.
   * **Platform lane (`codex/calmguard-platform`):** the API 20 Stage app (`org.hackatum.calmguard.wifi`), the scoped `CalmGuardBrowserService`, the floating `WarningHost`, `BackgroundWifi`, `BackgroundCalls` and `SystemScreenChecks`, the offline ArkWeb companion (`browser-fixture`) and the Oniro Senior Mode Settings patch (`senior-mode-calmguard.patch`).
4. **Review and validation:**
   * **Automated checks:** each integration revision ran `node --test "Huawei/CalmGuard/**/*.test.mts"` in GitHub Actions on Windows and macOS. The suite grew from 55 to 92 tests, and the current tip (096737e) passes 92/92. `verify-five.mts` passes 18/18 and `replay.mts` reproduces the numbers below.
   * **Independent reproduction by a second teammate:** a second teammate, working with Claude Code, staged, signed, installed and tested the integrated `0.2.0` builds (`692ca86`, `dae1fc3`) on a separate software-emulated Oniro guest. This found that the automatic warning closed before it became usable on slow guests. dae1fc3 added a 6-second preparation bound; on the same guest the card then became usable in 1 of 3 runs.
   * **Physical hardware:** signed `0.2.0` builds (`dae1fc3`, `4fccb24`) and the standalone native ArkTS model runner (`PASS 14/14`) were installed and tested on a USB Huawei Pura 70 (`OpenHarmony 6.1.0.105`, API 23). The habit-tracking build 096737e compiles for the phone, but its manifest adds `GET_WIFI_INFO` and `READ_CALL_LOG`, which the phone's signing profile does not cover yet. It was verified on Oniro instead.

### What didn't work, fixes and lessons
* **Keyword-only scam matching flagged a legitimate payment reminder:** a plain lexicon counted the reminder's *"urgent questions"* and *"pay … reminder fee"* as two cues and warned. Rules that check each clause for negation and action context fixed this (`0/22` benign warnings in the 40-message test corpus).
* **The normal App Builder signature was rejected on the Pura 70 (`9568393`):** we switched to Full SDK `hap-sign-tool sign-app -compatibleVersion 20 -signCode 1` with target-specific profiles, and checked the result separately with `verify-app` and `verify-profile`.
* **ArkWeb local navigation and V6 button animation races:** ArkWeb rejected navigation between fixture files, so the raw HTML resources are now loaded directly. V6 press animations briefly failed visibility checks; measuring visibility on the stationary parent element and limiting the transparent floating window's touch region fixed this.
* **Lease expiry on a slow emulator:** on an AMD Ryzen laptop running Oniro in software emulation (`--accel tcg` + `noapic`), the 2.5 s browser warning lease expired before the card became usable. A bounded 6-second preparation phase (dae1fc3) keeps stale-warning expiry, but that guest needs 5.7–6.5 s, so the card was usable in only 1 of 3 runs. A limit that scales with device speed is still open.
* **Stage-2 small language models (`Ivonnet-0.8B` / `hs-decide-1-flash`):** researched and drafted on separate experimental branches (`codex/calmguard-profile`, `codex/calmguard-ivonnet`). In a first Mac CPU run, 9 of 10 ambiguous messages timed out at 8 seconds and no final decision changed ([#25](https://github.com/RuoyaoYan/Hackatum2026/issues/25)). We left the models out of the `0.2.0` `.hap` to avoid an unverified C++ NDK build and to keep safety decisions deterministic and auditable. Since 096737e the app has an optional Stage 2 hook with a 300 ms deadline that keeps the Stage 1 decision when inference is missing, fails, is malformed or arrives late; nothing is attached to it.

---

## Part 2: AI in the product (on-device intelligence)

### Model and algorithm
CalmGuard `0.2.0` uses an on-device, deterministic behavioral scoring model with no network access (`Huawei/CalmGuard/workstreams/profile/ets/CalmGuardModel.ets`, mirrored in `model.mts`). It is paired with an on-device, clause-aware scam cue analyzer (`Huawei/CalmGuard/workstreams/scam/ets/ScamCheck.ets`):

1. **Fixed safety gates (learning never overrides them):**
   * Emergency services (`112` etc.) and unclassified calls always pass silently (`emergencyExempt` / `insufficientEvidence`).
   * Personal emergency (ICE) contacts can raise a pocket-evidence advisory only and are never ended automatically.
   * Disabled protections, reconnects the OS already handles (`nativeHandled`), the browser's own warnings and stale consent generations suppress a warning immediately.
2. **Hand-set priors plus per-owner routine and feedback learning:**
   * Conservative integer arithmetic (`WARN_AT = 4`, `GUARD_AT = 5`, `COOLDOWN_MS = 300_000` ms).
   * Minimal per-owner routine counts for saved-place Wi-Fi (`verifiedUses`, capped at `MAX_STORED_USES = 8` and contributing at most `MAX_ROUTINE_POINTS = 4`), keyed on `(feature, bucketId, localTimeBand)`.
   * A bounded explicit-feedback weight (`correction ∈ [-2, +2]`, `CORRECTION_LIMIT = 2`) that changes **only** when the owner marks a prediction right or wrong. Passive dismissal, timeouts and ambiguous outcomes never change weights.
3. **Habit estimate (ArkTS model, since 096737e):**
   * Each routine row keeps `pHabit`, which starts at `0.15`. It moves 30% of the way toward 1 on each verified use or explicit "right" feedback and drops by 45% on "wrong" feedback. Passive dismissal leaves it unchanged.
   * It is consulted only when hard evidence is present, the rule score is inconclusive (2–3, below `WARN_AT`) and the owner has not corrected the routine downward. If `round(8 × pHabit)` reaches `WARN_AT`, the decision becomes an advisory. It can never authorize a timed call action.
   * An optional Stage 2 opinion could be blended in here within a 300 ms budget. No Stage 2 model ships, so the shipped path is synchronous Stage 1.
4. **Hard evidence floor:** even with positive learned weights, a protection only warns when its own corroborating evidence is present (for example pocket evidence for calls, at least 2 different scam cues, or at least 2 navigation distress signs).

### Inference flow
```mermaid
flowchart LR
    adapter["OS adapter"] -- "ObservationV1" --> decide["CalmGuardModel.decide()"]
    decide -- "DecisionV1" --> card["Warning card"]
    card -. "FeedbackV1" .-> profile["Local OwnerProfile"]
    profile -.-> decide
```

* **OS adapter** (Accessibility, Wi-Fi, telephony, call log, share `Want`) produces a minimized `ObservationV1`: schema v1, opaque `incidentId` and `bucketId`, a coarse `timeBand` and categorical facts.
* **`CalmGuardModel.decide()`** runs on the device with integer arithmetic:
  1. Validate the schema and consent generation, and fail closed on malformed input.
  2. Check the fixed safety gates.
  3. Compute `score = sum(prior terms) + routinePoints + bounded correction`.
  4. If the score is inconclusive and evidence is present, consult the habit estimate (and a Stage 2 opinion, if one were attached and answered within 300 ms).
  5. Apply the `evidenceOk` floor, the cooldown and the per-build `CapabilityV1` gate (`advisory` vs `guardedTimeout`).
* **`DecisionV1`** carries the kind, predicted intent, score, reasons, ordered choices and mode.
* **Warning card** (`WarningHost` / `WarningCard`) shows fixed plain wording. No text is generated by an LLM.
* **Explicit `FeedbackV1`** (`right` / `wrong`) updates the local `OwnerProfile`, which the next decision reads. **Reset learning** clears the learned counts.

### Data handling and privacy
* **No cloud or remote inference:** CalmGuard uses no API keys or remote endpoints and does not request the `INTERNET` permission. It requests `GET_NETWORK_INFO` and `GET_WIFI_INFO` only to read connection state.
* **Adapter boundary:** raw screen text, pixels, phone numbers, contact names, network names and location stay behind their OS adapters. They are never written into `ObservationV1` or stored in history.
* **Opaque local tokens:** saved-place routines use a random opaque `bucketId` and a coarse `localTimeBand` (`morning` / `afternoon` / `evening` / `night`). Replacing a saved place issues a new token.
* **Short-lived scam checks:** screen text exists only in memory during the local cue check and is discarded afterwards. The `0.2.0` app reads accessibility text only and has no OCR path. The scam lane's scheduler allows an OCR fallback only for unreadable screens with permission, and every emulator and fixture run recorded 0 OCR captures.
* **Owner control and reset:** switching off a protection immediately cancels its listeners, timers and cards. **Reset learning** deletes learned counts, habit estimates and feedback corrections and keeps the owner's switches and saved place.

### Validation approach and results
* **Deterministic unit and parity tests:** `92/92` host tests pass (`node --test "Huawei/CalmGuard/**/*.test.mts"`). They check exact parity between `model.mts` and the ArkTS `CalmGuardModel.ets`, including randomized sequences of `decide`, `feedback`, `learn`, `toggle` and `reset`, and between `cues.mts`/`screen-check.mts` and `ScamCheck.ets`. The habit estimate exists only in the ArkTS model; separate tests cover its updates, reset, and the Stage 2 skip and fallback cases.
* **Five-protection matrix (`verify-five.mts`):** `18/18` rows pass across positive, quiet, disabled, missing-capability and unreadable-screen cases.
* **Cold-start vs. learned replay (`replay.mts`, synthetic histories):**
  * `anna` (wants Wi-Fi at the saved place): priors `5 warnings / 3 misses / 0 unnecessary`, learned `6 warnings / 2 misses / 0 unnecessary` (`saved place, usual morning` changes from quiet to warning).
  * `ben` and `cara` (prefer mobile data in the same situation): stay quiet (`0 unnecessary`).
  * Benign trace: `0` unnecessary warnings in `300` ordinary observations.
* **Scam cue corpus (`scam/EVIDENCE.md`, 40 synthetic messages):** `15/15` multi-cue scams warn and `0/22` benign notices warn. We refined the rules after looking at misses across the full corpus, so this is an in-sample sanity check, not a held-out score.
* **On-device runs:** the standalone ArkTS model runner scored **PASS 14/14** on the physical Huawei Pura 70 (API 23), and again on Oniro API 26 at 096737e. In the integrated 096737e app on Oniro, an explicit Yes moved `pHabit` from `0.15` to `0.405`, a later No moved it to `0.22275`, a plain dismissal left it unchanged, and Reset learning restored `0.15`. In the scam lane's harness on the Oniro emulator, reading accessibility text from the stock browser took `267–273 ms` with `0` OCR captures.

### Known limitations and future work
* **Coverage:** automatic browser checks are verified with the bundled offline ArkWeb practice browser (and the stock `com.ohos.browser` in the standalone scam harness). WhatsApp, Gmail, live OCR capture, hardware energy comparisons and spoken screen-reader focus were not verified before the deadline.
* **Slow devices:** on a software-emulated Oniro guest the automatic warning card was usable in only 1 of 3 runs, because preparation takes about as long as the 6-second bound.
* **Advisory-first actions:** atomic conditional call hang-up and opening Phone directly from a floating overlay (`201`) were not verified on target hardware, so the call and callback protections stay advisories with manual steps.
* **Phone build:** the Pura 70 still runs 4fccb24. The habit-tracking build needs a phone signing profile that covers `GET_WIFI_INFO` and `READ_CALL_LOG`.
* **Stage-2 fusion:** the app has the bounded hook, but no model is attached. Research prototypes that combine Stage-1 behavioral tracking with a compact Apache-2.0 on-device decision model (`Ivonnet-0.8B` / `hs-decide-1-flash`) are on separate branches. We will revisit them once NDK/NPU runtimes are validated end to end.
