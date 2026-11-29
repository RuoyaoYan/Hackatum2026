# CalmGuard Fusion Architecture: Behavioral Tracking + Typed Decision Model

This document specifies how to fuse a **lightweight on-device behavioral tracker** (Stage 1) with a **small Apache-2.0 typed decision model** (`hindsight-ai/hs-decide-1-flash` or `illuin/Ivonnet-0.8B`, Stage 2) across all five CalmGuard protections defined in [`Huawei/README.md`](../../README.md) and [`contract/v1.mts`](../../contract/v1.mts).

The goal: **anticipate what the older adult actually wanted to do**, score the risk/confidence in a single calibrated decision, and offer one calm recovery action—without cloud calls, without spamming false alarms, and without ever overriding fixed safety gates.

---

## 1. End-to-End Pipeline (LiMAC / PRPF Two-Stage Pattern)

```text
OS Event (Phone / Wi-Fi / Navigation / Browser)
   │
   ▼
[Platform Adapter] ──► ObservationV1 (categorical facts + opaque bucketId + localTimeBand, zero PII)
   │
   ▼
[Stage 1: Fixed Safety Gates + Behavioral Tracker]   (<1 ms, 0 MB, always on, ArkTS)
   │  1. Fixed gates: emergency services, unclassified calls, disabled, nativeHandled, cooldown
   │  2. Per-owner habit model: Online EWMA / Discounted Beta-Bernoulli per (feature, bucketId, timeBand)
   │  3. Clear benign or clear routine case? ──► Return DecisionV1 immediately (Stage 2 stays asleep!)
   │
   ▼  (Only when ambiguous, partial evidence, or novel/paraphrased screen content)
[Stage 2: Typed Decision Model]                      (0.8B Apache-2.0, single forward pass, no text gen)
   │  hs-decide-1-flash or Ivonnet-0.8B via POST /v1/systemone (local) or llama.cpp NDK (HarmonyOS)
   │  Input:  anonymized ObservationV1 + Stage 1 habit summary (+ transient screen text/image for scam)
   │  Output: anticipatedIntent (choice probs) + dangerScore (1..5) + scam cue probs (noul)
   │
   ▼
[Fusion Layer] ──► Combines Stage 1 habit + Stage 2 calibrated probabilities
   │               Enforces hard evidence rules & capability checks (guardedTimeout vs advisory)
   │               Outputs standard DecisionV1 (kind, predictedIntent, score, reasons, choices, mode)
   ▼
[Warning Card + Explicit Feedback] ──► FeedbackV1 ('correction' right/wrong only) updates Stage 1 tracker
```

---

## 2. Stage 1 Behavioral Tracker: Benchmark & Algorithm Choice

We benchmarked four lightweight on-device algorithms across 6 deterministic scenarios (cold start, ramp-up speed, 15-use habit drift to 5G, habit recovery, 1-off noise robustness, and a 100-step shifting routine with asymmetric utility `+1 helpful, -3 false warning, -0.5 miss`):

| Algorithm | State / Context | Cold Start FPs | Ramp-Up | Habit Drift (15 Wi-Fi → 5G) | 100-Step Shifting Routine | Utility |
| --- | --- | --- | --- | --- | --- | --- |
| **Current Integer (`model.mts`)** | 2 ints | 0 | 2 uses | 2 warns | 57 TP / 3 FP / 3 FN | `46.5` |
| **Discounted Beta-Bernoulli (`γ=0.88`)** | 2 floats $(\alpha,\beta)$ | 0 | 2 uses | 3 warns | 56 TP / 3 FP / 4 FN | `45.0` |
| **Conservative JITAI LCB (`z=0.65`)** | 2 floats $(\alpha,\beta)$ | 0 | **3 uses** | 3 warns | 55 TP / 3 FP / 5 FN | `43.5` |
| **Online EWMA (`up=0.30, dn=0.45`)** | **1 float ($p$)** | 0 | 2 uses | **2 warns** | **57 TP / 2 FP / 3 FN** | **`49.5`** |

### Recommended Stage 1 Tracker for Fusion
- **For fast habit tracking & drift adaptation:** **Online EWMA** (`p ∈ [0, 1]`, starting at conservative prior `p₀ = 0.15`):
  - Intended user action: `p ← p + 0.30 * (1 - p)`
  - Explicit `"right"` correction: `p ← p + 0.30 * (1 - p)`
  - Explicit `"wrong"` correction: `p ← p - 0.45 * p` (asymmetric penalty so a changed habit silences in 2 warnings)
  - Passive dismissal / timeout / ambiguity: **no update** (preserves CalmGuard’s explicit-feedback contract).
