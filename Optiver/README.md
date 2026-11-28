# Optiver · HackaTUM 2026

Use this folder to coordinate work for the simulated Optibook exchange. Any teammate can pick up an Optiver task. The [track checklist, issue #2](https://github.com/RuoyaoYan/Hackatum2026/issues/2) records current status. Use the [team board, issue #1](https://github.com/RuoyaoYan/Hackatum2026/issues/1) for requests and handoffs.

Optibook has a hard position limit of **±100 lots per instrument**. The sponsor reset is scheduled for after **10:00 CET on Sunday, November 29**, followed by the **30-minute competition run**. The team will name one operator and one backup before the run. Both are currently unassigned.

## Tasks teammates can pick up

| Task | Ready for handoff when |
| --- | --- |
| Strategy and baseline | The comparison specifies the input or scenario, initial state, fixed settings, and measures. A teammate can rerun it from the recorded revision in the sponsor workspace. |
| Position-limit verification | A teammate has executed or replayed the [synthetic risk cases](docs/risk-cases.md) through the normal test entry point and recorded actual outcomes. |
| Operating rehearsal | A teammate can follow the [runbook](docs/runbook.md) from the intended environment, see how the bot is identified, and rehearse start, stop, and recovery in an authorized test mode. |
| Evidence and pitch | The team has reviewed the proposed public explanation and approved any figures, screenshots, or recordings for sharing. |

The [track checklist](https://github.com/RuoyaoYan/Hackatum2026/issues/2) has the public readiness summary. Keep commands with private parameters, strategy implementation, raw logs, exchange data, and credentials in the sponsor-authorized workspace. Keep credentials in its designated local credential store.
