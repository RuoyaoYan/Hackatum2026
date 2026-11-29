# CalmGuard

CalmGuard helps an older adult recognize a likely mistake while using their phone. The five protections cover an accidental outgoing call, familiar Wi-Fi, getting stuck navigating, scam cues on screen, and a mistaken decline of a family call. Each uses the same phone owner's local behavior profile and one accessible warning card.

## Run the Oniro demo

Use the [native build and install guide](native/README.md) and the [two-page browser companion](workstreams/platform/browser-fixture/README.md). On the patched development image, enable automatic browser checks in **Settings → Accessibility → Senior mode**, then enable **Scam warnings** in CalmGuard. Open the payment reminder in the companion, then the urgent notice. The reminder should stay quiet. The urgent notice should display the warning over the browser. Tap **Verify separately** to dismiss it. The recorded run used revision `692ca86`. [Recording and target results](https://github.com/RuoyaoYan/Hackatum2026/issues/20#issuecomment-7250656269)

## Start on your laptop

Find your workstream issue on the [team task list](../../README.md). Check your account and claim on the [team board](https://github.com/RuoyaoYan/Hackatum2026/issues/1) before editing. Start your issue's branch from the shared kickoff revision. Each command below runs independently from the repository root with Node.js 24 on Windows or macOS. The fixture tests use Node's built-in test runner and TypeScript stripping. There is no package installation step.

| Issue and sole write area for a first contribution | Run from the repository root | First deliverable |
| --- | --- | --- |
| [#20 · Connect CalmGuard to the phone and emulator](https://github.com/RuoyaoYan/Hackatum2026/issues/20) · [platform](workstreams/platform/) and [native](native/) | `node --test Huawei/CalmGuard/workstreams/platform/kickoff.test.mts` | Open the native app, build with the approved local SDK, and record one capability on each target or the exact blocker. The fixture demonstrates scoped capability evidence and a one-use conditional call action. |
| [#21 · Build the model that predicts when someone needs help](https://github.com/RuoyaoYan/Hackatum2026/issues/21) · [profile](workstreams/profile/) | `node --test Huawei/CalmGuard/workstreams/profile/kickoff.test.mts` | Extend the saved-place replay with a second policy, using its positive and quiet fixtures. Retain the two-profile comparison and explicit-feedback tests. |
| [#22 · Design the warning cards and protection settings](https://github.com/RuoyaoYan/Hackatum2026/issues/22) · [warnings](workstreams/warnings/) | `node --test Huawei/CalmGuard/workstreams/warnings/kickoff.test.mts` | Present one injected decision with accessible native controls. Bind operable, choice, loss, disable and reset events before asking Platform to wire the overlay host and Settings entry. |
| [#23 · Detect scams on screen and test the five protections](https://github.com/RuoyaoYan/Hackatum2026/issues/23) · [scam](workstreams/scam/) | `node --test Huawei/CalmGuard/workstreams/scam/kickoff.test.mts` | Add one paired benign and suspicious synthetic browser case, then prove a manual check in the real browser. Measure text and OCR reads independently. |

Run every lane and the combined call race with one command.

```sh
node --test "Huawei/CalmGuard/**/*.test.mts"
```

The starting examples run in memory and exercise no device operations. Install, signature, native grants, overlay operation and energy use need separate evidence. Use the [build and demo checklist](../docs/build-and-demo.md) and the [native project](native/) for that work.

## Use the contract

The [v1 records](contract/v1.mts) define the five feature IDs, categorical facts, choices, feedback, operable/lost acknowledgement, scoped action result, owner settings and per-build capabilities. The [fixture module](contract/fixtures.mts) exports a monotonic fake clock and ten named synthetic cases. Each case pairs an observation with an expected decision. Values serialize directly to JSON for a native test harness. For example, print the saved-place pair with this command.

```sh
node --input-type=module -e "import { fixtures } from './Huawei/CalmGuard/contract/fixtures.mts'; console.log(JSON.stringify(fixtures.savedPlace, null, 2))"
```

| Protection ID | Warning fixture | Quiet fixture |
| --- | --- | --- |
| `outgoingCall` | `pocketCall` | `emergencyCall` |
| `wifi` | `savedPlace` | `nativeReconnect` |
| `stuck` | `navigationLoop` | `reading` |
| `scam` | `scamRequest` | `benignNotice` |
| `familyCallback` | `familyDecline` | `remoteHangup` |

Each observation carries a schema version, target, registered origin, opaque incident and subject IDs, the protection's consent generation, and monotonic sample time. Unknown evidence has an explicit value. Validate untrusted records at ingress. The OS adapter owns provenance, call identity, classification and permissions. Raw screen text, pixels, contact details and network credentials stay behind their adapters. A scam observation contains only extraction method and coarse cues. Scores and cooldowns in the fixtures illustrate the interface and require policy calibration.

The `context` field lets one owner's local profile recognize a routine across separate incidents. While the protection is enabled, its adapter may issue a random opaque `bucketId` for a consented context, such as the deliberately saved place. Keep the mapping private to that owner and protection. Generate tokens independently of phone numbers, contact names, network identifiers, GPS and screen content. Supply the current coarse `localTimeBand` (morning, afternoon, evening or night) only when the policy uses it. Use `null` for an unavailable bucket and `unknown` for an unavailable band. The Wi-Fi replay uses the starting prior whenever either is missing. Its aggregate key contains the bucket and band. The ephemeral `subjectId` binds only the current operation. Disabling the protection stops context collection and invalidates pending feedback. Reset learning clears aggregate counts and corrections. Replacing a saved place issues a fresh token.

A decision carries predicted intent, score, reasons and ordered choices. A warning starts when its controls become operable. **Keep call**, disabling the protection, host loss and permission loss disarm its pending action. An answer disarms it and extends its scheduled display once by three seconds. The fixture sink checks the same subject, incident, generation, target and build, direction, nonemergency classification and live dialing/ringing state at simulated commit. Both callback orders at the five-second deadline run in the [combined fixture test](contract/integration.test.mts). On a real target, guarded timeout requires evidence for an atomic, conditional operation. Both targets start in advisory mode for eligible calls until that evidence exists. That advisory offers **Keep call** and native call controls. Emergency services and unknown classification stay quiet. A personal emergency contact may receive a pocket-evidence advisory.

## Integrate without sharing edit paths

Add your lane's code, tests and synthetic input under its workstream directory. Lane-owned ArkTS modules can start under that directory's `ets/` subfolder as soon as the issue is claimed. Use concrete ArkTS records and the v1 field names at the boundary. Consume serialized fixtures in native tests. Keep host imports such as `node:test` and the fixture action sink in the host-side tests.

Platform owns [contract](contract/), native manifests, build/signing and the native composition root. Hand Platform a tested revision, the exported ArkTS entry point, its v1 input/output and any native permissions it needs. Platform includes that module in the native build and binds it to the verified adapter. The other three lanes can submit their first PRs entirely inside their own directories.

Record capability evidence separately for the Oniro OEM emulator and USB Pura 70. Include the build and API, operation, signing/permission state, input origin and independently observed outcome. Carry denied, unsupported and unverified capabilities through the contract. A fixture result authorizes only a fixture run. Record browser, WhatsApp and Gmail coverage separately and keep real screen content and private signing material local.
