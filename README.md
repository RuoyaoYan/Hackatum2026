# CalmGuard · Huawei at hackaTUM 2026

CalmGuard helps older adults recover from likely mistakes while using their phone. One private, on-device profile predicts what the owner usually intends. The MVP covers accidental calls, returning to familiar Wi-Fi, getting stuck in navigation, checking a screen for scam cues, and recovering from an accidental family-call decline.

**[Start your shift](docs/team-setup.md#2-paste-this-into-your-coding-agent)** · [Five protections and acceptance criteria](Huawei/README.md) · [Runnable starter](Huawei/CalmGuard/README.md) · [Team board #1](https://github.com/RuoyaoYan/Hackatum2026/issues/1)

| Task | First owner | First independently testable result |
| --- | --- | --- |
| [#20 · Connect CalmGuard to the phone and emulator](https://github.com/RuoyaoYan/Hackatum2026/issues/20) | dollarviper | Build and launch the starter on Oniro, publish target capabilities and exact-call action limits. Coordinates USB Pura 70 access. |
| [#21 · Build the model that predicts when someone needs help](https://github.com/RuoyaoYan/Hackatum2026/issues/21) | Lukasinode | Predict different Wi-Fi intentions for the same observation using two synthetic owners. Test all five policies. |
| [#22 · Design the warning cards and protection settings](https://github.com/RuoyaoYan/Hackatum2026/issues/22) | RuoyaoYan (invited) | Drive the card, countdown, five toggles and reset from injected decisions and a fake clock. |
| [#23 · Detect scams on screen and test the five protections](https://github.com/RuoyaoYan/Hackatum2026/issues/23) | mortar3108 | Distinguish risky and benign synthetic text and prove when automatic OCR stays idle. |

Assignees are the starting allocation. Confirm your own claim on the board before editing. Every lane has a branch and test that runs on Node 24 without DevEco, a phone, signing credentials or package installation. The platform owner assembles the native app. Use [#3](https://github.com/RuoyaoYan/Hackatum2026/issues/3) for the HAP, demo, judging evidence and submission checklist. The submission deadline is **Sunday, 29 November at 10:00 CET**. [Live Devpost schedule](https://hackatum26.devpost.com/details/dates)

**Verified starting point.** The API 20, permission-free native starter launches on the API 26 Oniro OEM emulator and the API 23 Pura 70. The phone required a different code signature. The five live protections, operable system overlay and device-level action proofs are the work tracked above. [Results by target and feature](Huawei/docs/target-evidence.md)

[Build and device guide](Huawei/docs/build-and-demo.md) · [AI workflow](Huawei/AI_WORKFLOW.md) · [Sponsor challenge](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/huawei-challenge.md) · [Workshop PDF](https://github.com/onirodeveloper/hackatum2026-challenge/blob/main/presentation/Huawei%20Challenge%20Workshop.pdf)
