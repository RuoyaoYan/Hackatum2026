# AI workflow

This is a working log for the Huawei submission. Keep it alongside the submitted source and update it as the product work progresses.

## Kickoff documentation

- OpenAI Codex helped organize the workspace and draft kickoff, build and handoff instructions. The task was to preserve the existing concept material, follow the sponsor brief, and document how teammates will choose, build and verify a prototype. The Agent Reach skill guided the read-only GitHub lookup, which used built-in web access. The agent used PowerShell to move the existing material and compared SHA-256 hashes before and after the move.
- The sponsor requirements and issue checklist informed the text. This entry covers documentation work. Product selection, application behavior and device validation are pending.

## CalmGuard candidate handoff · 28 November 2026

[Task #8](https://github.com/RuoyaoYan/Hackatum2026/issues/8) covered the feature list, implementation plan and coordination for a candidate project. The owner requested an interview, comparison with existing products, several rounds of council review for consequential choices, and a plan teammates could self-claim. Their confirmed decisions include a one-tap override, local pattern learning, incident-specific sharing, two end-to-end demos, and the labeled cooperating control if a stock switch cannot be paused. Follow-up prompts requested specific consideration of hardware, battery, processing and compatibility.

OpenAI Codex coordinated GPT-6.2 Astra and Sol advisers, independent source research, documentation writers and cross-reviewers. The grilling, domain-modeling, PDF, Agent Reach, dispatching-parallel-agents and LLLM Council workflows supported this planning task. Sources included the public workshop, challenge, official platform documentation, product materials and original studies. Tools included web search, local PDF inspection, PowerShell, HDC, Git and GitHub CLI. Independent reviewers checked feature/contract agreement, accessibility, task parallelism, permissions and judging evidence. The review corrected a cached-visit learning inconsistency and clarified screen-reader activation, device reservations and partner-app scope. The council met in six rounds, including a blind review of four peer opinions per adviser. The final round considered the older Huawei electricity card, biller-sourced balances, existing safe-navigation suggestions and carrier call-loss warnings. It narrowed the proposed novelty and added a comprehension check for the matching-balance case.

Read-only HDC preflight verified target APIs, ABIs and interface presence. A second check on the physical ADY-AL00 confirmed HarmonyOS 6.1.0 and product build 6.1.0.105 separately from its API level. An installable commercial signature is still outstanding. The final feature and pitch choices belong to the team on [issue #16](https://github.com/RuoyaoYan/Hackatum2026/issues/16). No CalmGuard build, runtime inference, battery or usability result is claimed here. The initial runtime design uses bounded on-device frequency learning and deterministic current-harm rules with no cloud model requirement. Planned inputs, retention, failure behavior and validation are in the [v1 contract](ElderSafetyNet/interfaces.md). The implementation team should update this log with the actual runtime, configuration, prompts, device tests, failures and human validation as work lands.

When the team asked where to find the features, Codex consolidated the agreed behavior into a [numbered V1 feature list](ElderSafetyNet/README.md#v1-feature-list) and added a direct link from the Huawei track README.

## Log each AI-assisted change

Record the date and task link, model or service and version where available, agents, MCP servers, skills and other tools used. Include the main prompts, reusable instructions and configuration, the outputs incorporated into the app, and the human review or tests supporting them. Capture failures, known limitations and lessons. Remove credentials, personal data and confidential information from the published log.

If the submitted app uses AI at runtime, add the model or service, inference flow, where processing takes place, inputs and retention, privacy controls, validation results and known limitations.