- **For uncertainty-aware fusion with Stage 2:** **Discounted Beta-Bernoulli** $(\alpha, \beta)$ with conservative prior $(\alpha_0 = 1, \beta_0 = 3)$ and decay $\gamma = 0.88$:
  - Gives both posterior mean $\hat{p}_{\text{habit}} = \frac{\alpha}{\alpha+\beta}$ and uncertainty $\sigma = \sqrt{\frac{\alpha\beta}{(\alpha+\beta)^2(\alpha+\beta+1)}}$.
  - Low sample size (high $\sigma$) automatically gives **more weight to conservative silence** (inspired by *HeartSteps* `arXiv:1909.03539` and *IntelligentPooling*, Tomkins et al. 2021).

---

## 3. Exact Fusion Design Across All Five CalmGuard Use Cases

Every protection keeps its **hard safety gates** from `contract/v1.mts` and `Huawei/README.md`, then fuses Stage 1 (`p_habit`) with Stage 2 (`p_model`, `dangerScore`, `anticipatedIntent`):

| Protection (`Feature`) | Stage 1 Behavioral Tracker (Always On) | When Stage 2 Wakes | What Stage 2 Anticipates & Scores | Fixed Invariants (Never Overridden) |
| --- | --- | --- | --- | --- |
| **1. `outgoingCall`** | Tracks owner’s normal calling cadence per `localTimeBand` (`night` vs `morning`) + explicit corrections. | Dialing/ringing ordinary call with `pocketEvidence='yes'` OR borderline `unusualAction`. | `choice`: `keepCall` vs `endCall`; `score`: likelihood this call was accidental given time band + pocket/unusual signs. | `service` & `unknown` always stay **quiet**; `personalEmergencyContact` is **advisory-only** (never auto-ended); `guardedTimeout` requires native capability proof. |
| **2. `wifi`** | Per-`(bucketId, localTimeBand)` EWMA / Beta-Bernoulli (`Anna: p=0.86` vs `Ben: p=0.12`). | Ambiguous saved-place visit (e.g. cold start with partial evidence or recent habit drift). | `choice`: `turnOnWifi` / `useKnownWifi` / `keepMobileData`; `noul`: whether interrupting now is helpful. | `osReconnecting`, `declinedThisVisit`, `phoneInUse='no'`, and `transport!='cellular'` always stay **quiet**. |
| **3. `stuck`** | Variable-order sequence count + EWMA of owner’s normal navigation pace (avoids flagging slow readers). | One strong sign or borderline pair (`repeatedBack`, `screenCycle`, `retryWithoutProgress`). | `choice`: `goHome` vs `keepGoing`; `score`: likelihood the user is genuinely lost vs browsing. | `madeProgress='yes'` always stays **quiet**; requires 2 distinct navigation signals. |
| **4. `scam`** | Personal repeat-suppression / explicit correction weight (never certifies a sender!). | Manual **Check this screen**, or opt-in automatic check when Stage 1 `#23` clause rules see 1 cue or paraphrased text. | 3 `noul` cues (`urgency`, `credentialRequest`, `unusualPayment`) + `choice`: `verifySeparately` vs `dismiss` + `dangerScore` (1–5). | `nativeWarning='yes'` and `method='unreadable'` stay **quiet**; raw screen text/pixels are discarded immediately after inference. |
| **5. `familyCallback`** | Per-time-band EWMA of whether this owner normally answers vs intentionally declines this family bucket. | Confirmed `explicitLocalReject` of a selected family contact with corroborating `mistouch`/`unusualAction`. | `choice`: `callBack` vs `dismiss`; `score`: likelihood the decline was an accidental mistouch. | Missed calls, remote hang-ups, and declines without separate `mistouch` evidence always stay **quiet**. |

---

## 4. Calibrated Fusion Formula (Stage 1 + Stage 2 → `DecisionV1`)

Keep the fusion math simple, deterministic, and inspectable so every decision produces a plain-language explanation ("opinion"):

1. **Stage 1 habit probability:** $p_{\text{habit}} \in [0, 1]$ from EWMA or Beta-Bernoulli (or prior `0.5` for features without place routines).
2. **Stage 2 model probability:** $p_{\text{model}} = P(\text{intervene\_action} \mid \text{state})$ from `hs-decide-1-flash` or `Ivonnet-0.8B` (single forward pass).
3. **Reliability-weighted fusion (log-odds or linear blend):**
   - Let $w_{\text{habit}} = \min(0.6, 0.15 \cdot n_{\text{obs}})$ grow smoothly as the owner builds history (so on Day 1, Stage 2 + conservative priors lead; after 4+ visits, the owner’s own habit leads).
   - Fused confidence:
     $$p_{\text{fused}} = w_{\text{habit}} \cdot p_{\text{habit}} + (1 - w_{\text{habit}}) \cdot p_{\text{model}}$$
   - Map $p_{\text{fused}}$ to CalmGuard’s integer `DecisionV1.score` (`0..8`, warning at `>= 4`, `guardedTimeout` at `>= 5` when native capabilities allow):
     $$\text{score} = \text{round}(8 \cdot p_{\text{fused}})$$
