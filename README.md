# CalmGuard: on-device intent and recovery layer for OpenHarmony

hackaTUM 2026 · Huawei challenge "Imagine What's NEXT" · Challenge area: **Intelligence** (on-device behavioral modeling and contextual recovery, with accessibility as the main use case)

CalmGuard is a privacy-preserving safety layer for OpenHarmony, Oniro and HarmonyOS (API 20 and later). Older adults are often moved to a separate simplified mode. CalmGuard instead lets them keep using the Phone, Settings and Browser apps they already know. A small personal profile runs on the device and stays quiet during normal use. When several signals point to a likely mistake, CalmGuard shows one accessible floating card with a way back.

We designed and calibrated it for older adults, where mistakes cost the most. The same opt-in engine and five independent switches also help any phone owner with pocket dials, being stuck offline, navigation loops and phishing pages.

---

## Submission deliverables

| Deliverable | Location |
| --- | --- |
| Public source | [Final source on `main`](https://github.com/RuoyaoYan/Hackatum2026/tree/main) |
| Recorded demonstration | The team recorded the 6.49-second [Pura 70 cross-app run](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251807394). The recording is held on the lab laptop; the linked report contains its checksum and what it shows. |
| Signed `.hap` packages | The lab installed [Oniro API 26 build `096737e`](https://github.com/RuoyaoYan/Hackatum2026/issues/1#issuecomment-7252971524) and [Pura 70 build `4fccb24` with the separate practice browser](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7251807394). The reports provide package checksums. See [build and install](#setup-test-build-and-launch) to reproduce the Oniro build. |
| Architecture and implementation | [On-device observation, prediction and recovery](#architecture-and-on-device-intelligence) |
| AI workflow and product AI documentation | [AI_WORKFLOW.md](AI_WORKFLOW.md) |
| Five-protection specification | [Huawei/README.md](Huawei/README.md) |
| Results by target and emulator | [Huawei/docs/target-evidence.md](Huawei/docs/target-evidence.md) |
| Native build and signing guide | [Huawei/CalmGuard/native/README.md](Huawei/CalmGuard/native/README.md) |
| Platform issues and what worked | [Platform feedback](#platform-feedback) |

---

## The five protections and where they were verified

On our patched Oniro Settings build, CalmGuard appears under **Settings → Accessibility → Senior Mode**. When a protection triggers, it shows one accessible V6 floating warning card over the current app. Every protection is off by default and can be switched on separately.

| Protection | CalmGuard warns when | CalmGuard stays quiet when | Verified on |
| --- | --- | --- | --- |
| 1. Accidental outgoing call (`outgoingCall`) | An outgoing call is dialing or ringing and there is corroborating pocket or accidental-touch evidence. Personal emergency (ICE) contacts get an advisory only. | Emergency numbers (`112` etc.), unclassified calls, answered calls and normal calls. | Oniro API 26 and Pura 70 API 23: advisory card with fixture call events. When the OS denies opening Phone (error `201`), the card shows manual Phone steps. CalmGuard 0.2.0 never ends a call itself; guarded hang-up stays off until atomic native enforcement is proven. |
| 2. Familiar Wi-Fi (`wifi`) | The owner is on mobile data (or offline on Oniro) and a fresh scan finds a saved familiar network that matches their learned routine. | The phone is already connected or reconnecting (`nativeHandled`), the owner is new and has no routine yet, or the owner declined for this visit. | Pura 70 and Oniro: card over Settings with a fixture visit. The live offline-to-saved-Wi-Fi path on Oniro (`--wifi`, VirtWifi) is implemented and covered by host tests; no device run is recorded yet. |
| 3. Stuck navigation (`stuck`) | At least two different signs in the same episode, for example repeated Back taps and cycling between the same screens. | Slow reading, ordinary browsing or a single Back press. | Oniro API 26: live in-app Back and page cycle warned after a quiet first Back, and the Home guidance led to the launcher. The Settings A–B–A–B–A cycle is covered by host tests. Pura 70 API 23: warning and quiet pair with fixture inputs. |
| 4. Scam check (`scam`) | The owner explicitly shares or pastes text and taps **Check this text**, or, with automatic checks on, a browser page settles and at least two different scam cues agree (urgency plus a credential request or an unusual payment). | Benign notices, including negated wording such as "We will never ask for your PIN", protected or locked screens, and pages where the browser shows its own warning. | Pura 70 API 23 (4fccb24) and the Oniro API 26 lab guest: automatic floating warning and manual share path over the separate offline ArkWeb practice browser. The payment reminder stays quiet, the urgent notice warns, and **Verify separately** closes the card and returns focus to the browser. On a slower software-emulated Oniro guest, the automatic card became usable in 1 of 3 runs at dae1fc3. The practice pages are local synthetic pages. The app reads accessibility text only and has no OCR path. |
| 5. Family callback (`familyCallback`) | The background path needs a matching missed-call record for the family contact the owner selected. A simulated example exercises a mistaken local decline. | Other contacts, answered calls, ambiguous records and deliberate declines. | Both targets displayed the advisory with fixture input. The background call-history path has host coverage and requires the target grant for `READ_CALL_LOG`. |

Each result in the repository and the demo is labelled **Native** (real OS API or interaction), **Advisory** (guidance the owner acts on, with no automatic action), **Fixture** (synthetic input through real code or APIs) or **Blocked** (capability unavailable or unverified). [Huawei/docs/target-evidence.md](Huawei/docs/target-evidence.md) lists each result with its revision and package digests.

---

## Architecture and on-device intelligence

CalmGuard runs on the device without a network inference service. The prediction model receives categorical facts. The selected family number and saved access point are matched using salted fingerprints stored in local preferences.

```mermaid
flowchart LR
    events["OS events"] --> adapters["Platform adapters"]
    adapters -- "ObservationV1" --> model["On-device model"]
    model -- "DecisionV1" --> card["Warning card"]
    card -. "right / wrong feedback" .-> model
```

| Stage | Code | What it does |
| --- | --- | --- |
| OS events | | Accessibility, Wi-Fi, telephony, call log, Settings IPC and share `Want` events. |
| Platform adapters | `native/entry/src/main/ets/platform/` | Check owner consent, foreground and screen state, and bundle scope. Pass on only categorical facts, an opaque `bucketId` and a coarse time band. |
| On-device model | `CalmGuardModel.ets` (mirrored in `model.mts`) | 1. Fixed safety gates: emergency exempt, unclassified quiet, `nativeHandled`.<br>2. Hand-set priors, per-owner counts and a ±2 explicit-feedback correction.<br>3. Evidence floor: learning alone never triggers a warning.<br>Each routine also keeps a habit estimate. When hard evidence is present but the rule score is inconclusive, it can raise the decision to an advisory. An optional Stage 2 hook has a 300 ms budget; no Stage 2 model ships, so the shipped path is synchronous Stage 1.<br>Passive dismissals and timeouts never change weights. Output is a `DecisionV1` with kind, intent, score, reasons and choices. |
| Warning card | `WarningHost.ets`, `WarningCard.ets` | One card above the current app, with touch limited to the card, fixed wording and large controls. Rechecks consent, incident and live state before acting. |

### Platform capabilities used
* **`@kit.AccessibilityKit` (`AccessibilityExtensionAbility`):** scoped with `setTargetBundleName` and declaring only the `retrieve` capability. No gestures, key events or screenshots.
* **`SYSTEM_FLOAT_WINDOW` (ArkUI V6 floating window):** shows one card over another foreground app and limits touch input to the card.
* **System Settings integration (`@ohos.commonEventManager` + `senior-mode-calmguard.patch`):** adds five switches and an explicit consent flow to **Oniro Settings → Accessibility → Senior Mode**. Events are filtered by `publisherBundleName` and requests are matched by UUID.
* **Lifecycle and power (`@ohos.power`, `@ohos.screenLock`, `abilityAccessCtrl`):** pending checks are cancelled when the screen locks or turns off, the window changes, a permission is revoked or the protection is switched off.
* **ArkTS ports (`CalmGuardModel.ets`, `ScamCheck.ets`):** the same deterministic logic as the TypeScript versions, checked for parity under Node 24. The ArkTS model also carries the habit estimate, which has its own tests. The model is compiled into the API 20 `.hap`, and its native runner passed 14/14 on a physical Pura 70 and on Oniro.

### Validation snapshot
* **Host and ArkTS parity suite:** 103/103 CalmGuard tests passed on Node 24.22.3 after merging the eight workstreams. The staged product and practice-browser inputs match the tested `096737e` revision byte for byte. The suite covers contract validation, call-answer races, consent, Settings events, browser settling and the habit estimate.
* **Five-protection matrix (`verify-five.mts`):** 18/18 rows pass (positive, quiet, disabled, missing-capability and unreadable-screen cases).
* **Personalized replay (`replay.mts`):**
  * Owner `anna` wants Wi-Fi reminders at the saved place: priors give `5 warnings, 3 misses, 0 unnecessary`, learned gives `6 warnings, 2 misses, 0 unnecessary`. The same saved-place observation changes from quiet to warning.
  * Owners `ben` and `cara` prefer mobile data in the same situation, and CalmGuard stays quiet for them (`0 unnecessary`).
  * Ordinary benign trace: 0 unnecessary warnings in 300 observations.
* **Physical Pura 70 (OpenHarmony 6.1.0.105, API 23):** native model runner PASS 14/14. At 4fccb24 the automatic browser warning appeared over the separate ArkWeb practice browser, and the operator tapped **Verify separately** 2.767 s after opening the page. The phone still runs 4fccb24: later builds add `GET_WIFI_INFO` and `READ_CALL_LOG`, which the phone's signing profile does not cover yet.
* **Oniro OEM emulator (OpenHarmony 7.0.0.39, API 26):** native Senior Mode switches work, and the automatic floating warning became operable 998 ms after the request on the lab guest (692ca86). A second teammate reproduced the build from a clean checkout on a slower software-emulated guest: install, launch, the quiet reminder and the manual warning passed, but the automatic card became usable in only 1 of 3 runs at dae1fc3 (see platform feedback 6). At 096737e the model runner passed 14/14 on Oniro. In the integrated app, an explicit Yes raised the habit estimate from 0.15 to 0.405 and a No lowered it, a plain dismissal left it unchanged, and Reset learning restored 0.15.

---

## Setup, test, build and launch

### Verified tool versions
| Component | Verified version |
| --- | --- |
| Host test runtime | Node.js `24.x` (merged checkout verified on `24.22.3`; tests use the built-in runner) |
| OpenHarmony SDK | OpenHarmony Full SDK `6.0.0.47` (`API 20`, declared `compatibleSdkVersion: 20`) |
| Build toolchain | Huawei Command-Line Tools `6.1.1.280` (`Hvigor 6.24.2`) + Oniro App Builder `0.23.0` |
| Emulator target | Oniro OEM Emulator (`OpenHarmony 7.0.0.39`, `API 26`, x86_64) |
| Physical device target | Huawei Pura 70 (`ADY-AL00`, `OpenHarmony 6.1.0.105`, `API 23`, USB HDC) |
| Oniro Settings patch SDK | OpenHarmony Full SDK `26.0.0.39` (`API 26`, Linux build; only needed for the optional Senior Mode patch) |

### 1. Run the tests and replay (no SDK needed, about 10 s)

From the repository root with Node.js 24 installed:

```powershell
node --version
node --test "Huawei/CalmGuard/**/*.test.mts"
node Huawei/CalmGuard/workstreams/profile/replay.mts
node Huawei/CalmGuard/workstreams/scam/verify-five.mts --model Huawei/CalmGuard/workstreams/profile/model.mts
```

### 2. Stage, sign and build the API 20 `.hap` (`org.hackatum.calmguard.wifi`)

Install Oniro App Builder with `npm install -g @oniroproject/oniro-app@0.23.0`. Get the API 20 Full SDK and Huawei CLI for your host from the [Oniro Full SDK guide](https://docs.oniroproject.org/application-development/environment-setup-guide/full-public-sdk/) and [CLI setup guide](https://docs.oniroproject.org/application-development/environment-setup-guide/oniro/setup/). Use the pinned versions above for the reference build. Point `ONIRO_SDK_ROOT_DIR` at the SDK root containing `windows/20` or `linux/20`, and `ONIRO_CMD_TOOLS_PATH` at the Huawei tools root. Stage outside the checkout.

```powershell
$stage = Join-Path ([IO.Path]::GetTempPath()) ("calmguard-" + [guid]::NewGuid().ToString("N"))
node Huawei/CalmGuard/workstreams/platform/stage-native.mjs $stage
if ($LASTEXITCODE -ne 0) { throw 'CalmGuard staging failed.' }
Push-Location $stage
try {
    oniro-app sign --apl system_basic --app-feature hos_system_app `
      --acls ohos.permission.ACCESSIBILITY_EXTENSION_ABILITY `
      --app-privilege-capabilities AllowAppUsePrivilegeExtension
    if ($LASTEXITCODE -ne 0) { throw 'CalmGuard signing setup failed.' }
    oniro-app build --module entry
    if ($LASTEXITCODE -ne 0) { throw 'CalmGuard build failed.' }
} finally {
    Pop-Location
}
```

The staged emulator package is `entry/build/default/outputs/default/entry-default-signed.hap`. Build the separate [ArkWeb browser HAP](Huawei/CalmGuard/workstreams/platform/browser-fixture/README.md) for the demo. Enable the system service using the [Oniro Senior Mode setup](Huawei/CalmGuard/workstreams/platform/oniro-settings/README.md). The [native guide](Huawei/CalmGuard/native/README.md#sign-and-install-for-the-selected-target) documents the Pura 70 signing requirements and verified revision.

### 3. Install and launch on the emulator or a device

```powershell
hdc list targets
$device = "<your-device-serial-or-127.0.0.1:55555>"
$hap    = "<path-to-signed-CalmGuard.hap>"

oniro-app app verify $hap
hdc -t $device install -r $hap
hdc -t $device shell bm dump -n org.hackatum.calmguard.wifi
hdc -t $device shell aa start -b org.hackatum.calmguard.wifi -a EntryAbility
```

### 4. Try the demo flow
1. Enable the CalmGuard service and turn on **Scam warnings** (see the native guide), then launch **CalmGuard test browser** (`org.hackatum.calmguard.browserfixture`) → **Open practice pages**.
2. Open **Payment reminder**. CalmGuard stays quiet.
3. Open **Urgent notice**. CalmGuard shows the floating V6 warning card over the browser.
4. Tap **Verify separately**. The card closes, shows trusted-contact guidance and returns focus to the browser.
5. In **CalmGuard** (or **Settings → Accessibility → Senior Mode** on the patched Oniro image), switch any of the five protections, look at the five paired warning and quiet examples, or tap **Reset learning**. Reset clears learned counts and feedback but keeps the switches and saved places.

---

## Platform feedback

What we ran into while building with OpenHarmony Full SDK 20 and 26, Oniro App Builder, the Oniro emulator and a physical Huawei Pura 70:

### Issues with the development platform
1. **Target-specific code signature rejection (`9568393`):** HAPs signed with `oniro-app sign` passed offline `app verify` and installed on the Oniro emulator, but the OpenHarmony 6.1 Pura 70 rejected them with error `9568393`. We had to code-sign the unsigned HAP with Full SDK `hap-sign-tool sign-app -compatibleVersion 20 -signCode 1`, using the device's certificate chain and release profile. A clearer message for `9568393` (profile mismatch versus missing code signature) would have saved hours.
2. **Stock Accessibility settings have no toggle for third-party services:** on stock Oniro `7.0.0.39` (API 26), **Settings → Accessibility** only shows Senior Mode, vision, hearing and interaction items. There is no way to enable a third-party `AccessibilityExtensionAbility` there. We patched Oniro's open-source `applications_settings` to show CalmGuard inside Senior Mode; as a system app, CalmGuard can also enable its own service through `accessibility.config.enableAbility` after the owner taps a button. How an owner first enables the service on an unconfigured stock phone is still open.
3. **Phone launch from an overlay denied (`201`), and call ending not guaranteed:** opening the Phone app from a floating overlay returned OS error `201` on the guest. We could not prove on either target that ending a call is atomic, that is, that it can never hang up a call that was answered right at the 5-second boundary. CalmGuard therefore shows advisory cards with manual steps instead of acting on the call.
4. **Touches passing through the floating window, and button press animations:** a full-screen transparent `SYSTEM_FLOAT_WINDOW` at first let taps outside the card reach the browser toolbar underneath. During V6 press animations, the visibility check briefly reported the button as lost. Limiting the touch region to the card and measuring visibility on the stationary parent container fixed both.
5. **ArkWeb local page restrictions:** ArkWeb blocked navigation between local fixture files. We packaged the two HTML practice pages as raw resources and load them directly, with network access disabled.
6. **Windows Hypervisor Platform crash on AMD Ryzen (`SIGILL`):** on a Windows laptop with an AMD Ryzen 5 7530U, the Oniro x86_64 emulator reboot-looped under WHPX. `foundation` crashed with signal 4 (illegal instruction), even with the AES, PCLMUL, ADX and SHA flags added. It only booted in software emulation (`--accel tcg` plus the kernel flag `noapic`), with about 4 minutes to boot and 20–30 s per page load. On that guest the warning card needs 5.7–6.5 s to become usable. That exceeded the 2.5 s browser lease, so dae1fc3 added a bounded 6-second preparation window; the card then became usable in 1 of 3 runs.
7. **Emulator coverage gaps:** the Oniro emulator has no screen-reader toggle, so spoken screen-reader focus is unverified. It also has no simulated mobile data, so the cellular-to-Wi-Fi handoff cannot be tested end to end without a phone.

### What worked well
1. **Open-source Oniro:** because Oniro's Settings app is open source, we could add CalmGuard's switches to Senior Mode (`applications_settings`) directly instead of working around a closed system UI.
2. **Scoped `AccessibilityExtensionAbility` and `CommonEventManager` IPC:** `setTargetBundleName` scoping and Common Events filtered by `publisherBundleName` worked reliably once the app was signed with `system_basic` and `AllowAppUsePrivilegeExtension`.
3. **ArkTS and Node 24 parity:** we wrote the prediction model (`CalmGuardModel.ets`) and the scam cue analyzer (`ScamCheck.ets`) as dependency-free ArkTS with TypeScript twins. That let us iterate with 92 Node 24 tests that run in about 10 seconds before going to hardware. The compiled model runner then scored 14/14 on the Pura 70.
4. **Offline verification tools:** `oniro-app app verify`, `hap-sign-tool verify-app` / `verify-profile` and `hdc shell bm dump` made signing and privilege problems visible, and let two teammates reproduce each other's builds on separate machines.

---

## Repository structure

```text
.
├── README.md                              # Project overview, architecture, build guide & platform feedback
├── AI_WORKFLOW.md                         # AI tools used in development & on-device intelligence
├── Huawei/
│   ├── README.md                          # Detailed five-protection specification & design rules
│   ├── AI_WORKFLOW.md                     # Detailed AI log per milestone
│   ├── docs/
│   │   ├── build-and-demo.md              # Target-specific build, signing & demo procedures
│   │   └── target-evidence.md             # Dated per-target verification log (Oniro API 26 & Pura 70 API 23)
│   └── CalmGuard/
│       ├── contract/                      # Shared v1 observation/decision/feedback schema & golden fixtures
│       ├── native/                        # API 20 ArkTS/ArkUI Stage app (accessibility service, overlay, adapters)
│       └── workstreams/
│           ├── platform/                  # Staging scripts, Oniro Senior Mode patch, offline ArkWeb fixture, tests
│           ├── profile/                   # On-device behavioral model (TS + ArkTS), synthetic replay & parity tests
│           ├── scam/                      # Clause-aware scam cue extractor (TS + ArkTS), scheduler, test pages & emulator harness
│           └── warnings/                  # Shared V6 accessible warning card, copy, settings preview & tests
└── tools/                                 # Team board and handoff helpers (tested in GitHub Actions)
```
