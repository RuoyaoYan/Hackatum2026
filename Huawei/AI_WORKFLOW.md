# AI workflow

## CalmGuard kickoff · 29 November 2026

The team specified five protections for older adults and asked Codex to prepare four independently testable workstreams. The implementation brief called for one device-local owner profile, hand-set priors, bounded explicit-feedback learning, a shared warning card, native-system reuse, target-specific capability gates and paired positive/quiet fixtures. Earlier product drafts were reconciled against that brief, the sponsor challenge, workshop slides and documented device observations. [Kickoff issue](https://github.com/RuoyaoYan/Hackatum2026/issues/19) · [Product specification](README.md)

Codex coordinated GPT-6.2 Astra agents for the contract and planning, and GPT-6.2 Sol for SDK/device inventory and native setup. The tools included PowerShell, Node's test runner, Git, GitHub CLI, official sponsor and platform sources, and project workflows for parallel dispatch, codebase inspection, PDF review and HarmonyOS device work. Repository instructions supplied the claim, review and publication protocol. The primary agent reviews the combined files and independently runs the checkout checks. The linked kickoff issue records the revision, results and open gaps.

**Runtime design.** On-device event adapters produce minimized observations. A local deterministic scorer combines current cues and owner-specific aggregates into an intent, score and reason codes. Hard gates protect emergency calls and prevent unsupported actuation. Explicit right/wrong feedback can change bounded weights. A passive dismissal or timeout leaves weights alone. Scam checks use local content cues, with permitted on-device OCR only when readable accessibility text is insufficient. Drop raw text and pixels after evaluation. Reset deletes learned state while retaining chosen settings, contacts and place. No external inference service is part of the MVP.

**Validation.** Use synthetic histories for a reproducible cold-start vs learned comparison and for emergency, race and permission cases. Report changed decisions, misses and unnecessary warnings. On real targets, document capability, signing, presentation, measured timing and user interaction independently. A fixture passing does not establish real-device behavior. Screen coverage, energy and usability measurements belong to the implementation workstreams. [Delivery checklist](https://github.com/RuoyaoYan/Hackatum2026/issues/3)

The checked-in ArkTS starter built with the OpenHarmony API 20 SDK. We verified a fresh launch on the API 26 Oniro OEM emulator. The same HAP failed Pura 70 signature verification. A target-specific, code-signed HAP built from the same payload installed and reached the foreground on the API 23 Pura 70 with zero requested app permissions. The starter opens a status page. [Build and evidence](docs/target-evidence.md)

## Extend this log at integration

For each PR record the date and revision, model/version when available, tools, prompts or reusable instructions, changes accepted after human or automated review, tests and evidence, unsuccessful approaches and remaining limitations. Provide the actual inference flow, data retention, validation numbers and device coverage for the submitted build. Redact credentials, personal data and restricted sponsor material.

Earlier kickoff work used Codex and Agent Reach to organize the public workspace and draft the team handoff and build guide. The initial concept gallery is historical research.