4. **Hard Evidence Gate:** Even if $p_{\text{fused}}$ is high, `evidenceOk` from `model.mts` must still hold (e.g. `scam` needs $\ge 2$ agreeing cues; `outgoingCall` needs `pocketEvidence`; `familyCallback` needs `localReject` + `mistouch`).
5. **Explainable Opinion:** Emit both Stage 1 and Stage 2 contributions in `Trace` (e.g. *"You usually turn Wi-Fi on here in the morning (habit 0.86); decision model predicts `turnOnWifi` (0.81, risk 3/5) → fused score 7/8"*).

---

## 5. Step-by-Step Implementation Plan in This Repository

### Phase 1 — Add the Shared `/v1/systemone` Stage 2 Adapter (Node 24 / Host)
1. **Add `systemOneExtractor` in [`cues/extractors.mts`](cues/extractors.mts):**
   - Calls `POST http://127.0.0.1:8000/v1/systemone` (works identically for both [`hs-decide-1-flash`](HS_DECIDE_1_FLASH.md) and [`Ivonnet-0.8B`](IVONNET_0.8B.md)).
   - Returns `{ urgency, credentialRequest, unusualPayment }` for `cues/eval.mts` and `{ anticipatedIntent, dangerScore, probs }` for full-state anticipation.
2. **Add `Stage2Gate` wrapper around [`model.mts`](model.mts):**
   - Runs `CalmGuardModel.decide(observation)` (Stage 1) first.
   - Calls Stage 2 **only** when `Stage 1` is ambiguous (`score` in `[2, 3]`, or `scam` manual check with `< 2` lexicon cues).
   - If Stage 2 is unavailable or times out (>300 ms), **fails closed** to the Stage 1 decision cleanly.
3. **Add EWMA / Beta-Bernoulli habit row fields** (backward-compatible extension to `RoutineRow` in `model.mts` and `ets/CalmGuardModel.ets`, preserving `reset()` and explicit-feedback-only updates).

### Phase 2 — Native Huawei / HarmonyOS NEXT Integration (API 20+ / Pura 70)
1. **Keep [`ets/CalmGuardModel.ets`](ets/CalmGuardModel.ets) as the zero-permission Stage 1 engine** (already verified `PASS 14/14` natively on Oniro API 26).
2. **Bundle Stage 2 (`hs-decide-1-flash` `Q4_K_M` GGUF, ~500–600 MB) via HarmonyOS NDK + `llama.cpp` + N-API:**
   - Cross-compile `llama.cpp` for `arm64-v8a` into `libcalmguard_decide.so`.
   - Expose one async N-API method `decide(stateJson, questionsJson) -> probsJson` called via ArkTS `TaskPool` (never blocks UI thread).
   - Keep weights unloaded while idle; load on demand for manual **Check this screen** or ambiguous events; fall back silently to Stage 1 under memory pressure.
3. **Optional Kirin NPU Path (`MindSpore Lite Kit`):**
   - Distill `hs-decide-1-flash`’s calibrated probabilities into a pure-Transformer `.ms` student model so Stage 2 can run directly on the Pura 70 DaVinci NPU with minimal battery draw.

---

## 6. Research References Behind This Design
- **Liao, Greenewald, Klasnja & Murphy (2020):** *Personalized HeartSteps: A Reinforcement Learning Algorithm for Optimizing Physical Activity* (`arXiv:1909.03539`, ACM IMWUT) — contextual bandits + fatigue/burden control for mobile interventions.
- **Tomkins, Liao, Klasnja & Murphy (2021):** *IntelligentPooling: Practical Thompson Sampling for mHealth* (Machine Learning) — Bayesian personalization from tiny per-user histories.
- **Huawei Noah’s Ark Lab (ICLR 2025):** *LiMAC* (`arXiv:2410.17883`) — fast small on-device predictor first, larger model only when needed.
- **PRPF (`arXiv:2606.03236`):** cheap perception gate first to suppress false triggers before invoking a heavier reasoner.
- **Decision Models:** [`hindsight-ai/hs-decide-1-flash`](HS_DECIDE_1_FLASH.md) & [`illuin/Ivonnet-0.8B`](IVONNET_0.8B.md) (both Apache-2.0, 0.8B, single-forward-pass calibrated decisions via `/v1/systemone`).
